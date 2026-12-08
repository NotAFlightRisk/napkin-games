export type Check = (value: unknown) => boolean;

export const text: Check = (value) => typeof value === 'string';
export const between =
  (least: number, most: number): Check =>
  (value) =>
    typeof value === 'number' && Number.isInteger(value) && value >= least && value <= most;
export const count = between(0, Number.MAX_SAFE_INTEGER);
export const maybe =
  (check: Check): Check =>
  (value) =>
    value === undefined || check(value);

/** Whether something off the wire has every field its shape asks for */
export const fits = <T>(value: unknown, shape: Record<string, Check>): value is T =>
  typeof value === 'object' &&
  value !== null &&
  Object.entries(shape).every(([key, ok]) => ok((value as Record<string, unknown>)[key]));
