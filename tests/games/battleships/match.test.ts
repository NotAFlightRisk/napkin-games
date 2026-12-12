import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { pending } from '#lib/games/battleships/game.ts';
import {
  hostMatch,
  Match,
  newMatch,
  type MatchRecord
} from '#lib/games/battleships/match.svelte.ts';
import { DEFAULT_RULES } from '#lib/games/battleships/rules.ts';
import type { ServerMessage } from '#lib/net/protocol.ts';
import { createRelay, settle, type Client, type Relay } from '../../relay/harness.ts';

// IndexedDB stand-in: one put per commit, and a dying phone's last put never lands
const disk = vi.hoisted(() => ({ files: new Map<string, unknown>(), dying: new Set<string>() }));

vi.mock('#lib/store/db.svelte.ts', () => ({
  save: (record: { id: string }) =>
    disk.dying.has(record.id)
      ? new Promise(() => {})
      : Promise.resolve(void disk.files.set(record.id, structuredClone(record))),
  load: async (id: string) => structuredClone(disk.files.get(id)),
  live: async () => []
}));

type Phone = {
  name: string;
  match: Match;
  socket?: Client;
  mute?: boolean;
  deaf?: (message: ServerMessage) => boolean;
};

const storage = () => {
  const items = new Map<string, string>();
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value)
  };
};

let relay: Relay;
let phones: Phone[];

/** A WebSocket that knows whose phone it's in from the hello, so a test can gag either end */
function dial(url: string) {
  const socket = relay.connect(url);
  const send = socket.send.bind(socket);
  let phone: Phone | undefined;
  let heard: Client['onmessage'] = null;
  socket.send = (data: string) => {
    const message = JSON.parse(data);
    if (message.t === 'hello') {
      phone = phones.find(({ name }) => name === message.name);
      if (phone) phone.socket = socket;
    }
    if (!phone?.mute) send(data);
  };
  Object.defineProperty(socket, 'onmessage', {
    get: () => (event: MessageEvent<string>) => {
      if (!phone?.deaf?.(JSON.parse(event.data))) heard?.(event);
    },
    set: (handler: Client['onmessage']) => (heard = handler)
  });
  return socket;
}

async function until(done: () => boolean) {
  for (let tries = 0; tries < 200 && !done(); tries++) await settle();
  if (done()) return;
  const where = phones.map(({ name, match }) => {
    const { status, state, record } = match;
    return `${name}: ${status.kind}, ${state.phase}, log ${record.log.length}, outbox ${record.outbox.length}`;
  });
  throw new Error(`The phones never settled (${where.join('; ')})`);
}

/** Kills the tab: the relay hears nothing, and only what reached the disk survives */
async function crash(phone: Phone) {
  const { id } = phone.match.record;
  if (phone.socket) relay.freeze(phone.socket);
  phone.match.stop();
  for (let tick = 0; tick < 5; tick++) await settle();
  disk.dying.delete(id);
  Object.assign(phone, { mute: false, deaf: undefined, socket: undefined });
  phone.match = new Match(structuredClone(disk.files.get(id)) as MatchRecord);
  phone.match.start();
  await until(() => phone.match.status.kind === 'online');
}

const quiet = () => phones.every(({ match }) => !match.record.outbox.length);
const synced = () => {
  const [one, two] = phones.map(({ match }) => JSON.stringify(match.record.log));
  return quiet() && one === two;
};
const moves = (phone: Phone, t: string, at: number) =>
  phone.match.record.log.filter(({ move }) => move.t === t && 'at' in move && move.at === at);

/** A host and whoever's got the code, the link's secret too unless they're a stranger */
async function ring({ stranger = false } = {}) {
  const ada: Phone = { name: 'Ada', match: undefined! };
  const bo: Phone = { name: 'Bo', match: undefined! };
  phones = [ada, bo];
  const hosted = await hostMatch({
    rules: DEFAULT_RULES,
    names: ['Ada', ''],
    colours: ['blue', 'plum']
  });
  const joined = newMatch({
    mode: 'online',
    rules: DEFAULT_RULES,
    names: ['', 'Bo'],
    colours: ['blue', 'plum'],
    room: { code: hosted.room!.code, secret: stranger ? '' : hosted.room!.secret, host: false }
  });
  ada.match = new Match(hosted);
  bo.match = new Match(joined);
  for (const { match } of phones) match.start();
  return { ada, bo };
}

async function sitDown() {
  const pair = await ring();
  await until(() => phones.every(({ match }) => match.state.phase === 'placing') && synced());
  return pair;
}

async function seatTwoPhones() {
  const { ada, bo } = await sitDown();
  await ada.match.ready(0);
  await bo.match.ready(1);
  await until(() => phones.every(({ match }) => match.state.phase === 'playing') && synced());
  const shooter = phones[ada.match.state.turn];
  return { shooter, defender: phones.find((phone) => phone !== shooter)! };
}

/** The first cell the shooter hasn't tried yet */
const aim = (shooter: Phone) => {
  const seat = shooter.match.record.me;
  const tried = new Set(shooter.match.state.shots[seat].map(({ at }) => at));
  return [...Array(100).keys()].find((at) => !tried.has(at))!;
};

beforeEach(() => {
  vi.useFakeTimers({
    toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval']
  });
  relay = createRelay();
  disk.files.clear();
  disk.dying.clear();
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

type Step = (table: { shooter: Phone; defender: Phone }, at: number) => Promise<Phone>;

const STEPS: [string, Step][] = [
  [
    'the shooter saves the shot, then dies before sending it',
    async ({ shooter }, at) => {
      shooter.mute = true;
      await shooter.match.fire(at);
      return shooter;
    }
  ],
  [
    'the relay logs the shot, and the shooter dies before the ack',
    async ({ shooter, defender }, at) => {
      shooter.deaf = ({ t }) => t === 'ack';
      await shooter.match.fire(at);
      await until(() => moves(defender, 'shot', at).length > 0);
      return shooter;
    }
  ],
  [
    'the shot reaches the defender, which dies before saving it',
    async ({ shooter, defender }, at) => {
      disk.dying.add(defender.match.record.id);
      await shooter.match.fire(at);
      await until(() => moves(shooter, 'shot', at).length > 0);
      return defender;
    }
  ],
  [
    'the defender saves its answer, then dies before sending it',
    async ({ shooter, defender }, at) => {
      defender.mute = true;
      await shooter.match.fire(at);
      await until(() => defender.match.record.outbox.some(({ body }) => body.t === 'answer'));
      return defender;
    }
  ],
  [
    'the relay logs the answer, and the defender dies before the ack',
    async ({ shooter, defender }, at) => {
      defender.deaf = ({ t }) => t === 'ack';
      await shooter.match.fire(at);
      await until(() => moves(shooter, 'answer', at).length > 0);
      return defender;
    }
  ],
  [
    'the answer reaches the shooter, which dies before saving it',
    async ({ shooter, defender }, at) => {
      await shooter.match.fire(at);
      await until(() => moves(shooter, 'shot', at).length > 0);
      disk.dying.add(shooter.match.record.id);
      await until(() => moves(defender, 'answer', at).length > 0 && quiet());
      return shooter;
    }
  ]
];

describe('a crash at each step of a shot', () => {
  it.each(STEPS)('%s', async (_, step) => {
    const table = await seatTwoPhones();
    const at = aim(table.shooter);
    await crash(await step(table, at));
    await until(() => synced() && moves(table.shooter, 'answer', at).length > 0);
    for (const phone of phones) {
      expect(moves(phone, 'shot', at)).toHaveLength(1);
      expect(moves(phone, 'answer', at)).toHaveLength(1);
      expect(pending(phone.match.state)).toBeUndefined();
    }
    const next = phones[table.shooter.match.state.turn];
    const again = aim(next);
    await next.match.fire(again);
    await until(() => synced() && moves(next, 'answer', again).length > 0);
  });
});

describe('getting ready', () => {
  const readies = ({ match }: Phone) => match.record.log.filter(({ move }) => move.t === 'ready');

  it('only seals the fleet once, however many times Ready gets tapped', async () => {
    const { ada, bo } = await sitDown();
    await Promise.all([bo.match.ready(1), bo.match.ready(1)]);
    await bo.match.ready(1);
    await until(synced);
    expect(readies(ada)).toHaveLength(1);
  });

  it("won't move a ship once the fleet's sealed, even offline", async () => {
    const { bo } = await sitDown();
    bo.mute = true;
    await bo.match.ready(1);
    const sealed = JSON.stringify(bo.match.record.layouts[1]);
    await bo.match.place(1, []);
    expect(JSON.stringify(bo.match.record.layouts[1])).toBe(sealed);
  });
});

describe('a stranger at the door', () => {
  it("is done with the game once they're refused", async () => {
    const { ada, bo } = await ring({ stranger: true });
    await until(() => ada.match.knocks.length === 1);
    ada.match.refuse(ada.match.knocks[0].id);
    await until(() => bo.match.status.kind === 'ended' && bo.match.record.status === 'done');
    expect(ada.match.record.status).toBe('live');
  });

  it("leaves the host's door clear when they give up", async () => {
    const { ada, bo } = await ring({ stranger: true });
    await until(() => ada.match.knocks.length === 1);
    bo.match.stop();
    await until(() => ada.match.knocks.length === 0);
  });

  it('only shows up once after the host drops out and back', async () => {
    const { ada } = await ring({ stranger: true });
    await until(() => ada.match.knocks.length === 1);
    ada.socket!.close(1006);
    await until(() => ada.match.status.kind !== 'online');
    await vi.advanceTimersByTimeAsync(1000);
    await until(() => ada.match.status.kind === 'online' && ada.match.knocks.length > 0);
    expect(ada.match.knocks).toHaveLength(1);
  });
});

describe('a whole game across two phones', () => {
  it('ends with both fleets checked out and the game done on each', async () => {
    await seatTwoPhones();
    const [ada] = phones;
    while (ada.match.state.phase === 'playing') {
      const shooter = phones[ada.match.state.turn];
      const at = aim(shooter);
      await shooter.match.fire(at);
      await until(() => synced() && moves(shooter, 'answer', at).length > 0);
      await vi.advanceTimersByTimeAsync(1000);
    }
    await until(() => phones.every(({ match }) => match.checked && match.record.status === 'done'));
    for (const { match } of phones) {
      expect(match.checked?.ok).toBe(true);
      expect(match.state.winner).toBe(ada.match.state.winner);
      expect(match.record.scored).toBe(true);
    }
  });
});
