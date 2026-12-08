// Proves every fleet fits under every touching rule, so the rules sheet never offers a dud
import { proveLayout } from '../src/lib/games/sea-battle/board.ts';
import { FLEETS, type Touch } from '../src/lib/games/sea-battle/rules.ts';

const touches: Touch[] = ['yes', 'corners', 'no'];
const duds = Object.entries(FLEETS).flatMap(([fleet, ships]) =>
  touches.filter((touch) => !proveLayout(ships, touch)).map((touch) => `${fleet} (touch ${touch})`)
);

if (duds.length) {
  console.error(`These can't be played on 10x10: ${duds.join(', ')}`);
  process.exit(1);
}
console.log(`All ${Object.keys(FLEETS).length * touches.length} fleet and touching combos fit`);
