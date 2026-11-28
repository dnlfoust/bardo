// Browser UI for Bardo. Depends on board.js and game.js being loaded first.
(function () {
  'use strict';

  const G = BardoGame;
  const cellsEl = document.getElementById('cells');
  const tokensEl = document.getElementById('tokens');
  const statusEl = document.getElementById('status');
  const endTurnBtn = document.getElementById('end-turn');

  const STEP_MS = 150; // time per tile while a unit walks

  let state = G.createGame(BOARD_LAYOUT);
  let selected = null;
  let validMoves = [];
  let validAttacks = [];
  let lastMessage = '';
  let busy = false;          // true while a move animation is playing
  let cellEls = [];         // DOM cells, indexed by row * cols + col
  const tokenEls = new Map(); // unit id -> token element

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const label = (unit) => G.UNIT_STATS[unit.type].label;

  function select(unit) {
    selected = unit;
    validMoves = G.findMoves(state, unit);
    validAttacks = G.attackTargets(state, unit);
    if (validMoves.length === 0 && validAttacks.length === 0) clearSelection();
  }

  function clearSelection() {
    selected = null;
    validMoves = [];
    validAttacks = [];
  }

  // Positions a token on a cell. `instant` skips the sliding transition.
  function placeToken(el, row, col, instant) {
    const cell = cellEls[row * state.board.cols + col];
    if (instant) el.style.transition = 'none';
    el.style.left = `${cell.offsetLeft}px`;
    el.style.top = `${cell.offsetTop}px`;
    if (instant) {
      void el.offsetWidth; // apply the position before restoring the transition
      el.style.transition = '';
    }
  }

  // Walks a unit along its path one tile at a time. A portal trip ends with
  // the unit disappearing into the entrance and reappearing at the exit.
  async function animateMove(unit, path, exit) {
    const el = tokenEls.get(unit.id);
    if (!el) return;
    for (const step of path) {
      placeToken(el, step.row, step.col, false);
      await sleep(STEP_MS);
    }
    if (exit) {
      el.style.opacity = '0';
      await sleep(STEP_MS);
      placeToken(el, exit.row, exit.col, true);
      el.style.opacity = '1';
      await sleep(STEP_MS);
    }
  }

  async function onCellClick(row, col) {
    if (busy || state.winner) return;
    const occupant = G.unitAt(state, row, col);

    if (selected && occupant && validAttacks.includes(occupant)) {
      const res = G.attack(state, selected, occupant);
      lastMessage = `${label(selected)} attacked${res.killed ? ' and defeated the target' : ''}.`;
      select(selected);
      render();
      return;
    }

    if (selected && validMoves.some((m) => m.row === row && m.col === col)) {
      const mover = selected;
      const res = G.moveUnit(state, mover, row, col);
      if (!res.ok) return;

      busy = true;
      clearSelection();
      lastMessage = '';
      renderStatus();
      await animateMove(mover, res.path, res.teleported ? res.exit : null);
      busy = false;

      select(mover);
      render();
      return;
    }

    if (occupant && occupant.team === state.currentTeam) {
      select(occupant);
      lastMessage = '';
    } else {
      clearSelection();
    }
    render();
  }

  function renderBoard() {
    const { rows, cols, tiles } = state.board;
    cellsEl.style.gridTemplateColumns = `repeat(${cols}, var(--cell))`;
    cellsEl.innerHTML = '';
    cellEls = [];

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const tile = tiles[r][c];
        const cell = document.createElement('div');
        cell.className = `cell ${tile.kind}`;
        if (tile.kind === 'base') cell.classList.add(`base-${tile.team}`);
        if (tile.kind === 'portal') {
          cell.classList.add(`portal-${tile.portal}`);
          cell.textContent = `Portal ${tile.portal}`;
        }
        if (tile.kind === 'temple') {
          cell.classList.add(state.templeOpen[state.currentTeam] ? 'open' : 'locked');
          cell.textContent = 'Temple';
        }
        if (tile.kind === 'base') cell.textContent = `Base ${tile.team}`;

        if (selected && selected.row === r && selected.col === c) cell.classList.add('selected');
        if (validMoves.some((m) => m.row === r && m.col === c)) cell.classList.add('move');
        const target = G.unitAt(state, r, c);
        if (target && validAttacks.includes(target)) cell.classList.add('attack');

        cell.addEventListener('click', () => onCellClick(r, c));
        cellsEl.appendChild(cell);
        cellEls.push(cell);
      }
    }
  }

  // Creates, moves, and updates a token for every living unit.
  function syncTokens() {
    const alive = new Set(state.units.map((u) => u.id));
    for (const [id, el] of tokenEls) {
      if (!alive.has(id)) {
        el.remove();
        tokenEls.delete(id);
      }
    }

    const ready = new Set(G.unitsReadyToAct(state, state.currentTeam));
    for (const unit of state.units) {
      let el = tokenEls.get(unit.id);
      if (!el) {
        el = document.createElement('div');
        el.className = 'token';
        el.innerHTML = '<div class="unit"><span class="letter"></span><span class="hp"></span></div>';
        tokensEl.appendChild(el);
        tokenEls.set(unit.id, el);
        placeToken(el, unit.row, unit.col, true);
      } else {
        placeToken(el, unit.row, unit.col, false);
      }

      const inner = el.firstElementChild;
      inner.className = `unit team-${unit.team} type-${unit.type}`;
      if (unit.team === state.currentTeam && ready.has(unit)) inner.classList.add('ready');
      if (unit.pendingExitStep) inner.classList.add('must-step');
      if (G.isSpent(unit)) inner.classList.add('spent');
      inner.querySelector('.letter').textContent = label(unit)[0];
      inner.querySelector('.hp').textContent = `${unit.hp}/${unit.maxHp}`;
    }
  }

  function renderStatus() {
    const parts = [];
    if (state.winner) {
      parts.push(`Team ${state.winner} wins!`);
    } else {
      parts.push(`Team ${state.currentTeam}'s turn.`);
      const ready = G.unitsReadyToAct(state, state.currentTeam);
      parts.push(ready.length
        ? `Can still act: ${ready.map(label).join(', ')}.`
        : 'No units can act. End the turn.');
      const stuck = ready.find((u) => u.pendingExitStep);
      if (stuck) parts.push(`${label(stuck)} must step off the portal exit.`);
    }
    if (selected) {
      parts.push(`${label(selected)} selected. Click a highlighted tile to move or an enemy to attack.`);
    }
    for (const team of [1, 2]) {
      if (state.templeOpen[team]) parts.push(`Temple open to team ${team}.`);
    }
    if (lastMessage) parts.push(lastMessage);
    statusEl.textContent = parts.join(' ');
  }

  function render() {
    renderBoard();
    syncTokens();
    renderStatus();
  }

  endTurnBtn.addEventListener('click', () => {
    if (busy || state.winner) return;
    const res = G.endTurn(state);
    if (!res.ok) {
      lastMessage = res.reason;
      renderStatus();
      return;
    }
    clearSelection();
    lastMessage = '';
    render();
  });

  render();
})();
