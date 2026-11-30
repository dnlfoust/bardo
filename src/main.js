// Browser UI for Bardo. Depends on board.js and game.js being loaded first.
(function () {
  'use strict';

  const G = BardoGame;
  const cellsEl = document.getElementById('cells');
  const tokensEl = document.getElementById('tokens');
  const statusEl = document.getElementById('status');
  const endTurnBtn = document.getElementById('end-turn');
  const statCardsEl = document.getElementById('stat-cards');
  const tabEls = [...document.querySelectorAll('.tab')];

  const STEP_MS = 480; // time per tile while a unit walks; the walk cycle plays inside this
  const CAST_MS = 220; // time per cast frame

  // Sprite sheet per unit type. Types not listed here show a lettered token.
  // To add a unit, drop its sheet into assets/ and add a line here.
  const SHEETS = {
    mage: 'assets/mage_sheet.png',
    captain: 'assets/captain_sheet.png',
    ranger: 'assets/ranger_sheet.png',
  };
  const SPRITE_TYPES = new Set(Object.keys(SHEETS));

  // Projectiles fired by ranged units. The orb sheet is a single row of frames.
  // Until the file exists, the projectile is skipped.
  const PROJECTILES = {
    mage: { src: 'assets/orb_sheet.png', frame: 16, frames: 4, scale: 2, msPerTile: 200 },
  };

  // Portal tiles animate through 8 frames of 32px, drawn at 2x to fill the 64px cell.
  const PORTAL_SHEETS = {
    A: 'assets/portal1_sheet.png',
    B: 'assets/portal2_sheet.png',
  };
  const PORTAL = { frames: 8, frame: 32, scale: 2, msPerFrame: 120 };
  // Grass variants. Each tile picks one at random; the picks are fixed for the page's life.
  const GRASS_TILES = [
    'assets/grass.png',
    'assets/grass1.png',
    'assets/grass2.png',
    'assets/grass3.png',
  ];
  const GRASS_SEED = Math.floor(Math.random() * 2 ** 31);
  function grassFor(row, col) {
    let h = (row * 73856093) ^ (col * 19349663) ^ GRASS_SEED;
    h = Math.imul(h ^ (h >>> 13), 0x5bd1e995);
    h ^= h >>> 15;
    return GRASS_TILES[(h >>> 0) % GRASS_TILES.length];
  }
  // Tree tiles alternate between these two art pieces in a checkerboard pattern.
  const TREE_IMAGES = ['assets/tree1.png', 'assets/tree2.png'];
  let portalFrame = 0;   // frame currently shown on every portal tile
  let portalCells = [];  // DOM cells of the portal tiles on the board

  // Sprite sheet layout. Rows: 0 idle, 1-4 walk, 5-8 cast (captain: attack).
  // Columns: 0 down, 1 up, 2 left, 3 right (the order in the generated sheets).
  const SHEET = { frame: 32, scale: 2 };
  const ROW = { idle: 0, walk: [1, 2, 3, 4], cast: [5, 6, 7, 8] };
  const COL = { down: 0, up: 1, left: 2, right: 3 };
  const DIR_OF = { '-1,0': 'up', '1,0': 'down', '0,-1': 'left', '0,1': 'right' };

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const label = (unit) => G.UNIT_STATS[unit.type].label;

  let state = G.createGame(BOARD_LAYOUT);
  let selected = null;
  let validMoves = [];
  let validAttacks = [];
  let lastMessage = '';
  let busy = false;          // true while an animation is playing
  let cellEls = [];          // DOM cells, indexed by row * cols + col
  const tokenEls = new Map(); // unit id -> token element
  const shownPos = new Map(); // unit id -> {row, col} as currently drawn
  const facing = new Map();   // unit id -> 'up' | 'down' | 'left' | 'right'
  const projectileReady = {}; // unit type -> true once its sheet has loaded
  for (const [type, p] of Object.entries(PROJECTILES)) {
    const img = new Image();
    img.onload = () => { projectileReady[type] = true; };
    img.src = p.src;
  }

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
    shownPos.set(Number(el.dataset.id), { row, col });
  }

  // Shows one frame of a unit's sprite sheet. No-op for lettered tokens.
  function setFrame(unit, row, dir) {
    const sprite = tokenEls.get(unit.id)?.querySelector('.sprite');
    if (!sprite) return;
    const x = -COL[dir] * SHEET.frame;
    const y = -row * SHEET.frame;
    sprite.style.backgroundPosition = `${x}px ${y}px`;
  }

  // Units start facing the enemy: team 1 (top) faces down, team 2 (bottom) faces up.
  function facingOf(unit) {
    return facing.get(unit.id) || (unit.team === 1 ? 'down' : 'up');
  }

  // Walks a unit along its path one tile at a time. A portal trip ends with
  // the unit disappearing into the entrance and reappearing at the exit.
  async function animateMove(unit, path, exit) {
    const el = tokenEls.get(unit.id);
    if (!el) return;
    let prev = shownPos.get(unit.id);

    for (const cell of path) {
      const key = `${Math.sign(cell.row - prev.row)},${Math.sign(cell.col - prev.col)}`;
      if (DIR_OF[key]) facing.set(unit.id, DIR_OF[key]);
      // The token slides to the next tile over STEP_MS while the walk cycle plays through.
      placeToken(el, cell.row, cell.col, false);
      const frameMs = STEP_MS / ROW.walk.length;
      for (const row of ROW.walk) {
        setFrame(unit, row, facingOf(unit));
        await sleep(frameMs);
      }
      prev = cell;
    }
    setFrame(unit, ROW.idle, facingOf(unit));

    if (exit) {
      el.style.opacity = '0';
      await sleep(STEP_MS);
      placeToken(el, exit.row, exit.col, true);
      el.style.opacity = '1';
      await sleep(STEP_MS);
    }
  }

  // Turns a unit toward its target along the stronger axis, then plays the cast animation.
  async function playCast(attacker, target) {
    if (!SPRITE_TYPES.has(attacker.type)) return;
    const dr = target.row - attacker.row;
    const dc = target.col - attacker.col;
    let dir;
    if (Math.abs(dr) >= Math.abs(dc)) dir = dr < 0 ? 'up' : 'down';
    else dir = dc < 0 ? 'left' : 'right';
    facing.set(attacker.id, dir);
    for (const row of ROW.cast) {
      setFrame(attacker, row, dir);
      await sleep(CAST_MS);
    }
    setFrame(attacker, ROW.idle, dir);
  }

  // Top-left position that centres the projectile on a cell.
  function projectilePos(cell, p) {
    const size = p.frame * p.scale;
    return {
      left: cell.offsetLeft + (cell.offsetWidth - size) / 2,
      top: cell.offsetTop + (cell.offsetHeight - size) / 2,
    };
  }

  // Sends the orb from the attacker to the target in a straight line.
  async function fireProjectile(attacker, target) {
    const p = PROJECTILES[attacker.type];
    if (!p || !projectileReady[attacker.type]) return;

    const from = cellEls[attacker.row * state.board.cols + attacker.col];
    const to = cellEls[target.row * state.board.cols + target.col];
    const tiles = Math.hypot(target.row - attacker.row, target.col - attacker.col);
    const ms = Math.max(500, Math.round(tiles * p.msPerTile));

    const orb = document.createElement('div');
    orb.className = 'projectile';
    orb.style.backgroundImage = `url('${p.src}')`;
    orb.style.width = `${p.frame}px`;
    orb.style.height = `${p.frame}px`;
    const start = projectilePos(from, p);
    orb.style.left = `${start.left}px`;
    orb.style.top = `${start.top}px`;
    tokensEl.appendChild(orb);
    void orb.offsetWidth; // apply the start position before moving

    const end = projectilePos(to, p);
    orb.style.transition = `left ${ms}ms linear, top ${ms}ms linear`;
    orb.style.left = `${end.left}px`;
    orb.style.top = `${end.top}px`;

    // Cycle the orb's frames while it flies.
    const frameMs = 90;
    const steps = Math.ceil(ms / frameMs);
    for (let s = 0; s < steps; s++) {
      orb.style.backgroundPosition = `${-(s % p.frames) * p.frame}px 0px`;
      await sleep(frameMs);
    }
    orb.remove();
  }

  async function onCellClick(row, col) {
    if (busy || state.winner) return;
    const occupant = G.unitAt(state, row, col);

    if (selected && occupant && validAttacks.includes(occupant)) {
      const attacker = selected;
      const res = G.attack(state, attacker, occupant);
      lastMessage = `${label(attacker)} attacked${res.killed ? ' and defeated the target' : ''}.`;
      busy = true;
      clearSelection();
      renderStatus();
      await playCast(attacker, occupant);
      await fireProjectile(attacker, occupant);
      busy = false;
      select(attacker);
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

  function portalPosition() {
    return `${-portalFrame * PORTAL.frame * PORTAL.scale}px 0, 0 0`;
  }

  // Cycles every portal tile through its frames. Skipped when the user prefers reduced motion.
  function startPortalAnimation() {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    setInterval(() => {
      portalFrame = (portalFrame + 1) % PORTAL.frames;
      for (const cell of portalCells) cell.style.backgroundPosition = portalPosition();
    }, PORTAL.msPerFrame);
  }

  function renderBoard() {
    const { rows, cols, tiles } = state.board;
    cellsEl.style.gridTemplateColumns = `repeat(${cols}, var(--cell))`;
    cellsEl.innerHTML = '';
    cellEls = [];
    portalCells = [];

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const tile = tiles[r][c];
        const cell = document.createElement('div');
        cell.className = `cell ${tile.kind}`;
        if (tile.kind === 'base') cell.classList.add(`base-${tile.team}`);
        if (tile.kind === 'portal') {
          cell.classList.add(`portal-${tile.portal}`);
          cell.title = `Portal ${tile.portal}`;
          cell.style.backgroundImage = `url('${PORTAL_SHEETS[tile.portal]}'), url('${grassFor(r, c)}')`;
          cell.style.backgroundSize = `${PORTAL.frames * PORTAL.frame * PORTAL.scale}px ${PORTAL.frame * PORTAL.scale}px, ${PORTAL.frame * PORTAL.scale}px ${PORTAL.frame * PORTAL.scale}px`;
          cell.style.backgroundPosition = portalPosition();
          portalCells.push(cell);
        }
        if (tile.kind === 'temple') {
          cell.classList.add(state.templeOpen[state.currentTeam] ? 'open' : 'locked');
          cell.textContent = 'Temple';
        }
        if (tile.kind === 'base') cell.textContent = `Base ${tile.team}`;
        if (tile.kind === 'plain') cell.style.backgroundImage = `url('${grassFor(r, c)}')`;
        if (tile.kind === 'tree') {
          const art = TREE_IMAGES[(r + c) % TREE_IMAGES.length];
          const size = `${SHEET.frame * SHEET.scale}px ${SHEET.frame * SHEET.scale}px`;
          cell.style.backgroundImage = `url('${art}'), url('${grassFor(r, c)}')`;
          cell.style.backgroundSize = `${size}, ${size}`;
        }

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

  function createToken(unit) {
    const el = document.createElement('div');
    el.className = 'token';
    el.dataset.id = unit.id;
    if (SPRITE_TYPES.has(unit.type)) {
      el.innerHTML =
        '<div class="sprite-wrap"><div class="sprite"></div><span class="hp"></span></div>';
      el.querySelector('.sprite').style.backgroundImage = `url('${SHEETS[unit.type]}')`;
    } else {
      el.innerHTML = '<div class="unit"><span class="letter"></span><span class="hp"></span></div>';
    }
    tokensEl.appendChild(el);
    return el;
  }

  // Creates, moves, and updates a token for every living unit.
  function syncTokens() {
    const alive = new Set(state.units.map((u) => u.id));
    for (const [id, el] of tokenEls) {
      if (!alive.has(id)) {
        el.remove();
        tokenEls.delete(id);
        shownPos.delete(id);
        facing.delete(id);
      }
    }

    const ready = new Set(G.unitsReadyToAct(state, state.currentTeam));
    for (const unit of state.units) {
      let el = tokenEls.get(unit.id);
      if (!el) {
        el = createToken(unit);
        tokenEls.set(unit.id, el);
        placeToken(el, unit.row, unit.col, true);
      } else {
        placeToken(el, unit.row, unit.col, false);
      }

      const isReady = unit.team === state.currentTeam && ready.has(unit);
      const flags = [
        isReady ? 'ready' : '',
        unit.pendingExitStep ? 'must-step' : '',
        // Only the active team's finished units are dimmed; the other team shows in full color.
        unit.team === state.currentTeam && G.isSpent(unit) ? 'spent' : '',
      ].filter(Boolean);
      const hpText = `${unit.hp}/${unit.maxHp}`;

      if (SPRITE_TYPES.has(unit.type)) {
        const wrap = el.querySelector('.sprite-wrap');
        wrap.className = ['sprite-wrap', `team-${unit.team}`, ...flags].join(' ');
        el.querySelector('.hp').textContent = hpText;
        setFrame(unit, ROW.idle, facingOf(unit));
      } else {
        const inner = el.querySelector('.unit');
        inner.className = ['unit', `team-${unit.team}`, `type-${unit.type}`, ...flags].join(' ');
        inner.querySelector('.letter').textContent = label(unit)[0];
        inner.querySelector('.hp').textContent = hpText;
      }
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

  // Highlights End Turn when no unit on the active team can act.
  function updateEndTurnButton() {
    const done = !state.winner && G.unitsReadyToAct(state, state.currentTeam).length === 0;
    endTurnBtn.classList.toggle('ready', done);
  }

  // Stat cards for one team at a time, chosen by the tabs. Defeated units show as greyed cards.
  const PORTRAITS = {
    captain: 'assets/captain_portrait.png',
    mage: 'assets/mage_portrait.png',
    ranger: 'assets/ranger_portrait.png',
  };
  let statsTeam = 1;

  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  };

  function renderStats() {
    for (const tab of tabEls) tab.classList.toggle('active', Number(tab.dataset.team) === statsTeam);
    statCardsEl.innerHTML = '';

    for (const type of Object.keys(G.UNIT_STATS)) {
      const { label, hp: maxHp } = G.UNIT_STATS[type];
      const unit = state.units.find((u) => u.team === statsTeam && u.type === type);
      const hp = unit ? unit.hp : 0;

      const card = el('div', `stat-card team-${statsTeam}${unit ? '' : ' defeated'}`);
      const bar = el('div', 'hp-bar');
      const fill = el('div', 'hp-fill');
      fill.style.width = `${Math.max(0, (hp / maxHp) * 100)}%`;
      bar.append(fill, el('span', 'hp-text', unit ? `${hp}/${maxHp}` : 'Defeated'));

      const portrait = el('img', 'portrait');
      portrait.src = PORTRAITS[type];
      portrait.alt = label;

      card.append(el('div', 'card-name', label), bar, portrait);
      statCardsEl.append(card);
    }
  }

  function render() {
    renderBoard();
    syncTokens();
    renderStatus();
    updateEndTurnButton();
    renderStats();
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

  for (const tab of tabEls) {
    tab.addEventListener('click', () => {
      statsTeam = Number(tab.dataset.team);
      renderStats();
    });
  }

  startPortalAnimation();
  render();
})();
