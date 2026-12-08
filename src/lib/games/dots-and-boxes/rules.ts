export const RULES_VERSION = 1;

export const SIZES = [2, 3, 4, 5, 6] as const;
export type Size = (typeof SIZES)[number];
export type Start = 'american' | 'swedish' | 'icelandic';

export type Rules = { size: Size; start: Start };

export const DEFAULT_RULES: Rules = { size: 4, start: 'american' };

export const STARTS: Record<Start, { label: string; hint: string }> = {
  american: { label: 'Blank', hint: 'Nothing drawn, the usual way' },
  swedish: { label: 'Swedish', hint: 'The border starts drawn in' },
  icelandic: { label: 'Icelandic', hint: 'The left and bottom edges start drawn in' }
};

export const isRules = (value: unknown): value is Rules => {
  if (typeof value !== 'object' || value === null) return false;
  const { size, start } = value as Rules;
  return SIZES.includes(size) && Object.hasOwn(STARTS, start);
};

export const rulesLabel = ({ size, start }: Rules) =>
  `${size}×${size}${start === 'american' ? '' : `, ${STARTS[start].label}`}`;
