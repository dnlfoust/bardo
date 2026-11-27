// Browser UI for Bardo. Depends on board.js and game.js being loaded first.
(function () {
  'use strict';

  const G = BardoGame;
  const boardEl = document.getElementById('board');
  const statusEl = document.getElementById('status');
  const endTurnBtn = document.getElementById('end-turn');

  let state = G.createGame(BOARD_LAYOUT);
  let selected = null;
  let validMoves = [];
  let validAttacks = [];
  let lastMessage = '';

  function select(unit) {
    selected = unit;
    validMoves = G.reachableMoves(state, unit);
    validAttacks = G.attackTargets(state, unit);
  }

  function clearSelection() {
    selected = null;
    validMoves = [];
    validAttacks = [];
  }

  function onCellClick(row, col) {
    if (state.winner) return;
    const occupant = G.unitAt(state, row, col);

    if (selected && occupant && validAttacks.includes(occupant)) {
      const res = G.attack(state, selected, occupant);
      const name = G.UNIT_STATS[selected.type].label;
      lastMessage = `${name} attacked${res.killed ? ' and defeated the target' : ''}.`;
      select(selected);
    } else if (selected && validMoves.some((m) => m.row === row && m.col === col)) {
      const res = G.moveUnit(state, selected, row, col);
      lastMessage = res.teleported ? 'Went through a portal.' : '';
      select(selected);
    } else if (occupant && occupant.team === state.currentTeam) {
      select(occupant);
      lastMessage = '';
    } else {
      clearSelection();
    }
    render();
  }

  function renderBoard() {
    const { rows, cols, tiles } = state.board;
    boardEl.style.gridTemplateColumns = `repeat(${cols}, var(--cell))`;
    boardEl.innerHTML = '';

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const tile = tiles[r][c];
        const cell = document.createElement('div');
        cell.className = `cell ${tile.kind}`;
        if (tile.kind === 'base') cell.classList.add(`base-${tile.team}`);
        if (tile.kind === 'portal') cell.classList.add(`portal-${tile.portal}`);
        if (tile.kind === 'temple') {
          cell.classList.add(state.templeOpen[state.currentTeam] ? 'open' : 'locked');
          cell.textContent = 'Temple';
        }
        if (tile.kind === 'portal') cell.textContent = `Portal ${tile.portal}`;
        if (tile.kind === 'base') cell.textContent = `Base ${tile.team}`;

        if (selected && selected.row === r && selected.col === c) cell.classList.add('selected');
        if (validMoves.some((m) => m.row === r && m.col === c)) cell.classList.add('move');
        const target = G.unitAt(state, r, c);
        if (target && validAttacks.includes(target)) cell.classList.add('attack');

        if (target) {
          const token = document.createElement('div');
          token.className = `unit team-${target.team} type-${target.type}`;
          if (G.isSpent(target)) token.classList.add('spent');
          token.innerHTML =
            `<span class="letter">${G.UNIT_STATS[target.type].label[0]}</span>` +
            `<span class="hp">${target.hp}/${target.maxHp}</span>`;
          cell.appendChild(token);
        }

        cell.addEventListener('click', () => onCellClick(r, c));
        boardEl.appendChild(cell);
      }
    }
  }

  function renderStatus() {
    const parts = [];
    if (state.winner) {
      parts.push(`Team ${state.winner} wins!`);
    } else {
      parts.push(`Team ${state.currentTeam}'s turn.`);
    }
    if (selected) {
      const name = G.UNIT_STATS[selected.type].label;
      parts.push(`${name} selected. Click a highlighted tile to move or an enemy to attack.`);
    }
    for (const team of [1, 2]) {
      if (state.templeOpen[team]) parts.push(`Temple open to team ${team}.`);
    }
    if (lastMessage) parts.push(lastMessage);
    statusEl.textContent = parts.join(' ');
  }

  function render() {
    renderBoard();
    renderStatus();
  }

  endTurnBtn.addEventListener('click', () => {
    if (state.winner) return;
    G.endTurn(state);
    clearSelection();
    lastMessage = '';
    render();
  });

  render();
})();
