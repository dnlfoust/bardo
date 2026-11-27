const test = require('node:test');
const assert = require('node:assert');
const G = require('../src/game.js');
const { BOARD_LAYOUT } = require('../src/board.js');

const findUnit = (state, team, type) =>
  state.units.find((u) => u.team === team && u.type === type);

test('portal pairs are linked to each other', () => {
  const board = G.parseLayout(BOARD_LAYOUT);
  assert.deepStrictEqual(board.tiles[2][2].link, { row: 6, col: 6 });
  assert.deepStrictEqual(board.tiles[6][6].link, { row: 2, col: 2 });
});

test('units move orthogonally and never onto trees', () => {
  const state = G.createGame(BOARD_LAYOUT);
  const mage = findUnit(state, 1, 'mage'); // 2 movement, starts at [1,4]
  const dests = G.reachableMoves(state, mage);
  assert.ok(dests.some((d) => d.row === 2 && d.col === 4));
  assert.ok(dests.every((d) => G.tileAt(state, d.row, d.col).kind !== 'tree'));
});

test('portal entrance is a destination and teleports the unit to its partner', () => {
  const state = G.createGame(BOARD_LAYOUT);
  const mage = findUnit(state, 1, 'mage');
  mage.row = 2;
  mage.col = 1;
  const entrance = G.reachableMoves(state, mage).find((d) => d.row === 2 && d.col === 2);
  assert.ok(entrance, 'portal entrance should be clickable');
  assert.deepStrictEqual(entrance.exit, { row: 6, col: 6 });

  const res = G.moveUnit(state, mage, 2, 2);
  assert.strictEqual(res.ok, true);
  assert.strictEqual(res.teleported, true);
  assert.deepStrictEqual([mage.row, mage.col], [6, 6]);
  assert.strictEqual(mage.movesLeft, 1); // 2 points, 1 spent to step onto the portal
});

test('after teleporting, a unit can spend its remaining movement', () => {
  const state = G.createGame(BOARD_LAYOUT);
  const mage = findUnit(state, 1, 'mage');
  mage.row = 2;
  mage.col = 1;
  G.moveUnit(state, mage, 2, 2); // now at [6,6] with 1 point left

  const dests = G.reachableMoves(state, mage);
  assert.ok(dests.some((d) => d.row === 5 && d.col === 6));
  assert.ok(!dests.some((d) => d.row === 4 && d.col === 6)); // too far

  assert.strictEqual(G.moveUnit(state, mage, 5, 6).ok, true);
  assert.strictEqual(mage.movesLeft, 0);
});

test('a unit out of movement after a portal gets one free bordering step', () => {
  const state = G.createGame(BOARD_LAYOUT);
  const mage = findUnit(state, 1, 'mage');
  mage.row = 2;
  mage.col = 1;
  mage.movesLeft = 1; // only enough to step onto the portal
  G.moveUnit(state, mage, 2, 2);
  assert.strictEqual(mage.movesLeft, 0);
  assert.strictEqual(mage.bonusStep, true);

  const dests = G.reachableMoves(state, mage);
  assert.ok(dests.some((d) => d.row === 5 && d.col === 6));
  assert.ok(!dests.some((d) => d.row === 4 && d.col === 6)); // only one step

  G.moveUnit(state, mage, 5, 6);
  assert.strictEqual(mage.bonusStep, false);
  assert.deepStrictEqual(G.reachableMoves(state, mage), []);
});

test('a unit cannot teleport twice in one turn', () => {
  const state = G.createGame(BOARD_LAYOUT);
  const mage = findUnit(state, 1, 'mage');
  mage.row = 2;
  mage.col = 1;
  G.moveUnit(state, mage, 2, 2); // now at [6,6]
  // Stepping onto portal B at [6,2] area should not teleport again.
  const dests = G.reachableMoves(state, mage);
  assert.ok(dests.every((d) => !d.exit));
});

test('temple and its bordering tiles are locked until the enemy mage dies', () => {
  const state = G.createGame(BOARD_LAYOUT);
  const mage = findUnit(state, 1, 'mage');
  mage.row = 2;
  mage.col = 4;
  const locked = G.reachableMoves(state, mage);
  assert.ok(!locked.some((d) => d.row === 3 && d.col === 4)); // borders temple
  assert.ok(!locked.some((d) => d.row === 4 && d.col === 4)); // temple itself

  // Team 1 captain kills team 2 mage.
  const captain = findUnit(state, 1, 'captain');
  const enemyMage = findUnit(state, 2, 'mage');
  captain.row = 6;
  captain.col = 3;
  enemyMage.row = 6;
  enemyMage.col = 4;
  enemyMage.hp = 2;
  const res = G.attack(state, captain, enemyMage);
  assert.strictEqual(res.killed, true);
  assert.strictEqual(state.templeOpen[1], true);
  assert.strictEqual(state.templeOpen[2], false);

  const open = G.reachableMoves(state, mage);
  assert.ok(open.some((d) => d.row === 3 && d.col === 4));
  assert.ok(open.some((d) => d.row === 4 && d.col === 4));
});

test('the enemy team is also locked out of the temple area', () => {
  const state = G.createGame(BOARD_LAYOUT);
  const enemyMage = findUnit(state, 2, 'mage'); // starts at [7,4]
  const dests = G.reachableMoves(state, enemyMage);
  assert.ok(!dests.some((d) => d.row === 5 && d.col === 4)); // borders temple
});

test('trees block ranged attacks', () => {
  const layout = [
    '.........',
    '.........',
    '.........',
    '.........',
    '..T......',
    '.........',
    '.........',
    '.........',
    '.........',
  ];
  const state = G.createGame(layout);
  const ranger = findUnit(state, 1, 'ranger'); // range 4
  const enemy = findUnit(state, 2, 'ranger');
  ranger.row = 4;
  ranger.col = 0;

  enemy.row = 4;
  enemy.col = 4; // tree at col 2 sits between them
  assert.ok(!G.attackTargets(state, ranger).includes(enemy));

  enemy.row = 4;
  enemy.col = 1; // adjacent, nothing in between
  assert.ok(G.attackTargets(state, ranger).includes(enemy));
});

test('endTurn switches teams and restores the new active team', () => {
  const state = G.createGame(BOARD_LAYOUT);
  const captain = findUnit(state, 1, 'captain');
  captain.movesLeft = 0;
  captain.hasAttacked = true;
  captain.teleported = true;
  G.endTurn(state);
  assert.strictEqual(state.currentTeam, 2);
  G.endTurn(state);
  assert.strictEqual(state.currentTeam, 1);
  assert.strictEqual(captain.movesLeft, 3);
  assert.strictEqual(captain.hasAttacked, false);
  assert.strictEqual(captain.teleported, false);
});
