// Core game rules for Bardo. No DOM code here, so it can be tested in Node.
(function (global) {
  'use strict';

  // PLACEHOLDER stats. Replace with the final numbers from the game design.
  const UNIT_STATS = {
    captain: { label: 'Captain', hp: 10, move: 3, attack: 3, range: 1 },
    mage: { label: 'Mage', hp: 6, move: 2, attack: 4, range: 3 },
    ranger: { label: 'Ranger', hp: 7, move: 3, attack: 2, range: 4 },
  };

  // PLACEHOLDER starting positions as [row, col].
  const START_POSITIONS = {
    1: { captain: [1, 2], mage: [1, 4], ranger: [1, 6] },
    2: { captain: [7, 2], mage: [7, 4], ranger: [7, 6] },
  };

  const DIRECTIONS = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  const UNIT_TYPES = Object.keys(UNIT_STATS);

  const statsOf = (unit) => UNIT_STATS[unit.type];
  const manhattan = (a, b) => Math.abs(a.row - b.row) + Math.abs(a.col - b.col);

  function parseLayout(lines) {
    const tiles = lines.map((line, row) =>
      [...line].map((ch, col) => {
        const tile = { row, col, kind: 'plain' };
        switch (ch) {
          case '.': break;
          case 'T': tile.kind = 'tree'; break;
          case 'X': tile.kind = 'temple'; break;
          case '1':
          case '2': tile.kind = 'base'; tile.team = Number(ch); break;
          case 'A':
          case 'B': tile.kind = 'portal'; tile.portal = ch; break;
          default: throw new Error(`Unknown tile "${ch}" at row ${row}, col ${col}`);
        }
        return tile;
      })
    );

    // Link each portal pair to its partner.
    const portals = {};
    tiles.flat().filter((t) => t.kind === 'portal').forEach((t) => {
      (portals[t.portal] = portals[t.portal] || []).push(t);
    });
    for (const [id, pair] of Object.entries(portals)) {
      if (pair.length !== 2) throw new Error(`Portal ${id} must appear exactly twice`);
      pair[0].link = { row: pair[1].row, col: pair[1].col };
      pair[1].link = { row: pair[0].row, col: pair[0].col };
    }

    return { rows: tiles.length, cols: tiles[0].length, tiles };
  }

  function createGame(layout) {
    const board = parseLayout(layout);
    const units = [];
    let nextId = 1;
    for (const team of [1, 2]) {
      for (const type of UNIT_TYPES) {
        const [row, col] = START_POSITIONS[team][type];
        const { hp, move } = UNIT_STATS[type];
        units.push({
          id: nextId++, team, type, row, col,
          hp, maxHp: hp,
          movesLeft: move,      // movement points remaining this turn
          teleported: false,    // has used a portal this turn
          bonusStep: false,     // one free step, granted after a portal leaves 0 movement
          hasAttacked: false,
        });
      }
    }
    return {
      board,
      units,
      currentTeam: 1,
      templeOpen: { 1: false, 2: false },
      winner: null,
      log: [],
    };
  }

  const tileAt = (state, row, col) =>
    (state.board.tiles[row] && state.board.tiles[row][col]) || null;
  const unitAt = (state, row, col) =>
    state.units.find((u) => u.row === row && u.col === col) || null;

  // A tile directly next to the temple (orthogonally).
  function bordersTemple(state, row, col) {
    return DIRECTIONS.some(([dr, dc]) => tileAt(state, row + dr, col + dc)?.kind === 'temple');
  }

  // The temple and the tiles bordering it stay closed to a team until
  // that team has killed the enemy mage.
  function canEnter(state, unit, tile) {
    if (!tile || tile.kind === 'tree') return false;
    const locked = !state.templeOpen[unit.team];
    if (locked && (tile.kind === 'temple' || bordersTemple(state, tile.row, tile.col))) {
      return false;
    }
    return true;
  }

  // Movement left this turn. A unit with no points left may still take one
  // free step, but only right after a portal trip that used its last point.
  function movementBudget(unit) {
    if (unit.movesLeft > 0) return unit.movesLeft;
    return unit.bonusStep ? 1 : 0;
  }

  // Legal destinations as {row, col, cost, exit?}.
  // Stepping onto a portal entrance is a destination. Choosing it sends the
  // unit to `exit`, the paired portal. A unit can teleport only once per turn.
  // Movement is orthogonal. Units cannot pass through other units or portals.
  function findMoves(state, unit) {
    const budget = movementBudget(unit);
    if (budget === 0) return [];

    const key = (r, c) => `${r},${c}`;
    const visited = new Set([key(unit.row, unit.col)]);
    let frontier = [{ row: unit.row, col: unit.col }];
    const results = [];

    for (let step = 1; step <= budget; step++) {
      const next = [];
      for (const from of frontier) {
        for (const [dr, dc] of DIRECTIONS) {
          const row = from.row + dr;
          const col = from.col + dc;
          if (visited.has(key(row, col))) continue;
          const tile = tileAt(state, row, col);
          if (!canEnter(state, unit, tile)) continue;
          if (unitAt(state, row, col)) continue;
          visited.add(key(row, col));

          if (tile.kind === 'portal') {
            if (!unit.teleported) {
              const exit = tile.link;
              const exitOpen = canEnter(state, unit, tileAt(state, exit.row, exit.col))
                && !unitAt(state, exit.row, exit.col);
              if (exitOpen) results.push({ row, col, cost: step, exit: { ...exit } });
            }
            continue; // portals are never passed through
          }
          results.push({ row, col, cost: step });
          next.push({ row, col });
        }
      }
      frontier = next;
    }
    return results;
  }

  const reachableMoves = findMoves;

  function spend(unit, cost) {
    if (unit.movesLeft > 0) {
      unit.movesLeft -= cost;
    } else {
      unit.bonusStep = false;
    }
  }

  function moveUnit(state, unit, row, col) {
    const option = findMoves(state, unit).find((m) => m.row === row && m.col === col);
    if (!option) return { ok: false, reason: 'That tile is out of reach or blocked.' };

    spend(unit, option.cost);

    if (option.exit) {
      unit.row = option.exit.row;
      unit.col = option.exit.col;
      unit.teleported = true;
      // Out of movement right at the portal: grant one free step onward.
      if (unit.movesLeft === 0) unit.bonusStep = true;
      return { ok: true, teleported: true, entrance: { row, col } };
    }

    unit.row = row;
    unit.col = col;
    return { ok: true, teleported: false };
  }

  // Line of sight: any tree strictly between the two units blocks the attack.
  function hasLineOfSight(state, from, to) {
    const steps = Math.max(Math.abs(to.row - from.row), Math.abs(to.col - from.col));
    for (let i = 1; i < steps; i++) {
      const row = Math.round(from.row + ((to.row - from.row) * i) / steps);
      const col = Math.round(from.col + ((to.col - from.col) * i) / steps);
      if (tileAt(state, row, col)?.kind === 'tree') return false;
    }
    return true;
  }

  // Enemies this unit can attack right now.
  function attackTargets(state, unit) {
    if (unit.hasAttacked) return [];
    const range = statsOf(unit).range;
    return state.units.filter((other) =>
      other.team !== unit.team &&
      manhattan(other, unit) <= range &&
      hasLineOfSight(state, unit, other));
  }

  function attack(state, attacker, target) {
    if (!attackTargets(state, attacker).includes(target)) {
      return { ok: false, reason: 'No valid target.' };
    }
    target.hp -= statsOf(attacker).attack;
    attacker.hasAttacked = true;

    const result = { ok: true, killed: false };
    if (target.hp <= 0) {
      result.killed = true;
      state.units = state.units.filter((u) => u !== target);
      // Killing the enemy mage opens the temple to the killer's team.
      if (target.type === 'mage') state.templeOpen[attacker.team] = true;
      // Placeholder win condition: eliminating every enemy unit.
      if (!state.units.some((u) => u.team === target.team)) state.winner = attacker.team;
    }
    return result;
  }

  // A unit is finished for the turn when it has attacked and has no movement left.
  function isSpent(unit) {
    return unit.hasAttacked && movementBudget(unit) === 0;
  }

  function resetUnit(unit) {
    unit.movesLeft = UNIT_STATS[unit.type].move;
    unit.teleported = false;
    unit.bonusStep = false;
    unit.hasAttacked = false;
  }

  function endTurn(state) {
    state.currentTeam = state.currentTeam === 1 ? 2 : 1;
    for (const u of state.units) {
      if (u.team === state.currentTeam) resetUnit(u);
    }
  }

  const api = {
    UNIT_STATS, START_POSITIONS, parseLayout, createGame,
    tileAt, unitAt, canEnter, movementBudget, findMoves, reachableMoves,
    moveUnit, hasLineOfSight, attackTargets, attack, isSpent, endTurn,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.BardoGame = api;
})(typeof window !== 'undefined' ? window : globalThis);
