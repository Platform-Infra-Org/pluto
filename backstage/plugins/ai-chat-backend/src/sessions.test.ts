import { TestDatabases } from '@backstage/backend-test-utils';
import { ensureConversationTable, fitState, Sessions } from './sessions';
import { createDbTicketStore } from './action-intelligence';

const databases = TestDatabases.create({ disableDocker: true });

async function setup(now: { t: number }) {
  const db = await databases.init('SQLITE_3');
  await ensureConversationTable(db);
  // Two replicas: two Sessions over one database.
  return {
    db,
    a: new Sessions(db, () => now.t),
    b: new Sessions(db, () => now.t),
  };
}

const ALICE = 'user:default/alice';
const BOB = 'user:default/bob';
const turn = (content: string) => ({
  messages: [],
  turns: 1,
  transcript: [
    { role: 'user' as const, content, at: 'x' },
    { role: 'assistant' as const, content: 'ok', at: 'x' },
  ],
});

describe('Sessions across replicas', () => {
  it('lets the other replica continue a conversation', async () => {
    const now = { t: 1_000 };
    const { a, b } = await setup(now);
    const first = await a.acquire(ALICE);
    await a.finish(first, turn('make me a bucket'));

    const again = await b.acquire(ALICE, first.id);
    expect(again.state.transcript?.[0].content).toBe('make me a bucket');
    await b.finish(again);
  });

  it('holds a conversation for one request at a time', async () => {
    const now = { t: 1_000 };
    const { a, b } = await setup(now);
    const s = await a.acquire(ALICE);
    await expect(b.acquire(ALICE, s.id)).rejects.toThrow('SESSION_BUSY');
    await a.finish(s, turn('hello'));
    await expect(b.acquire(ALICE, s.id)).resolves.toBeTruthy();
  });

  it('frees a conversation whose holder died once the lease runs out', async () => {
    const now = { t: 1_000 };
    const { a, b } = await setup(now);
    const s = await a.acquire(ALICE);
    now.t += 11 * 60_000;
    const taken = await b.acquire(ALICE, s.id);
    await b.finish(taken, turn('newer'));
    // The dead holder's late finish must not overwrite the newer state.
    await a.finish(s, turn('stale'));
    const read = await a.read(ALICE, s.id);
    expect(read?.transcript?.[0].content).toBe('newer');
  });

  it('never gives one user another user’s conversation', async () => {
    const now = { t: 1_000 };
    const { a } = await setup(now);
    const s = await a.acquire(ALICE);
    await a.finish(s, turn('secret plans'));

    await expect(a.acquire(BOB, s.id)).rejects.toThrow('SESSION_FORBIDDEN');
    expect(await a.read(BOB, s.id)).toBeUndefined();
    expect(await a.list(BOB)).toEqual([]);
    expect(await a.clear(BOB, s.id)).toBe(false);
    expect((await a.list(ALICE)).map(c => c.title)).toEqual(['secret plans']);
  });

  it('lists newest first, and leaves out conversations nothing was said in', async () => {
    const now = { t: 1_000 };
    const { a } = await setup(now);
    const empty = await a.acquire(ALICE);
    await a.finish(empty);
    const one = await a.acquire(ALICE);
    await a.finish(one, turn('first'));
    now.t += 1000;
    const two = await a.acquire(ALICE);
    await a.finish(two, { ...turn('second'), draft: {} as never });
    const list = await a.list(ALICE);
    expect(list.map(c => c.title)).toEqual(['second', 'first']);
    expect(list[0].hasDraft).toBe(true);
  });

  it('purges conversations past retention, but not one in use', async () => {
    const now = { t: 1_000 };
    const { a } = await setup(now);
    const old = await a.acquire(ALICE);
    await a.finish(old, turn('old'));
    const other = await a.acquire(ALICE);
    await a.finish(other, turn('also old'));
    now.t += 31 * 24 * 60 * 60_000;
    // Just as old, but a request holds it: the purge must leave it alone.
    const held = await a.acquire(ALICE, other.id);
    expect(await a.purgeOlderThan(30 * 24 * 60 * 60_000)).toBe(1);
    expect(await a.read(ALICE, old.id)).toBeUndefined();
    expect(await a.read(ALICE, held.id)).toBeDefined();
  });

  it('cannot delete a conversation while a request holds it', async () => {
    const now = { t: 1_000 };
    const { a } = await setup(now);
    const s = await a.acquire(ALICE);
    await expect(a.clear(ALICE, s.id)).rejects.toThrow('SESSION_BUSY');
    await a.finish(s, turn('hello'));
    expect(await a.clear(ALICE, s.id)).toBe(true);
  });
});

describe('the database ticket store', () => {
  it('hands a ticket to exactly one taker', async () => {
    const db = await databases.init('SQLITE_3');
    const store = await createDbTicketStore(db);
    await store.put({
      id: 't1',
      owner: ALICE,
      session: 's1',
      expires: 5_000,
      prepared: { input: {}, operations: [], fields: [], details: [] } as never,
      preview: {} as never,
    });
    expect((await store.get('t1'))?.owner).toBe(ALICE);
    const takes = await Promise.all([store.take('t1'), store.take('t1')]);
    expect(takes.filter(Boolean)).toHaveLength(1);
    expect(await store.get('t1')).toBeUndefined();
  });

  it('prunes expired tickets', async () => {
    const db = await databases.init('SQLITE_3');
    const store = await createDbTicketStore(db);
    const t = {
      owner: ALICE,
      session: 's1',
      prepared: {} as never,
      preview: {} as never,
    };
    await store.put({ ...t, id: 'old', expires: 1_000 });
    await store.put({ ...t, id: 'new', expires: 9_000 });
    await store.prune(5_000);
    expect(await store.count(ALICE)).toBe(1);
    expect(await store.count(BOB)).toBe(0);
  });
});

describe('Sessions.save', () => {
  it('records state mid-request and refuses once the lease is lost', async () => {
    const now = { t: 1_000 };
    const { a, b } = await setup(now);
    const s = await a.acquire(ALICE);
    s.state = { ...s.state, submissionAttempted: true };
    await a.save(s);
    expect((await a.read(ALICE, s.id))?.submissionAttempted).toBe(true);
    // Still held: another replica cannot take it.
    await expect(b.acquire(ALICE, s.id)).rejects.toThrow('SESSION_BUSY');

    now.t += 11 * 60_000;
    await b.acquire(ALICE, s.id);
    await expect(a.save(s)).rejects.toThrow('SESSION_BUSY');
  });
});

describe('limits against filling the database', () => {
  it('keeps only the newest conversations per user', async () => {
    const now = { t: 1_000 };
    const db = await databases.init('SQLITE_3');
    await ensureConversationTable(db);
    const capped = new Sessions(db, () => now.t, 3);
    for (const title of ['one', 'two', 'three', 'four', 'five']) {
      now.t += 1000;
      const s = await capped.acquire(ALICE);
      await capped.finish(s, turn(title));
    }
    expect((await capped.list(ALICE)).map(c => c.title)).toEqual([
      'five',
      'four',
      'three',
    ]);
    // Bob's are counted separately.
    const bob = await capped.acquire(BOB);
    await capped.finish(bob, turn('bob'));
    expect(await capped.list(ALICE)).toHaveLength(3);
  });

  it('does not keep a conversation that never got a reply', async () => {
    const now = { t: 1_000 };
    const { a, db } = await setup(now);
    for (let i = 0; i < 5; i++) await a.finish(await a.acquire(ALICE));
    expect(await db('ai_chat_conversations').count({ n: '*' })).toEqual([
      { n: 0 },
    ]);
  });

  it('trims a conversation to the size cap, oldest turns first', () => {
    const big = 'x'.repeat(1000);
    const transcript = Array.from({ length: 100 }, (_, i) => ({
      role: (i % 2 ? 'assistant' : 'user') as 'user' | 'assistant',
      content: `${i} ${big}`,
      at: 'x',
    }));
    const stored = JSON.parse(
      fitState({ messages: [], turns: 50, transcript }, 20_000),
    );
    expect(JSON.stringify(stored).length).toBeLessThanOrEqual(20_000);
    expect(stored.transcript.at(-1).content.startsWith('99 ')).toBe(true);
    expect(stored.transcript[0].content.startsWith('0 ')).toBe(false);
  });

  it('drops cards from a single turn too big to keep whole', () => {
    const stored = JSON.parse(
      fitState(
        {
          messages: [],
          turns: 1,
          transcript: [
            { role: 'user', content: 'hi', at: 'x' },
            {
              role: 'assistant',
              content: 'ok',
              at: 'x',
              view: { huge: 'y'.repeat(50_000) },
            },
          ],
        },
        10_000,
      ),
    );
    expect(stored.transcript[1].view).toBeUndefined();
    expect(stored.transcript[1].content).toBe('ok');
  });
});
