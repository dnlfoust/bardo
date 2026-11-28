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
  const dests = G.findMoves(state, mage);
  assert.ok(dests.some((d) => d.row === 2 && d.col === 4));
  assert.ok(dests.every((d) => G.tileAt(state, d.row, d.col).kind !== 'tree'));
});

test('each destination carries the path the unit walks, for animation', () => {
  const state = G.createGame(BOARD_LAYOUT);
  const ranger = findUnit(state, 1, 'ranger'); // 3 movement, starts at [1,6]
  const dest = G.findMoves(state, ranger).find((d) => d.row === 4 && d.col === 6);
  if (dest) {
    assert.strictEqual(dest.path.length, dest.cost);
    assert.deepStrictEqual(dest.path[dest.path.length - 1], { row: 4, col: 6 });
  }
  const near = G.findMoves(state, ranger).find((d) => d.row === 2 && d.col === 5);
  assert.deepStrictEqual(near.path, [{ row: 1, col: 5 }, { row: 2, col: 5 }]);
});

test('portal entrance is a destination and teleports the unit to its partner', () => {
  const state = G.createGame(BOARD_LAYOUT);
  const mage = findUnit(state, 1, 'mage');
  mage.row = 2;
  mage.col = 1;
  const entrance = G.findMoves(state, mage).find((d) => d.row === 2 && d.col === 2);
  assert.ok(entrance, 'portal entrance should be clickable');
  assert.deepStrictEqual(entrance.exit, { row: 6, col: 6 });

  const res = G.moveUnit(state, mage, 2, 2);
  assert.strictEqual(res.ok, true);
  assert.strictEqual(res.teleported, true);
  assert.deepStrictEqual(res.exit, { row: 6, col: 6 });
  assert.deepStrictEqual([mage.row, mage.col], [6, 6]);
  assert.strictEqual(mage.movesLeft, 1); // 2 points, 1 spent to step onto the portal
});

test('after leaving a portal with movement left, the unit must step off the exit first', () => {
  const state = G.createGame(BOARD_LAYOUT);
  const ranger = findUnit(state, 1, 'ranger');
  ranger.row = 2;
  ranger.col = 5;
  G.moveUnit(state, ranger, 2, 6); // through portal B, exits at [6,2]
  assert.deepStrictEqual([ranger.row, ranger.col], [6, 2]);
  assert.strictEqual(ranger.pendingExitStep, true);
  assert.strictEqual(ranger.movesLeft, 2);

  // Only tiles bordering the exit are legal until the forced step is taken.
  const dests = G.findMoves(state, ranger);
  assert.ok(dests.every((d) => Math.abs(d.row - 6) + Math.abs(d.col - 2) === 1));

  // Ending the turn is blocked while the step is pending.
  assert.strictEqual(G.endTurn(state).ok, false);
  assert.strictEqual(state.currentTeam, 1);
});

test('after the forced step, a unit can spend its remaining movement', () => {
  const state = G.createGame(BOARD_LAYOUT);
  const ranger = findUnit(state, 1, 'ranger');
  ranger.row = 2;
  ranger.col = 5;
  G.moveUnit(state, ranger, 2, 6); // exit at [6,2] with 2 points left
  G.moveUnit(state, ranger, 5, 2); // forced step up: 1 point spent

  assert.strictEqual(ranger.pendingExitStep, false);
  assert.strictEqual(ranger.movesLeft, 1);

  const dests = G.findMoves(state, ranger);
  assert.ok(dests.some((d) => d.row === 4 && d.col === 2));
  assert.ok(!dests.some((d) => d.row === 3 && d.col === 2)); // 2 steps away, too far

  assert.strictEqual(G.moveUnit(state, ranger, 4, 2).ok, true);
  assert.strictEqual(ranger.movesLeft, 0);
});

test('a unit out of movement after a portal still must step off the exit, for free', () => {
  const state = G.createGame(BOARD_LAYOUT);
  const mage = findUnit(state, 1, 'mage');
  mage.row = 2;
  mage.col = 1;
  mage.movesLeft = 1; // only enough to step onto the portal
  G.moveUnit(state, mage, 2, 2);
  assert.strictEqual(mage.movesLeft, 0);
  assert.strictEqual(mage.pendingExitStep, true);

  const dests = G.findMoves(state, mage);
  assert.ok(dests.some((d) => d.row === 5 && d.col === 6));
  assert.ok(!dests.some((d) => d.row === 4 && d.col === 6)); // only one step

  G.moveUnit(state, mage, 5, 6);
  assert.strictEqual(mage.pendingExitStep, false);
  assert.strictEqual(mage.movesLeft, 0);
  assert.deepStrictEqual(G.findMoves(state, mage), []);
});

test('a unit that just left a portal cannot attack until it steps off the exit', () => {
  const state = G.createGame(BOARD_LAYOUT);
  const ranger = findUnit(state, 1, 'ranger');
  ranger.row = 2;
  ranger.col = 5;
  const enemy = findUnit(state, 2, 'ranger');
  enemy.row = 6;
  enemy.col = 3; // within range of the exit at [6,2]

  G.moveUnit(state, ranger, 2, 6); // exit at [6,2], pending step
  assert.deepStrictEqual(G.attackTargets(state, ranger), []);
  assert.strictEqual(G.attack(state, ranger, enemy).ok, false);

  G.moveUnit(state, ranger, 5, 2); // forced step off the exit
  assert.ok(G.attackTargets(state, ranger).includes(enemy));
});

test('a unit cannot teleport twice in one turn', () => {
  const state = G.createGame(BOARD_LAYOUT);
  const ranger = findUnit(state, 1, 'ranger');
  ranger.row = 2;
  ranger.col = 5;
  G.moveUnit(state, ranger, 2, 6); // exit at [6,2]
  G.moveUnit(state, ranger, 6, 3); // forced step away from the exit

  // The exit at [6,2] is portal B again, but the unit has already teleported.
  const dests = G.findMoves(state, ranger);
  assert.ok(dests.every((d) => !d.exit));
  assert.ok(!dests.some((d) => d.row === 6 && d.col === 2));
});

test('temple and its bordering tiles are locked until the enemy mage dies', () => {
  const state = G.createGame(BOARD_LAYOUT);
  const mage = findUnit(state, 1, 'mage');
  mage.row = 2;
  mage.col = 4;
  const locked = G.findMoves(state, mage);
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

  const open = G.findMoves(state, mage);
  assert.ok(open.some((d) => d.row === 3 && d.col === 4));
  assert.ok(open.some((d) => d.row === 4 && d.col === 4));
});

test('the enemy team is also locked out of the temple area', () => {
  const state = G.createGame(BOARD_LAYOUT);
  const enemyMage = findUnit(state, 2, 'mage'); // starts at [7,4]
  const dests = G.findMoves(state, enemyMage);
  assert.ok(!dests.some((d) => d.row === 5 && d.col === 4)); // borders temple
});

test('units with movement left, or a forced step pending, are ready to act', () => {
  const state = G.createGame(BOARD_LAYOUT);
  assert.strictEqual(G.unitsReadyToAct(state, 1).length, 3);

  findUnit(state, 1, 'captain').movesLeft = 0;
  assert.strictEqual(G.unitsReadyToAct(state, 1).length, 2);

  const mage = findUnit(state, 1, 'mage');
  mage.movesLeft = 0;
  mage.pendingExitStep = true;
  assert.ok(G.unitsReadyToAct(state, 1).includes(mage));

  assert.strictEqual(G.unitsReadyToAct(state, 2).length, 3);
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
  assert.strictEqual(G.endTurn(state).ok, true);
  assert.strictEqual(state.currentTeam, 2);
  G.endTurn(state);
  assert.strictEqual(state.currentTeam, 1);
  assert.strictEqual(captain.movesLeft, 3);
  assert.strictEqual(captain.hasAttacked, false);
  assert.strictEqual(captain.teleported, false);
});
