import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openLines } from '#lib/games/dots-and-boxes/game.ts';
import {
  guestNames,
  hostMatch,
  Match,
  newMatch,
  type MatchRecord
} from '#lib/games/dots-and-boxes/match.svelte.ts';
import type { Rules } from '#lib/games/dots-and-boxes/rules.ts';
import { createRelay, settle, type Client, type Relay } from '../../relay/harness.ts';

const disk = vi.hoisted(() => ({ files: new Map<string, unknown>() }));

vi.mock('#lib/store/db.svelte.ts', () => ({
  save: async (record: { id: string }) => void disk.files.set(record.id, structuredClone(record)),
  load: async (id: string) => structuredClone(disk.files.get(id)),
  remove: async (id: string) => void disk.files.delete(id),
  live: async () => []
}));

const RULES: Rules = { size: 2, start: 'american' };

type Phone = { name: string; match: Match; socket?: Client };

let relay: Relay;
let phones: Phone[];

const storage = () => {
  const items = new Map<string, string>();
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value)
  };
};

function dial(url: string) {
  const socket = relay.connect(url);
  const send = socket.send.bind(socket);
  socket.send = (data: string) => {
    const message = JSON.parse(data);
    const phone = message.t === 'hello' && phones.find(({ name }) => name === message.name);
    if (phone) phone.socket = socket;
    send(data);
  };
  return socket;
}

async function until(done: () => boolean) {
  for (let tries = 0; tries < 300 && !done(); tries++) {
    await settle();
    await vi.advanceTimersByTimeAsync(50);
  }
  if (done()) return;
  const where = phones.map(
    ({ name, match }) => `${name}: ${match.status.kind}, ${match.state.phase}`
  );
  throw new Error(`The phones never settled (${where.join('; ')})`);
}

const synced = () => {
  const logs = phones.map(({ match }) => JSON.stringify(match.record.log));
  return phones.every(({ match }) => !match.record.outbox.length) && new Set(logs).size === 1;
};

/** A host and its guests, all in and ready to draw */
async function seat(count: number) {
  const names = ['Ada', 'Bo', 'Cy', 'Di'].slice(0, count);
  const hosted = await hostMatch({ rules: RULES, seats: count, names: ['Ada'], colour: 'blue' });
  const room = { code: hosted.room!.code, secret: hosted.room!.secret, host: false };
  phones = names.map((name, at) => ({
    name,
    match: new Match(
      at === 0
        ? hosted
        : newMatch({
            mode: 'online',
            rules: { size: 6, start: 'swedish' },
            seats: 2,
            names: guestNames(name),
            colour: 'plum',
            room
          })
    )
  }));
  for (const { match } of phones) match.start();
  await until(() => phones.every(({ match }) => match.state.phase === 'playing') && synced());
}

const onTurn = () => phones.find(({ match }) => match.record.me === match.state.turn)!;

async function playOut() {
  for (let moves = 0; phones[0].match.state.phase === 'playing' && moves < 100; moves++) {
    const { match } = onTurn();
    await match.draw(openLines(match.state)[0]);
    await until(synced);
  }
}

beforeEach(() => {
  vi.useFakeTimers({
    toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval']
  });
  relay = createRelay();
  disk.files.clear();
  phones = [];
  vi.stubGlobal('window', {});
  vi.stubGlobal('location', { origin: 'https://napkin.peng.ly', reload() {} });
  vi.stubGlobal('localStorage', storage());
  vi.stubGlobal('sessionStorage', storage());
  vi.stubGlobal('fetch', relay.fetch);
  vi.stubGlobal(
    'WebSocket',
    Object.assign(
      function (url: string) {
        return dial(url);
      },
      { CONNECTING: 0, OPEN: 1, CLOSING: 2, CLOSED: 3 }
    )
  );
});

afterEach(() => {
  for (const { match } of phones) match?.stop();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('Dots and Boxes across phones', () => {
  it("seats four phones, each in its own seat with the host's rules and names", async () => {
    await seat(4);
    const seats = phones.map(({ match }) => match.record.me);
    expect(new Set(seats).size).toBe(4);
    for (const { match } of phones) {
      expect(match.record.rules).toEqual(RULES);
      expect(match.state.seats).toBe(4);
      expect([...match.names].sort()).toEqual(['Ada', 'Bo', 'Cy', 'Di']);
    }
  });

  it('plays a three-phone game to the end, every phone agreeing', async () => {
    await seat(3);
    await playOut();
    const [first, ...rest] = phones.map(({ match }) => match.state);
    expect(first.phase).toBe('over');
    for (const state of rest) expect(state).toEqual(first);
    expect(first.scores.reduce((sum, score) => sum + score, 0)).toBe(4);
    expect(phones.every(({ match }) => match.record.status === 'done')).toBe(true);
  });

  it('carries on without a player who leaves, skipping their go', async () => {
    await seat(3);
    const leaver = phones.find(({ match }) => match.record.me === 1)!;
    await leaver.match.leave(1);
    await until(synced);
    expect(leaver.match.record.status).toBe('done');
    const host = phones[0].match;
    expect(host.state.phase).toBe('playing');
    for (let moves = 0; moves < 4; moves++) {
      expect(host.state.turn).not.toBe(1);
      await onTurn().match.draw(openLines(host.state)[0]);
      await until(synced);
    }
  });

  it("is done with a game whose code nobody's used", async () => {
    const room = { code: 'ZZ9ZZ', secret: '', host: false };
    const names = guestNames('Bo');
    const match = new Match(
      newMatch({ mode: 'online', rules: RULES, seats: 2, names, colour: 'plum', room })
    );
    phones = [{ name: 'Bo', match }];
    match.start();
    await until(() => match.status.kind === 'ended');
    await until(() => match.record.status === 'done');
  });

  it('moves everyone to a fresh room for a rematch once they all say yes', async () => {
    await seat(3);
    await playOut();
    for (const { match } of phones) await match.rematch();
    await until(() => phones.every(({ match }) => match.record.nextId));
    const nexts = phones.map(({ match }) => disk.files.get(match.record.nextId!) as MatchRecord);
    const codes = new Set(nexts.map((next) => next.room!.code));
    expect(codes.size).toBe(1);
    expect(nexts.filter((next) => next.room!.host)).toHaveLength(1);
  });
});

describe('Dots and Boxes on one phone', () => {
  it('lets three computers play you to the end', async () => {
    const record = newMatch({
      mode: 'computer',
      level: 'medium',
      rules: RULES,
      seats: 4,
      names: ['You', 'Computer 1', 'Computer 2', 'Computer 3'],
      colour: 'blue'
    });
    const match = new Match(record);
    phones = [{ name: 'You', match }];
    match.start();
    for (let moves = 0; match.state.phase === 'playing' && moves < 100; moves++) {
      if (match.state.turn === 0) void match.draw(openLines(match.state)[0]);
      await vi.advanceTimersByTimeAsync(500);
    }
    expect(match.state.phase).toBe('over');
    expect(match.record.status).toBe('done');
  });

  it("won't draw for the computer when it's not your go", async () => {
    const record = newMatch({
      mode: 'computer',
      level: 'easy',
      rules: RULES,
      seats: 2,
      names: ['You', 'Computer'],
      colour: 'blue'
    });
    const match = new Match(record);
    phones = [{ name: 'You', match }];
    match.start();
    void match.draw(0);
    await vi.advanceTimersByTimeAsync(10);
    expect(match.state.turn).toBe(1);
    await match.draw(1);
    expect(match.record.log).toHaveLength(3);
  });
});
