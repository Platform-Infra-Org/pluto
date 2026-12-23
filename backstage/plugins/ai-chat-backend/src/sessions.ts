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

  /** Save the state (the one passed, else the session's) and release it. */
  async finish(s: Session, next?: ConversationState): Promise<void> {
    if (s.done) return;
    s.done = true;
    if (next) s.state = next;
    if (s.state.transcript && s.state.transcript.length > TRANSCRIPT_MAX)
      s.state.transcript = s.state.transcript.slice(-TRANSCRIPT_MAX);
    // Only under our own lease: if it expired and another request took the
    // conversation, that request's state wins and this write is dropped.
    await this.db(TABLE)
      .where({ id: s.id, lease_token: s.token })
      .update({
        state: JSON.stringify(s.state),
        title: titleOf(s.state),
        updated_at: this.now(),
        lease_until: null,
        lease_token: null,
      });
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
