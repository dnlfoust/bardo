# Bardo (digital prototype)

A browser version of the turn-based board game Bardo. Plain HTML, CSS and JavaScript with no build step, so it can be opened directly or hosted as static files.

## Running it

- **Quickest:** open `index.html` in a browser.
- **Local server (recommended for later modules):** `python3 -m http.server 8000` in this folder, then visit http://localhost:8000.
- **Tests:** `node --test tests/game.test.js` (requires Node 18+)

Hosting later: any static host works (GitHub Pages, Netlify, Cloudflare Pages). Nothing server-side is needed for hot-seat play. Online multiplayer would need a backend and is not started yet.

## Layout

```
index.html        page shell
styles.css        board and token styling
src/board.js      board layout (text grid, see legend inside file)
src/game.js       rules: movement, portals, line of sight, attacks, temple, turns
src/main.js       browser UI: rendering and clicks
tests/            rule tests for Node
```

## Current rules (prototype)

- Two teams, each with a captain, mage and ranger. Hot-seat: both teams play on one screen.
- Each unit has movement points equal to its move stat, and may attack once per turn. Click a unit you control, then a highlighted tile or enemy.
- Movement is orthogonal and blocked by trees, other units and portals (portals are never passed through).
- The temple and the tiles bordering it are closed to a team until that team has killed the enemy mage.
- Stepping onto a portal entrance sends the unit to its paired portal, using one movement point for the entrance step. A unit can teleport only once per turn.
- After leaving a portal, the unit must step onto a bordering tile before doing anything else, so the exit stays clear. That step costs one movement point if the unit has any left, otherwise it's free. Ending the turn is blocked until the step is taken, and the unit can't attack until it has stepped off.
- Units on the active team that can still move (or must step off a portal) are highlighted with a pulsing ring. Units that must step off a portal pulse gold.
- Units walk tile by tile when they move. A portal trip shows the unit entering one portal and reappearing at the other.
- Ranged attacks are blocked by any tree on the line between attacker and target.
- Killing the enemy mage unlocks the temple for the killing team.
- Placeholder win condition: eliminate all enemy units.

## Art

- `assets/mage_sheet.png` is the mage sprite sheet: 32×32 frames, 4 columns (up, down, left, right) and 9 rows (idle; walk 1–4; cast 1–4). It is drawn at 2× on 64px cells.
- The mage faces the direction it last moved or attacked. It cycles through walk frames while moving and plays the cast animation when it attacks.
- Captain and Ranger still use lettered tokens until their art is ready. Add a sheet and a `SPRITE_TYPES` entry in `src/main.js` to switch them over.

## Placeholders to replace

- Stats in `UNIT_STATS` (hp, move, attack, range) in `src/game.js`.
- Starting positions in `START_POSITIONS`.
- The board in `src/board.js`.

## Not built yet

- Relic: placement on the temple, pickup, and carrying it back to the home base (the win condition for the temple objective).
- Anything beyond the three basic unit types (abilities, special stats, status effects).

## Questions to settle with Garrett

1. **Movement:** orthogonal or diagonal? Can units pass through allies?
2. **Portals:** does teleporting end movement, as assumed here? Can a unit that teleports still attack this turn? Can a unit step through a portal without teleporting?
3. **Line of sight:** exact rule for trees. Is a tree that is adjacent to a target still a blocker? How are diagonal lines handled?
4. **Range:** Manhattan distance, or Chebyshev (diagonals count)?
5. **Damage:** flat attack value, or attack minus defense? Is there a defense stat?
6. **Turn order:** one action per unit, or a shared action pool per team?
7. **Temple and relic:** does the temple stay open after the mage is killed? How is the relic picked up, can it be dropped, and what happens if the carrier dies?
8. **Win condition:** is it returning the relic, or elimination? What happens if neither team can make progress?
