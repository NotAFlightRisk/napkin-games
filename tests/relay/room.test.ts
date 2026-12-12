import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CLOSE,
  CODE_ALPHABET,
  CODE_LENGTH,
  CODE_PATTERN,
  LIMITS,
  PROTOCOL,
  type ClientMessage,
  type NewRoom,
  type RoomTicket,
  type ServerMessage
} from '../../src/lib/net/protocol.ts';
import { createRelay, settle, type Client, type Relay } from './harness.ts';

type Hello = Omit<Extract<ClientMessage, { t: 'hello' }>, 't'>;
type Welcome = Extract<ServerMessage, { t: 'welcome' }>;
type Knock = Extract<ServerMessage, { t: 'knock' }>;

interface Phone {
  socket: Client;
  inbox: ServerMessage[];
  closed?: number;
  say(message: ClientMessage | string): void;
}

const NEW_ROOM: NewRoom = { game: 'battleships', seats: 2, protocol: PROTOCOL, rules: 1 };
const HELLO: Hello = { since: 0, protocol: PROTOCOL, game: 'battleships', rules: 1, name: 'Ada' };
const ELSEWHERE = '198.51.100.7';
const UPGRADE = { headers: { Upgrade: 'websocket' } };

let relay: Relay;

beforeEach(() => {
  vi.useFakeTimers();
  relay = createRelay();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

async function open(room: NewRoom = NEW_ROOM) {
  return (await (await relay.post(room)).json()) as RoomTicket;
}

/** Rings a room and says hello as soon as the line's open */
async function dial(code: string, hello: Partial<Hello> = {}) {
  const socket = relay.connect(code);
  const phone: Phone = {
    socket,
    inbox: [],
    say: (message) => socket.send(typeof message === 'string' ? message : JSON.stringify(message))
  };
  socket.onopen = () => phone.say({ t: 'hello', ...HELLO, ...hello });
  socket.onmessage = ({ data }) => phone.inbox.push(JSON.parse(data));
  socket.onclose = ({ code }) => (phone.closed = code);
  await settle();
  return phone;
}

/** A room with the host and a guest sat down */
async function table(room?: NewRoom) {
  const ticket = await open(room);
  const host = await dial(ticket.code, { token: ticket.token, name: 'Ada' });
  const guest = await dial(ticket.code, { secret: ticket.secret, name: 'Bo' });
  return { ...ticket, host, guest, guestToken: (guest.inbox[0] as Welcome).token };
}

const move = (cid: string, body: unknown = { at: 42 }): ClientMessage => ({ t: 'move', cid, body });
const last = (phone: Phone) => phone.inbox.at(-1);
const entries = (phone: Phone) => phone.inbox.filter(({ t }) => t === 'entry');

describe('making a room', () => {
  it('hands back a code, a secret and the host token', async () => {
    const response = await relay.post(NEW_ROOM);
    expect(response.status).toBe(201);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
    const { code, secret, token } = (await response.json()) as RoomTicket;
    expect(code).toMatch(CODE_PATTERN);
    expect(secret).toMatch(/^[\w-]{43}$/);
    expect(token).toMatch(/^[\w-]{22}$/);
  });

  it('rolls again when the code it picks is taken, leaving the first room be', async () => {
    const zeroes = vi.spyOn(crypto, 'getRandomValues');
    const nought = <T extends ArrayBufferView | null>(array: T) => {
      new Uint8Array(array!.buffer).fill(0);
      return array;
    };
    zeroes.mockImplementationOnce(nought);
    const first = await open();
    zeroes.mockImplementationOnce(nought);
    const second = await open();
    expect(first.code).toBe(CODE_ALPHABET[0].repeat(CODE_LENGTH));
    expect(second.code).toMatch(CODE_PATTERN);
    expect(second.code).not.toBe(first.code);
    const host = await dial(first.code, { token: first.token });
    expect(last(host)).toMatchObject({ t: 'welcome', seat: 0 });
  });

  it('answers the CORS preflight so other sites can make rooms', async () => {
    const response = await relay.fetch('/room', { method: 'OPTIONS' });
    expect(response.status).toBe(204);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(response.headers.get('Access-Control-Allow-Methods')).toBe('POST');
  });

  it('turns away a body that is not a room', async () => {
    const bodies = [
      null,
      { ...NEW_ROOM, game: 7 },
      { ...NEW_ROOM, seats: 1 },
      { ...NEW_ROOM, rules: 1.5 }
    ];
    for (const body of bodies) expect((await relay.post(body)).status).toBe(400);
    const garbled = await relay.fetch('/room', { method: 'POST', body: '{"game":' });
    expect(garbled.status).toBe(400);
    expect(garbled.headers.get('Access-Control-Allow-Origin')).toBe('*');
  });

  it('turns away an eleventh room in a minute from one address, but not from another', async () => {
    for (let made = 0; made < 10; made++) expect((await relay.post(NEW_ROOM)).status).toBe(201);
    expect((await relay.post(NEW_ROOM)).status).toBe(429);
    expect((await relay.post(NEW_ROOM, ELSEWHERE)).status).toBe(201);
    vi.advanceTimersByTime(60_000);
    expect((await relay.post(NEW_ROOM)).status).toBe(201);
  });
});

describe('ringing a room', () => {
  it('wants an upgrade on a room path', async () => {
    expect((await relay.fetch('/room/ABCDE')).status).toBe(426);
  });

  it('knows nothing of paths that are not a room', async () => {
    for (const path of ['/room/abcde', '/room/ABCD', '/room/ABCDE/x', '/room', '/rooms', '/']) {
      expect((await relay.fetch(path, UPGRADE)).status).toBe(404);
    }
  });

  it('turns away a sixty-first socket in a minute from one address', async () => {
    for (let rung = 0; rung < 60; rung++) relay.connect('ABCDE');
    const refused = relay.connect('ABCDE');
    const heard: string[] = [];
    refused.onerror = () => heard.push('error');
    refused.onclose = ({ code }) => heard.push(`close ${code}`);
    const fine = relay.connect('ABCDE', ELSEWHERE);
    await settle();
    expect(heard).toEqual(['error', 'close 1006']);
    expect(fine.readyState).toBe(1);
  });

  it('tells a phone ringing a room that was never made that it is gone', async () => {
    const phone = await dial('ZZZZZ');
    expect(phone.inbox).toEqual([{ t: 'gone' }]);
    expect(phone.closed).toBe(CLOSE.gone);
  });

  it.each([{ protocol: PROTOCOL + 1 }, { game: 'dots-and-boxes' }, { rules: 2 }])(
    'hangs up on a phone with a different %o',
    async (odd) => {
      const { code, token } = await open();
      const phone = await dial(code, { token, ...odd });
      expect(phone.inbox).toEqual([
        { t: 'version', protocol: PROTOCOL, rules: 1, game: 'battleships' }
      ]);
      expect(phone.closed).toBe(CLOSE.version);
    }
  );

  it("answers a message it can't make sense of with bad", async () => {
    const { host } = await table();
    for (const nonsense of ['not json', '{"t":"dance"}', '{"t":"move","body":1}', 'null']) {
      host.say(nonsense);
    }
    await settle();
    expect(host.inbox.slice(-4)).toEqual(Array(4).fill({ t: 'error', why: 'bad' }));
  });
});

describe('taking a seat', () => {
  it('welcomes the host to seat 0 with its own token', async () => {
    const { code, token } = await open();
    const host = await dial(code, { token, name: 'Ada' });
    const presence = [{ seat: 0, name: 'Ada', online: true, seen: Date.now() }];
    expect(host.inbox).toEqual([{ t: 'welcome', seat: 0, token, seats: 2, missed: [], presence }]);
  });

  it('sits a guest with the secret straight down and tells the host', async () => {
    const { token, host, guest, guestToken } = await table();
    expect(guest.inbox).toEqual([
      {
        t: 'welcome',
        seat: 1,
        token: guestToken,
        seats: 2,
        missed: [],
        presence: [
          { seat: 0, name: 'Ada', online: true, seen: Date.now() },
          { seat: 1, name: 'Bo', online: true, seen: Date.now() }
        ]
      }
    ]);
    expect(guestToken).not.toBe(token);
    expect(last(host)).toEqual({ t: 'presence', presence: (guest.inbox[0] as Welcome).presence });
  });

  it('gives a seat back to its token and hangs up on the socket it replaces', async () => {
    const { code, token } = await open();
    const before = await dial(code, { token });
    const after = await dial(code, { token });
    expect(last(after)).toMatchObject({ t: 'welcome', seat: 0, token });
    expect(before.closed).toBe(CLOSE.replaced);
  });

  it('trims names and keeps them to 24 characters', async () => {
    const { code, token } = await open();
    const host = await dial(code, { token, name: '  Featherstonehaugh-Cholmondeley ' });
    expect((last(host) as Welcome).presence[0].name).toBe('Featherstonehaugh-Cholmo');
  });

  it('says full to anyone once every seat is taken, secret or not', async () => {
    const { code, secret } = await table();
    for (const hello of [{ secret }, {}]) {
      const late = await dial(code, hello);
      expect(late.inbox).toEqual([{ t: 'full' }]);
      expect(late.closed).toBe(CLOSE.full);
    }
  });
});

describe('the door', () => {
  it('keeps a stranger without the secret waiting and tells the host', async () => {
    const { code, token } = await open();
    const host = await dial(code, { token });
    const stranger = await dial(code, { name: 'Cy', secret: 'a-lucky-guess' });
    expect(stranger.inbox).toEqual([{ t: 'waiting' }]);
    expect(last(host)).toEqual({ t: 'knock', knock: expect.any(String), name: 'Cy' });
  });

  it('tells a host who turns up late about anyone already waiting', async () => {
    const { code, token } = await open();
    await dial(code, { name: 'Cy' });
    const host = await dial(code, { token });
    expect(host.inbox.map(({ t }) => t)).toEqual(['welcome', 'knock']);
    expect(last(host)).toMatchObject({ name: 'Cy' });
  });

  it('lets a stranger in when the host admits them', async () => {
    const { code, token } = await open();
    const host = await dial(code, { token, name: 'Ada' });
    const stranger = await dial(code, { name: 'Cy' });
    host.say({ t: 'admit', knock: (last(host) as Knock).knock });
    await settle();
    expect(last(stranger)).toMatchObject({ t: 'welcome', seat: 1, token: expect.any(String) });
    expect(last(host)).toMatchObject({
      t: 'presence',
      presence: [
        { seat: 0, name: 'Ada' },
        { seat: 1, name: 'Cy', online: true }
      ]
    });
  });

  it('sends a stranger packing when the host refuses them', async () => {
    const { code, token } = await open();
    const host = await dial(code, { token });
    const stranger = await dial(code, { name: 'Cy' });
    host.say({ t: 'refuse', knock: (last(host) as Knock).knock });
    await settle();
    expect(last(stranger)).toEqual({ t: 'refused' });
    expect(stranger.closed).toBe(CLOSE.refused);
  });

  it('tells the host when a stranger gives up waiting', async () => {
    const { code, token } = await open();
    const host = await dial(code, { token });
    const stranger = await dial(code, { name: 'Cy' });
    const { knock } = last(host) as Knock;
    stranger.socket.close();
    await settle();
    expect(last(host)).toEqual({ t: 'unknock', knock });
  });

  it('only lets the host answer the door or swap', async () => {
    const { code, host, guest } = await table({ ...NEW_ROOM, seats: 3 });
    const stranger = await dial(code, { name: 'Cy' });
    const { knock } = last(host) as Knock;
    for (const message of [{ t: 'admit', knock }, { t: 'refuse', knock }, { t: 'swap' }] as const) {
      guest.say(message);
    }
    await settle();
    expect(guest.inbox.slice(-3)).toEqual(Array(3).fill({ t: 'error', why: 'bad' }));
    expect(stranger.inbox).toEqual([{ t: 'waiting' }]);
  });
});

describe('moves', () => {
  it('acks a move to its sender and hands it to everyone else as an entry', async () => {
    const { host, guest } = await table();
    host.say(move('a', { shot: 7 }));
    await settle();
    expect(last(host)).toEqual({ t: 'ack', cid: 'a', seq: 1 });
    expect(last(guest)).toEqual({ t: 'entry', seq: 1, seat: 0, cid: 'a', body: { shot: 7 } });
  });

  it('won’t take a move from a phone without a seat', async () => {
    const { code, token } = await open();
    await dial(code, { token });
    const stranger = await dial(code, { name: 'Cy' });
    stranger.say(move('sneaky'));
    await settle();
    expect(last(stranger)).toEqual({ t: 'error', why: 'bad' });
  });

  it('welcomes a phone back with exactly the moves after its since', async () => {
    const { code, token, host } = await table();
    for (const cid of ['a', 'b', 'c']) host.say(move(cid));
    await settle();
    const back = await dial(code, { token, since: 1 });
    expect((last(back) as Welcome).missed).toEqual([
      { seq: 2, seat: 0, cid: 'b', body: { at: 42 } },
      { seq: 3, seat: 0, cid: 'c', body: { at: 42 } }
    ]);
  });

  it('acks a resent move with its first seq and logs it once', async () => {
    const { code, token, host, guest } = await table();
    host.say(move('a'));
    host.say(move('a'));
    await settle();
    expect(host.inbox.slice(-2)).toEqual([
      { t: 'ack', cid: 'a', seq: 1 },
      { t: 'ack', cid: 'a', seq: 1, dup: true }
    ]);
    expect(entries(guest)).toHaveLength(1);
    expect((last(await dial(code, { token })) as Welcome).missed).toHaveLength(1);
  });

  it("doesn't let one seat's cid swallow another seat's move", async () => {
    const { host, guest } = await table();
    host.say(move('1'));
    guest.say(move('1'));
    await settle();
    expect(last(guest)).toEqual({ t: 'ack', cid: '1', seq: 2 });
  });

  it('turns away a message over 1 KB and logs nothing', async () => {
    const { host, guest } = await table();
    host.say(move('big', 'x'.repeat(LIMITS.messageBytes)));
    await settle();
    expect(last(host)).toEqual({ t: 'error', why: 'too-big' });
    expect(entries(guest)).toEqual([]);
  });

  it('drops anything past ten messages a second', async () => {
    const { host, guest } = await table();
    vi.advanceTimersByTime(1000);
    for (let sent = 0; sent <= LIMITS.perSecond; sent++) host.say(move(`m${sent}`));
    await settle();
    expect(last(host)).toEqual({ t: 'error', why: 'too-fast' });
    expect(entries(guest)).toHaveLength(LIMITS.perSecond);
  });

  it('turns moves away once the log holds 1,000', async () => {
    const { host } = await table();
    for (let sent = 0; sent < LIMITS.moves; sent++) {
      if (sent % LIMITS.perSecond === 0) {
        await settle();
        vi.advanceTimersByTime(1000);
      }
      host.say(move(`m${sent}`));
    }
    await settle();
    expect(last(host)).toEqual({ t: 'ack', cid: `m${LIMITS.moves - 1}`, seq: LIMITS.moves });
    vi.advanceTimersByTime(1000);
    host.say(move('one-too-many'));
    await settle();
    expect(last(host)).toEqual({ t: 'error', why: 'log-full' });
  });
});

describe('swapping', () => {
  it('frees a guest that has not moved yet so someone else can sit down', async () => {
    const { code, secret, host, guest } = await table();
    host.say({ t: 'swap' });
    await settle();
    expect(last(guest)).toEqual({ t: 'swapped' });
    expect(guest.closed).toBe(CLOSE.swapped);
    expect(last(host)).toMatchObject({ t: 'presence', presence: [{ seat: 0 }] });
    expect((last(host) as { presence: unknown[] }).presence).toHaveLength(1);
    const next = await dial(code, { secret, name: 'Cy' });
    expect(last(next)).toMatchObject({ t: 'welcome', seat: 1 });
  });

  it('keeps a guest that has moved', async () => {
    const { host, guest } = await table();
    guest.say(move('ready'));
    await settle();
    host.say({ t: 'swap' });
    await settle();
    expect(guest.closed).toBeUndefined();
    expect(last(host)).toMatchObject({
      t: 'presence',
      presence: [{ seat: 0 }, { seat: 1, name: 'Bo' }]
    });
  });

  it('lets nobody new in once everyone has moved, not even after a swap', async () => {
    const { code, secret, host, guest } = await table();
    host.say(move('setup'));
    guest.say(move('ready'));
    await settle();
    host.say({ t: 'swap' });
    await settle();
    for (const hello of [{ secret }, {}]) {
      const late = await dial(code, hello);
      expect(late.inbox).toEqual([{ t: 'full' }]);
      expect(late.closed).toBe(CLOSE.full);
    }
  });
});

describe('presence', () => {
  it('shows a frozen phone offline after 6 s and back online when it says hello again', async () => {
    const { code, host, guest, guestToken } = await table();
    const frozeAt = Date.now();
    relay.freeze(guest.socket);
    vi.advanceTimersByTime(6_001);
    host.say({ t: 'who' });
    await settle();
    expect(last(host)).toEqual({
      t: 'presence',
      presence: [
        { seat: 0, name: 'Ada', online: true, seen: Date.now() },
        { seat: 1, name: 'Bo', online: false, seen: frozeAt }
      ]
    });
    await dial(code, { token: guestToken, name: 'Bo' });
    expect(last(host)).toMatchObject({
      t: 'presence',
      presence: [{ online: true }, { seat: 1, online: true, seen: Date.now() }]
    });
  });

  it('keeps a quiet phone online on pings alone', async () => {
    const { host, guest } = await table();
    for (let ping = 0; ping < 5; ping++) {
      vi.advanceTimersByTime(2_000);
      guest.say('{"t":"ping"}');
    }
    host.say({ t: 'who' });
    await settle();
    expect(last(guest)).toEqual({ t: 'pong' });
    expect(last(host)).toMatchObject({ presence: [{}, { online: true, seen: Date.now() }] });
  });

  it('tells the others when a phone hangs up', async () => {
    const { host, guest } = await table();
    guest.socket.close();
    await settle();
    expect(last(host)).toMatchObject({ t: 'presence', presence: [{}, { seat: 1, online: false }] });
  });

  it('still knows when a phone that hung up was last heard, after the room wakes up', async () => {
    const { host, guest } = await table();
    const leftAt = Date.now();
    guest.socket.close();
    await settle();
    vi.advanceTimersByTime(60_000);
    relay.hibernate();
    host.say({ t: 'who' });
    await settle();
    expect(last(host)).toMatchObject({ presence: [{}, { seat: 1, online: false, seen: leftAt }] });
  });
});

describe('expiry', () => {
  it('clears a room out a day after it was made, and says gone from then on', async () => {
    const { code, token, host } = await table();
    await vi.advanceTimersByTimeAsync(LIMITS.roomTtlMs);
    await settle();
    expect(last(host)).toEqual({ t: 'gone' });
    expect(host.closed).toBe(CLOSE.gone);
    const late = await dial(code, { token });
    expect(late.inbox).toEqual([{ t: 'gone' }]);
    expect(late.closed).toBe(CLOSE.gone);
  });

  it('keeps a room going for a day after its last move', async () => {
    const { host } = await table();
    const hour = 60 * 60_000;
    await vi.advanceTimersByTimeAsync(LIMITS.roomTtlMs - hour);
    host.say(move('late'));
    await settle();
    await vi.advanceTimersByTimeAsync(2 * hour);
    expect(host.closed).toBeUndefined();
    await vi.advanceTimersByTimeAsync(LIMITS.roomTtlMs);
    await settle();
    expect(host.closed).toBe(CLOSE.gone);
  });
});

describe('hibernation', () => {
  it('keeps seats, moves and sockets when the room wakes up afresh', async () => {
    const { code, token, host, guest } = await table();
    host.say(move('a'));
    await settle();
    relay.hibernate();
    guest.say(move('b'));
    host.say(move('a'));
    await settle();
    expect(last(guest)).toEqual({ t: 'ack', cid: 'b', seq: 2 });
    expect(entries(host)).toEqual([{ t: 'entry', seq: 2, seat: 1, cid: 'b', body: { at: 42 } }]);
    expect(last(host)).toEqual({ t: 'ack', cid: 'a', seq: 1, dup: true });
    const back = await dial(code, { token });
    expect((last(back) as Welcome).missed.map(({ seq }) => seq)).toEqual([1, 2]);
  });

  it('can still let in a stranger who waited through it', async () => {
    const { code, token } = await open();
    const host = await dial(code, { token });
    const stranger = await dial(code, { name: 'Cy' });
    relay.hibernate();
    host.say({ t: 'admit', knock: (last(host) as Knock).knock });
    await settle();
    expect(last(stranger)).toMatchObject({ t: 'welcome', seat: 1 });
  });
});
