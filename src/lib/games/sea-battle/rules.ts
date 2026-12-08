export const RULES_VERSION = 1;

export type Touch = 'yes' | 'corners' | 'no';
export type Starts = 'loser' | 'host' | 'alternate';
export type FleetKey = 'classic' | 'classic-1967' | 'morskoy' | 'schiffe';
export type ShipSpec = { name: string; size: number };

export type Rules = {
  fleet: FleetKey;
  touch: Touch;
  nameOnHit: boolean;
  sunkCall: 'name' | 'sunk';
  againOnHit: boolean;
  starts: Starts;
};

const many = (count: number, name: string, size: number): ShipSpec[] =>
  Array.from({ length: count }, () => ({ name, size }));

export const FLEETS: Record<FleetKey, ShipSpec[]> = {
  classic: [
    { name: 'Carrier', size: 5 },
    { name: 'Battleship', size: 4 },
    { name: 'Destroyer', size: 3 },
    { name: 'Submarine', size: 3 },
    { name: 'Patrol Boat', size: 2 }
  ],
  'classic-1967': [
    { name: 'Carrier', size: 5 },
    { name: 'Battleship', size: 4 },
    { name: 'Cruiser', size: 3 },
    { name: 'Submarine', size: 3 },
    { name: 'Destroyer', size: 2 }
  ],
  morskoy: [
    ...many(1, 'Battleship', 4),
    ...many(2, 'Cruiser', 3),
    ...many(3, 'Destroyer', 2),
    ...many(4, 'Torpedo Boat', 1)
  ],
  schiffe: [
    ...many(1, 'Battleship', 5),
    ...many(2, 'Cruiser', 4),
    ...many(3, 'Destroyer', 3),
    ...many(4, 'Submarine', 2)
  ]
};

export type Preset = { key: FleetKey; name: string; blurb: string; rules: Rules };

const classic: Rules = {
  fleet: 'classic',
  touch: 'yes',
  nameOnHit: true,
  sunkCall: 'name',
  againOnHit: false,
  starts: 'loser'
};

export const PRESETS: Preset[] = [
  { key: 'classic', name: 'Classic', blurb: 'The board game since 2002', rules: classic },
  {
    key: 'classic-1967',
    name: 'Classic 1967',
    blurb: 'The original pegboard fleet, with a Cruiser',
    rules: { ...classic, fleet: 'classic-1967' }
  },
  {
    key: 'morskoy',
    name: 'Morskoy Boy',
    blurb: 'The Russian one. Ten ships, no touching, a hit goes again',
    rules: {
      ...classic,
      fleet: 'morskoy',
      touch: 'no',
      nameOnHit: false,
      sunkCall: 'sunk',
      againOnHit: true
    }
  },
  {
    key: 'schiffe',
    name: 'Schiffe versenken',
    blurb: 'The German one. Ten ships, no touching',
    rules: { ...classic, fleet: 'schiffe', touch: 'no', nameOnHit: false }
  }
];

export const DEFAULT_RULES = classic;

const same = (a: Rules, b: Rules) =>
  (Object.keys(a) as (keyof Rules)[]).every((key) => a[key] === b[key]);

/** The preset these rules match exactly, if any */
export const presetOf = (rules: Rules) => PRESETS.find((preset) => same(preset.rules, rules));

export const rulesLabel = (rules: Rules) => presetOf(rules)?.name ?? 'Custom';

/** Water round a sunk ship is marked for you whenever the rules forbid touching */
export const marksWater = (rules: Rules) => rules.touch !== 'yes';

export const fleetOf = (rules: Rules) => FLEETS[rules.fleet];

/** Whether a stored or received set of rules is one this version can play */
export function isRules(value: unknown): value is Rules {
  const rules = value as Rules;
  return (
    typeof rules === 'object' &&
    rules !== null &&
    rules.fleet in FLEETS &&
    ['yes', 'corners', 'no'].includes(rules.touch) &&
    typeof rules.nameOnHit === 'boolean' &&
    ['name', 'sunk'].includes(rules.sunkCall) &&
    typeof rules.againOnHit === 'boolean' &&
    ['loser', 'host', 'alternate'].includes(rules.starts)
  );
}
