import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import type { ConversationState } from './agent';

/**
 * Conversations, kept in the ai-chat plugin database so that every replica
 * sees the same one. They used to live in a per-process Map: with two
 * replicas behind a plain Service, a follow-up message or a confirm click
 * landed on the replica that had never seen the conversation half the time.
 *
 * They are also the chat history. A conversation belongs to the user who
 * started it, and every read and write is keyed by that principal: nobody,
 * admins included, can open someone else's. Old ones are removed by
 * `purgeOlderThan`, on the schedule in plugin.ts (aiChat.history.retentionDays).
 *
 * One request at a time per conversation, across replicas: `acquire` takes a
 * lease with a conditional UPDATE (only one replica can match the free row),
 * and `finish` releases it. A lease expires, so a replica that dies mid-turn
 * blocks its conversation for LEASE_MS, not forever.
 */

export type Session = {
  id: string;
  principal: string;
  state: ConversationState;
  /** Identifies this holder of the lease; finish writes only under it. */
  token: string;
  /** Set once finished, so a second finish (try + finally) is a no-op. */
  done?: boolean;
};

export type ConversationSummary = {
  id: string;
  title: string;
  updatedAt: string;
  hasDraft: boolean;
  submitted: boolean;
};

const TABLE = 'ai_chat_conversations';
// Longer than any chat turn (model calls, tools and a submission); short
// enough that a crashed replica does not strand a conversation for long.
const LEASE_MS = 10 * 60_000;
const TITLE_MAX = 80;
/** The display transcript is capped; the model's own messages cap themselves. */
export const TRANSCRIPT_MAX = 200;
/**
 * Most a conversation may take in the database. With the per-user count cap
 * this bounds what one user can store, however fast they send messages:
 * maxPerUser x STATE_MAX_BYTES. The model's messages are already capped
 * (24 x 2,300 chars), so the transcript is what gets trimmed.
 */
export const STATE_MAX_BYTES = 256 * 1024;

/**
 * The state as it will be stored: oldest transcript turns dropped until it
 * fits, and if the newest turn alone is still too big, its cards dropped.
 */
export function fitState(
  state: ConversationState,
  maxBytes = STATE_MAX_BYTES,
): string {
  let transcript = (state.transcript ?? []).slice(-TRANSCRIPT_MAX);
  const size = () =>
    Buffer.byteLength(JSON.stringify({ ...state, transcript }), 'utf8');
  while (size() > maxBytes && transcript.length > 2)
    transcript = transcript.slice(2);
  if (size() > maxBytes)
    transcript = transcript.map(({ view, choices, ...rest }) => rest);
  return JSON.stringify({ ...state, transcript });
}

/** Nothing worth keeping: no reply was ever recorded and there is no draft. */
const isEmpty = (state: ConversationState) =>
  !state.transcript?.length && !state.draft;

const num = (v: unknown) => Number(v ?? 0);

function titleOf(state: ConversationState): string {
  const first = state.transcript?.find(m => m.role === 'user')?.content ?? '';
  const flat = first.replace(/\s+/g, ' ').trim();
  return flat.length > TITLE_MAX ? `${flat.slice(0, TITLE_MAX - 1)}…` : flat;
}

export async function ensureConversationTable(db: Knex) {
  if (await db.schema.hasTable(TABLE)) return;
  // Two replicas starting together may race to create it; a second hasTable
  // after a failure tells that race apart from a real error (availability.ts).
  try {
    await db.schema.createTable(TABLE, t => {
      t.string('id', 36).primary();
      t.string('principal', 255).notNullable().index();
      t.string('title', 255).notNullable().defaultTo('');
      t.text('state').notNullable();
      t.bigInteger('created_at').notNullable();
      t.bigInteger('updated_at').notNullable().index();
      t.bigInteger('lease_until').nullable();
      t.string('lease_token', 36).nullable();
    });
  } catch (error) {
    if (!(await db.schema.hasTable(TABLE))) throw error;
  }
}

export class Sessions {
  constructor(
    private readonly db: Knex,
    private readonly now = () => Date.now(),
    /** Newest conversations kept per user; making one more drops the oldest. */
    private readonly maxPerUser = 50,
  ) {}

  /**
   * Take a conversation for one request: an existing one by id, or a new one.
   * Throws SESSION_EXPIRED (gone, e.g. purged), SESSION_FORBIDDEN (someone
   * else's) or SESSION_BUSY (another request holds it).
   */
  async acquire(principal: string, id?: string): Promise<Session> {
    const now = this.now();
    const token = randomUUID();
    if (!id) {
      const state: ConversationState = { messages: [], turns: 0 };
      const fresh = randomUUID();
      await this.db(TABLE).insert({
        id: fresh,
        principal,
        title: '',
        state: JSON.stringify(state),
        created_at: now,
        updated_at: now,
        lease_until: now + LEASE_MS,
        lease_token: token,
      });
      await this.trim(principal, now);
      return { id: fresh, principal, state, token };
    }
    const taken = await this.db(TABLE)
      .where({ id, principal })
      .andWhere(q =>
        q.whereNull('lease_until').orWhere('lease_until', '<', now),
      )
      .update({ lease_until: now + LEASE_MS, lease_token: token });
    if (taken === 0) {
      const row = await this.db(TABLE).where({ id }).first('principal');
      if (!row) throw new Error('SESSION_EXPIRED');
      if (row.principal !== principal) throw new Error('SESSION_FORBIDDEN');
      throw new Error('SESSION_BUSY');
    }
    const row = await this.db(TABLE).where({ id }).first('state');
    return { id, principal, state: JSON.parse(row.state), token };
  }

  /** Save the state now, keeping the lease (finish still releases it). */
  async save(s: Session): Promise<void> {
    const saved = await this.db(TABLE)
      .where({ id: s.id, lease_token: s.token })
      .update({ state: fitState(s.state), updated_at: this.now() });
    // Lost the lease: someone else holds the conversation, so do not go on
    // to act as if this state were recorded.
    if (saved === 0) throw new Error('SESSION_BUSY');
  }

  /** Save the state (the one passed, else the session's) and release it. */
  async finish(s: Session, next?: ConversationState): Promise<void> {
    if (s.done) return;
    s.done = true;
    if (next) s.state = next;
    // Only under our own lease: if it expired and another request took the
    // conversation, that request's state wins and this write is dropped.
    const mine = this.db(TABLE).where({ id: s.id, lease_token: s.token });
    // A conversation that never got a reply (a failed first turn, or junk
    // sent to fill the table) is not kept.
    if (isEmpty(s.state)) {
      await mine.delete();
      return;
    }
    await mine.update({
      state: fitState(s.state),
      title: titleOf(s.state),
      updated_at: this.now(),
      lease_until: null,
      lease_token: null,
    });
  }

  /** Keep the user's newest `maxPerUser`; anything older (and not in use) goes. */
  private async trim(principal: string, now: number) {
    const stale = await this.db(TABLE)
      .where({ principal })
      .orderBy('updated_at', 'desc')
      .offset(this.maxPerUser)
      .limit(1000)
      .select('id');
    if (!stale.length) return;
    await this.db(TABLE)
      .whereIn(
        'id',
        stale.map(r => r.id),
      )
      .andWhere(q =>
        q.whereNull('lease_until').orWhere('lease_until', '<', now),
      )
      .delete();
  }

  /** Delete one of the caller's conversations. False if it was not theirs or not there. */
  async clear(principal: string, id: string): Promise<boolean> {
    const now = this.now();
    const deleted = await this.db(TABLE)
      .where({ id, principal })
      .andWhere(q =>
        q.whereNull('lease_until').orWhere('lease_until', '<', now),
      )
      .delete();
    if (deleted > 0) return true;
    const row = await this.db(TABLE).where({ id, principal }).first('id');
    if (row) throw new Error('SESSION_BUSY');
    return false;
  }

  /** The caller's conversations, newest first. Empty ones are left out. */
  async list(principal: string, limit = 50): Promise<ConversationSummary[]> {
    const rows = await this.db(TABLE)
      .where({ principal })
      .andWhereNot({ title: '' })
      .orderBy('updated_at', 'desc')
      .limit(limit)
      .select('id', 'title', 'state', 'updated_at');
    return rows.map(r => {
      const state = JSON.parse(r.state) as ConversationState;
      return {
        id: r.id,
        title: r.title,
        updatedAt: new Date(num(r.updated_at)).toISOString(),
        hasDraft: Boolean(state.draft) && !state.submission,
        submitted: Boolean(state.submission || state.submissionAttempted),
      };
    });
  }

  /** Read one of the caller's conversations without taking it. */
  async read(
    principal: string,
    id: string,
  ): Promise<ConversationState | undefined> {
    const row = await this.db(TABLE).where({ id, principal }).first('state');
    return row ? (JSON.parse(row.state) as ConversationState) : undefined;
  }

  /** Remove conversations untouched for longer than `ms`. Returns how many. */
  async purgeOlderThan(ms: number): Promise<number> {
    const cutoff = this.now() - ms;
    return this.db(TABLE)
      .where('updated_at', '<', cutoff)
      .andWhere(q =>
        q.whereNull('lease_until').orWhere('lease_until', '<', this.now()),
      )
      .delete();
  }
}
