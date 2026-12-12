import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PROTOCOL, type Entry, type NewRoom, type RoomTicket } from '#lib/net/protocol.ts';
import { RoomClient, type Hooks } from '#lib/net/room.ts';
import { createRelay, settle, type Relay } from '../relay/harness.ts';

const ROOM: NewRoom = { game: 'battleships', seats: 2, protocol: PROTOCOL, rules: 1 };
const full = () => Promise.reject(new DOMException('Disk full', 'QuotaExceededError'));

let relay: Relay;
let ticket: RoomTicket;
let clients: RoomClient[];

beforeEach(async () => {
  vi.useFakeTimers();
  relay = createRelay();
  clients = [];
  ticket = await (await relay.post(ROOM)).json();
});

afterEach(() => {
  for (const client of clients) client.stop();
  vi.useRealTimers();
});

async function pass(seconds: number) {
  for (let tick = 0; tick < seconds * 10; tick++) {
    await vi.advanceTimersByTimeAsync(100);
    await settle();
  }
}

/** A phone in the room that remembers the last move it managed to save */
function phone(hello: { token?: string; secret?: string }, hooks: Partial<Hooks> = {}) {
  const saved: Entry[] = [];
  const client = new RoomClient(
    ticket.code,
    {
      since: () => saved.length,
      outbox: () => [],
      hello: () => ({ ...hello, game: ROOM.game, rules: ROOM.rules, name: 'Ada' }),
      apply: async (entries) => void saved.push(...entries),
      welcome: async () => {},
      presence() {},
      knock() {},
      unknock() {},
      status() {},
      ...hooks
    },
    relay.connect
  );
  clients.push(client);
  client.start();
  return { client, saved };
}

describe("a phone that can't save", () => {
  it('gets the same move again until it can', async () => {
    const saved: Entry[] = [];
    const apply = vi.fn(async (entries: Entry[]) => void saved.push(...entries));
    const host = phone({ token: ticket.token });
    phone({ secret: ticket.secret }, { apply, since: () => saved.length });
    await pass(1);
    apply.mockImplementationOnce(full).mockImplementationOnce(full);
    host.client.send({ cid: 'a', body: { at: 7 } });
    await pass(10);
    expect(saved).toEqual([{ seq: 1, seat: 0, cid: 'a', body: { at: 7 } }]);
  });

  it('backs off rather than ringing the relay non-stop', async () => {
    const ringing = vi.spyOn(relay, 'connect');
    phone({ token: ticket.token }, { welcome: full });
    await pass(60);
    expect(ringing.mock.calls.length).toBeLessThan(20);
  });

  it('comes back to the seat it was given', async () => {
    const welcome = vi.fn<Hooks['welcome']>(async () => {}).mockImplementationOnce(full);
    phone({ secret: ticket.secret }, { welcome });
    await pass(5);
    const [first, second] = welcome.mock.calls.map(([seat, token]) => ({ seat, token }));
    expect(second).toEqual(first);
  });
});
