export const PROTOCOL = 2;

/** No 0, O, 1, I or L, so a code read out loud can't be misheard */
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 5;
export const CODE_PATTERN = new RegExp(`^[${CODE_ALPHABET}]{${CODE_LENGTH}}$`);

export const LIMITS = {
  messageBytes: 1024,
  perSecond: 10,
  moves: 1000,
  nameLength: 24,
  roomTtlMs: 24 * 60 * 60 * 1000
};

export type Seat = number;
export type Entry = { seq: number; seat: Seat; cid: string; body: unknown };
export type Presence = { seat: Seat; name: string; online: boolean; seen: number };

export type NewRoom = { game: string; seats: number; protocol: number; rules: number };
export type RoomTicket = { code: string; secret: string; token: string };

export type ClientMessage =
  | {
      t: 'hello';
      token?: string;
      secret?: string;
      since: number;
      protocol: number;
      game: string;
      rules: number;
      name: string;
    }
  | { t: 'move'; cid: string; body: unknown }
  | { t: 'admit'; knock: string }
  | { t: 'refuse'; knock: string }
  | { t: 'swap' }
  | { t: 'who' };

export type ServerMessage =
  | {
      t: 'welcome';
      seat: Seat;
      token: string;
      seats: number;
      missed: Entry[];
      presence: Presence[];
    }
  | ({ t: 'entry' } & Entry)
  | { t: 'ack'; cid: string; seq: number; dup?: true }
  | { t: 'presence'; presence: Presence[] }
  | { t: 'knock'; knock: string; name: string }
  | { t: 'unknock'; knock: string }
  | { t: 'waiting' }
  | { t: 'refused' }
  | { t: 'full' }
  | { t: 'gone' }
  | { t: 'swapped' }
  | { t: 'version'; protocol: number; rules: number; game: string }
  | { t: 'error'; why: 'too-big' | 'too-fast' | 'log-full' | 'bad' };

/** Close codes the relay uses when it hangs up on purpose */
export const CLOSE = {
  replaced: 4001,
  refused: 4003,
  gone: 4004,
  full: 4009,
  swapped: 4010,
  version: 4026
};
