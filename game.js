'use strict';

/* =========================================================
   SEA BATTLE — game engine
   ========================================================= */

/* ---------------------------------------------------------
   Sound — fully synthesized via Web Audio, no external files
   --------------------------------------------------------- */
const Sound = (() => {
  let ctx = null;
  let muted = false;
  let ambientTimer = null;

  function ensureCtx() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) ctx = new AC();
    }
    if (ctx && ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  function noiseBuffer(c, duration) {
    const buffer = c.createBuffer(1, Math.max(1, Math.floor(c.sampleRate * duration)), c.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  function envGain(node, c, attack, decay, peak) {
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, c.currentTime);
    g.gain.linearRampToValueAtTime(peak, c.currentTime + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + attack + decay);
    node.connect(g);
    return g;
  }

  function playExplosion() {
    if (muted) return;
    const c = ensureCtx(); if (!c) return;
    const noise = c.createBufferSource();
    noise.buffer = noiseBuffer(c, 0.5);
    const filter = c.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1400, c.currentTime);
    filter.frequency.exponentialRampToValueAtTime(70, c.currentTime + 0.4);
    noise.connect(filter);
    const g1 = envGain(filter, c, 0.005, 0.42, 0.9);
    g1.connect(c.destination);
    noise.start(); noise.stop(c.currentTime + 0.5);

    const osc = c.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(130, c.currentTime);
    osc.frequency.exponentialRampToValueAtTime(32, c.currentTime + 0.32);
    const g2 = envGain(osc, c, 0.005, 0.32, 0.8);
    g2.connect(c.destination);
    osc.start(); osc.stop(c.currentTime + 0.38);
  }

  function playSplash() {
    if (muted) return;
    const c = ensureCtx(); if (!c) return;
    const noise = c.createBufferSource();
    noise.buffer = noiseBuffer(c, 0.35);
    const filter = c.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 0.7;
    filter.frequency.setValueAtTime(2000, c.currentTime);
    filter.frequency.exponentialRampToValueAtTime(450, c.currentTime + 0.28);
    noise.connect(filter);
    const g = envGain(filter, c, 0.004, 0.26, 0.55);
    g.connect(c.destination);
    noise.start(); noise.stop(c.currentTime + 0.33);
  }

  function playSeagull() {
    if (muted) return;
    const c = ensureCtx(); if (!c) return;
    const osc = c.createOscillator();
    osc.type = 'triangle';
    const startFreq = 850 + Math.random() * 350;
    osc.frequency.setValueAtTime(startFreq, c.currentTime);
    osc.frequency.linearRampToValueAtTime(startFreq * 0.55, c.currentTime + 0.16);
    osc.frequency.linearRampToValueAtTime(startFreq * 0.8, c.currentTime + 0.3);
    const g = envGain(osc, c, 0.02, 0.3, 0.05);
    g.connect(c.destination);
    osc.start(); osc.stop(c.currentTime + 0.38);
  }

  function playVictory() {
    if (muted) return;
    const c = ensureCtx(); if (!c) return;
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      const osc = c.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = f;
      const g = envGain(osc, c, 0.01, 0.3, 0.16);
      g.connect(c.destination);
      const t = c.currentTime + i * 0.12;
      osc.start(t); osc.stop(t + 0.35);
    });
  }

  function playDefeat() {
    if (muted) return;
    const c = ensureCtx(); if (!c) return;
    [392, 329.63, 261.63].forEach((f, i) => {
      const osc = c.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = f;
      const g = envGain(osc, c, 0.01, 0.5, 0.14);
      g.connect(c.destination);
      const t = c.currentTime + i * 0.22;
      osc.start(t); osc.stop(t + 0.55);
    });
  }

  function scheduleAmbient() {
    if (ambientTimer) clearTimeout(ambientTimer);
    const delay = 6000 + Math.random() * 9000;
    ambientTimer = setTimeout(() => { playSeagull(); scheduleAmbient(); }, delay);
  }
  function stopAmbient() { if (ambientTimer) clearTimeout(ambientTimer); ambientTimer = null; }

  function toggleMute() { muted = !muted; return muted; }
  function unlock() { ensureCtx(); }

  return { playExplosion, playSplash, playVictory, playDefeat, scheduleAmbient, stopAmbient, toggleMute, unlock, isMuted: () => muted };
})();

document.addEventListener('pointerdown', () => {
  Sound.unlock();
  Sound.scheduleAmbient();
}, { once: true });

document.getElementById('btn-mute').addEventListener('click', () => {
  Sound.unlock();
  const isMuted = Sound.toggleMute();
  document.getElementById('btn-mute').innerHTML = isMuted ? '&#128263;' : '&#128266;';
  if (isMuted) Sound.stopAmbient(); else Sound.scheduleAmbient();
});

const SIZE = 10;

const FLEET = [
  { id: 'battleship', length: 4, count: 1, label: 'Battleship' },
  { id: 'cruiser',    length: 3, count: 2, label: 'Cruiser'    },
  { id: 'destroyer',  length: 2, count: 3, label: 'Destroyer'  },
  { id: 'boat',       length: 1, count: 4, label: 'Scout Boat' },
];
const TOTAL_SHIPS = FLEET.reduce((s, f) => s + f.count, 0); // 10

// cell states
const EMPTY = 0, SHIP = 1, MISS = 2, HIT = 3, SUNK = 4;

/* ---------------------------------------------------------
   State
   --------------------------------------------------------- */
const state = {
  mode: null,        // 'computer' | 'friend'
  role: null,        // 'host' | 'guest' | null
  turn: null,        // 'me' | 'opp'
  awaiting: false,   // waiting on network round-trip

  own: { board: null, ships: null },   // my fleet
  enemy: { board: null, ships: null }, // AI fleet (computer mode) or tracking grid (friend mode)

  placement: {
    placed: [],           // [{typeId, length, cells:[{r,c}]}]
    orientation: 'horizontal',
    selectedType: null,
  },

  ai: {
    mode: 'hunt',
    targets: [],
    hits: [],
  },

  net: {
    peer: null,
    conn: null,
    roomCode: null,
  },

  boardEls: {}, // cache of built board DOM: {ownPlacement, ownGame, enemyGame}
};

/* ---------------------------------------------------------
   Utility: boards & ships
   --------------------------------------------------------- */
function emptyBoard() {
  return Array.from({ length: SIZE }, () => Array(SIZE).fill(EMPTY));
}

function inBounds(r, c) {
  return r >= 0 && r < SIZE && c >= 0 && c < SIZE;
}

function key(r, c) { return r + ',' + c; }

function shipCells(anchorR, anchorC, length, orientation) {
  const cells = [];
  for (let i = 0; i < length; i++) {
    cells.push(orientation === 'horizontal'
      ? { r: anchorR, c: anchorC + i }
      : { r: anchorR + i, c: anchorC });
  }
  return cells;
}

function canPlace(placedShips, candidateCells) {
  const occupied = new Set();
  for (const ship of placedShips) {
    for (const cell of ship.cells) {
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          occupied.add(key(cell.r + dr, cell.c + dc));
        }
      }
    }
  }
  for (const cell of candidateCells) {
    if (!inBounds(cell.r, cell.c)) return false;
    if (occupied.has(key(cell.r, cell.c))) return false;
  }
  return true;
}

function randomFleetPlacement() {
  // returns array of {typeId, length, cells:[{r,c}]}
  for (let attempt = 0; attempt < 200; attempt++) {
    const placed = [];
    let ok = true;
    for (const type of FLEET) {
      for (let n = 0; n < type.count; n++) {
        let placedThis = false;
        for (let tries = 0; tries < 200; tries++) {
          const orientation = Math.random() < 0.5 ? 'horizontal' : 'vertical';
          const maxR = orientation === 'vertical' ? SIZE - type.length : SIZE - 1;
          const maxC = orientation === 'horizontal' ? SIZE - type.length : SIZE - 1;
          const r = Math.floor(Math.random() * (maxR + 1));
          const c = Math.floor(Math.random() * (maxC + 1));
          const cells = shipCells(r, c, type.length, orientation);
          if (canPlace(placed, cells)) {
            placed.push({ typeId: type.id, length: type.length, cells });
            placedThis = true;
            break;
          }
        }
        if (!placedThis) { ok = false; break; }
      }
      if (!ok) break;
    }
    if (ok && placed.length === TOTAL_SHIPS) return placed;
  }
  // fallback: should basically never happen
  return null;
}

function buildBoardAndShips(placedShips) {
  const board = emptyBoard();
  const ships = placedShips.map((s, idx) => ({
    id: s.typeId + '-' + idx,
    typeId: s.typeId,
    length: s.length,
    cells: s.cells,
    hitCount: 0,
    sunk: false,
  }));
  ships.forEach((ship, idx) => {
    ship.cells.forEach(cell => { board[cell.r][cell.c] = SHIP; });
  });
  return { board, ships };
}

function findShipAt(ships, r, c) {
  return ships.find(s => !s.sunk && s.cells.some(cell => cell.r === r && cell.c === c));
}

// resolve an incoming shot against a board+ships; mutates board & ships
function resolveShot(target, r, c) {
  const { board, ships } = target;
  if (board[r][c] === SHIP) {
    board[r][c] = HIT;
    const ship = findShipAt(ships, r, c);
    ship.hitCount++;
    let sunk = false;
    let sunkCells = null;
    if (ship.hitCount === ship.length) {
      ship.sunk = true;
      sunk = true;
      sunkCells = ship.cells.slice();
      ship.cells.forEach(cell => { board[cell.r][cell.c] = SUNK; });
    }
    const allSunk = ships.every(s => s.sunk);
    return { result: sunk ? 'sunk' : 'hit', sunk, sunkCells, gameOver: allSunk };
  } else {
    board[r][c] = MISS;
    return { result: 'miss', sunk: false, sunkCells: null, gameOver: false };
  }
}

/* ---------------------------------------------------------
   AI (hunt / target)
   --------------------------------------------------------- */
function aiReset() {
  state.ai.mode = 'hunt';
  state.ai.targets = [];
  state.ai.hits = [];
}

function aiPickShot(board) {
  if (state.ai.targets.length > 0) {
    // prefer the most recently queued target
    return state.ai.targets.pop();
  }
  // hunt mode: checkerboard-weighted random cell
  const parity = [];
  const any = [];
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      if (board[r][c] === EMPTY || board[r][c] === SHIP) {
        any.push({ r, c });
        if ((r + c) % 2 === 0) parity.push({ r, c });
      }
    }
  }
  const pool = parity.length > 0 ? parity : any;
  return pool[Math.floor(Math.random() * pool.length)];
}

function aiRegisterResult(cell, res, board) {
  if (res.result === 'miss') return;

  if (res.sunk) {
    aiReset();
    return;
  }

  // hit but not sunk
  state.ai.hits.push(cell);
  const untried = (r, c) => inBounds(r, c) && board[r][c] !== MISS && board[r][c] !== HIT && board[r][c] !== SUNK;

  if (state.ai.hits.length === 1) {
    const { r, c } = cell;
    [[r-1,c],[r+1,c],[r,c-1],[r,c+1]].forEach(([nr, nc]) => {
      if (untried(nr, nc)) state.ai.targets.push({ r: nr, c: nc });
    });
  } else {
    // determine orientation from first two hits
    const [a, b] = state.ai.hits;
    const horizontal = a.r === b.r;
    // clear perpendicular guesses, refocus along the line
    state.ai.targets = state.ai.targets.filter(t => horizontal ? t.r === a.r : t.c === a.c);
    const rs = state.ai.hits.map(h => h.r), cs = state.ai.hits.map(h => h.c);
    if (horizontal) {
      const minC = Math.min(...cs), maxC = Math.max(...cs);
      if (untried(a.r, minC - 1)) state.ai.targets.push({ r: a.r, c: minC - 1 });
      if (untried(a.r, maxC + 1)) state.ai.targets.push({ r: a.r, c: maxC + 1 });
    } else {
      const minR = Math.min(...rs), maxR = Math.max(...rs);
      if (untried(minR - 1, a.c)) state.ai.targets.push({ r: minR - 1, c: a.c });
      if (untried(maxR + 1, a.c)) state.ai.targets.push({ r: maxR + 1, c: a.c });
    }
  }
}

/* ---------------------------------------------------------
   DOM: screen management
   --------------------------------------------------------- */
function showScreen(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.getElementById(id).classList.add('active');
  layoutFit();
}

/* ---------------------------------------------------------
   Dynamic layout — size boards to fit the viewport exactly,
   so nothing ever needs to scroll
   --------------------------------------------------------- */
function sizeSquareBoard(boardEl, containerEl, labelEl) {
  if (!containerEl) return;
  const labelHeight = labelEl ? labelEl.offsetHeight + 6 : 0;
  const availableHeight = containerEl.clientHeight - labelHeight;
  const availableWidth = containerEl.clientWidth;
  const size = Math.max(140, Math.min(availableWidth, availableHeight, 420));
  boardEl.style.width = size + 'px';
}

function layoutFit() {
  requestAnimationFrame(() => {
    const activeScreen = document.querySelector('.screen.active');
    if (!activeScreen) return;
    if (activeScreen.id === 'screen-placement') {
      sizeSquareBoard(ownBoardEl, document.querySelector('.board-holder'), null);
    } else if (activeScreen.id === 'screen-game') {
      const blocks = document.querySelectorAll('.board-block');
      const enemyBlock = blocks[0], ownBlock = blocks[1];
      sizeSquareBoard(enemyBoardEl, enemyBlock, enemyBlock.querySelector('.board-label'));
      sizeSquareBoard(selfBoardEl, ownBlock, ownBlock.querySelector('.board-label'));
    } else if (activeScreen.id === 'screen-over') {
      const block = document.querySelector('.over-board-block');
      if (block) sizeSquareBoard(overBoardEl, block, block.querySelector('.board-label'));
    }
  });
}

window.addEventListener('resize', layoutFit);
window.addEventListener('orientationchange', layoutFit);

document.querySelectorAll('[data-back]').forEach(btn => {
  btn.addEventListener('click', () => {
    if (state.net.conn) teardownConnection();
    showScreen(btn.dataset.back);
  });
});

/* ---------------------------------------------------------
   Board rendering
   --------------------------------------------------------- */
function buildBoardGrid(el) {
  el.innerHTML = '';
  el.cellsMap = [];

  const corner = document.createElement('div');
  corner.className = 'cell cell-label';
  el.appendChild(corner);

  for (let c = 0; c < SIZE; c++) {
    const lab = document.createElement('div');
    lab.className = 'cell cell-label';
    lab.textContent = String.fromCharCode(65 + c);
    el.appendChild(lab);
  }

  for (let r = 0; r < SIZE; r++) {
    const rowLab = document.createElement('div');
    rowLab.className = 'cell cell-label';
    rowLab.textContent = String(r + 1);
    el.appendChild(rowLab);

    el.cellsMap[r] = [];
    for (let c = 0; c < SIZE; c++) {
      const cell = document.createElement('div');
      cell.className = 'cell';
      cell.dataset.r = r;
      cell.dataset.c = c;
      el.appendChild(cell);
      el.cellsMap[r][c] = cell;
    }
  }
}

function paintCell(dom, value, opts) {
  dom.classList.remove('cell-ship', 'cell-miss', 'cell-hit', 'cell-sunk', 'rivet', 'last-shot');
  if (value === SHIP && opts.showShips) {
    dom.classList.add('cell-ship', 'rivet');
  } else if (value === MISS) {
    dom.classList.add('cell-miss');
  } else if (value === HIT) {
    dom.classList.add('cell-hit');
  } else if (value === SUNK) {
    dom.classList.add('cell-sunk');
    if (opts.showShips) dom.classList.add('cell-ship');
  }
}

function renderBoard(el, board, opts) {
  opts = opts || {};
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      paintCell(el.cellsMap[r][c], board[r][c], opts);
    }
  }
  if (opts.lastShot) {
    el.cellsMap[opts.lastShot.r][opts.lastShot.c].classList.add('last-shot');
  }
}

/* ---------------------------------------------------------
   Fleet key (how-to screen)
   --------------------------------------------------------- */
function renderFleetKey() {
  const el = document.getElementById('fleet-key');
  el.innerHTML = '';
  FLEET.forEach(type => {
    const row = document.createElement('div');
    row.className = 'fleet-key-row';
    const cellsWrap = document.createElement('div');
    cellsWrap.className = 'fleet-key-cells';
    for (let i = 0; i < type.length; i++) {
      const c = document.createElement('div');
      c.className = 'fleet-key-cell';
      cellsWrap.appendChild(c);
    }
    const label = document.createElement('div');
    label.className = 'fleet-key-label';
    label.textContent = `${type.label} \u00d7${type.count} (${type.length}-deck)`;
    row.appendChild(cellsWrap);
    row.appendChild(label);
    el.appendChild(row);
  });
}
renderFleetKey();

/* ---------------------------------------------------------
   Placement screen
   --------------------------------------------------------- */
const trayEl = document.getElementById('ship-tray');
const ownBoardEl = document.getElementById('own-board');
const btnReady = document.getElementById('btn-ready');

function remainingCount(typeId) {
  const type = FLEET.find(f => f.id === typeId);
  const used = state.placement.placed.filter(s => s.typeId === typeId).length;
  return type.count - used;
}

function renderTray() {
  trayEl.innerHTML = '';
  FLEET.forEach(type => {
    const remaining = remainingCount(type.id);
    const wrap = document.createElement('div');
    wrap.className = 'tray-ship' + (remaining === 0 ? ' used' : '') +
      (state.placement.selectedType === type.id ? ' selected' : '') +
      (state.placement.orientation === 'vertical' ? ' vertical' : '');
    wrap.dataset.type = type.id;

    const cellsWrap = document.createElement('div');
    cellsWrap.className = 'tray-ship-cells';
    for (let i = 0; i < type.length; i++) {
      const c = document.createElement('div');
      c.className = 'tray-ship-cell';
      cellsWrap.appendChild(c);
    }
    const countEl = document.createElement('div');
    countEl.className = 'tray-ship-count';
    countEl.textContent = `${type.label} \u00d7${remaining}`;

    wrap.appendChild(cellsWrap);
    wrap.appendChild(countEl);
    wrap.addEventListener('click', () => {
      if (remaining === 0) return;
      state.placement.selectedType = type.id;
      renderTray();
    });
    trayEl.appendChild(wrap);
  });
}

function autoSelectNextType() {
  const next = FLEET.find(f => remainingCount(f.id) > 0);
  state.placement.selectedType = next ? next.id : null;
}

function renderPlacementBoard(previewCells, previewValid) {
  const board = emptyBoard();
  state.placement.placed.forEach(ship => {
    ship.cells.forEach(cell => { board[cell.r][cell.c] = SHIP; });
  });
  renderBoard(ownBoardEl, board, { showShips: true });

  if (previewCells) {
    previewCells.forEach(cell => {
      if (!inBounds(cell.r, cell.c)) return;
      const dom = ownBoardEl.cellsMap[cell.r][cell.c];
      dom.classList.add('cell-ship', previewValid ? 'preview' : 'preview-invalid');
    });
  }
}

function placeSelectedShipAt(r, c) {
  const typeId = state.placement.selectedType;
  if (!typeId) return false;
  const type = FLEET.find(f => f.id === typeId);
  const cells = shipCells(r, c, type.length, state.placement.orientation);
  if (!canPlace(state.placement.placed, cells)) return false;
  state.placement.placed.push({ typeId, length: type.length, cells });
  autoSelectNextType();
  return true;
}

function removeShipAt(r, c) {
  const idx = state.placement.placed.findIndex(s => s.cells.some(cell => cell.r === r && cell.c === c));
  if (idx === -1) return false;
  state.placement.placed.splice(idx, 1);
  if (!state.placement.selectedType) autoSelectNextType();
  return true;
}

function updateReadyState() {
  btnReady.disabled = state.placement.placed.length !== TOTAL_SHIPS;
}

function resetPlacement() {
  state.placement.placed = [];
  state.placement.orientation = 'horizontal';
  autoSelectNextType();
  renderTray();
  renderPlacementBoard();
  updateReadyState();
}

buildBoardGrid(ownBoardEl);

ownBoardEl.addEventListener('click', (e) => {
  const cellDom = e.target.closest('.cell');
  if (!cellDom || cellDom.classList.contains('cell-label')) return;
  const r = +cellDom.dataset.r, c = +cellDom.dataset.c;

  if (removeShipAt(r, c)) {
    renderTray();
    renderPlacementBoard();
    updateReadyState();
    return;
  }
  if (placeSelectedShipAt(r, c)) {
    renderTray();
    renderPlacementBoard();
    updateReadyState();
  }
});

ownBoardEl.addEventListener('mousemove', (e) => {
  const cellDom = e.target.closest('.cell');
  if (!cellDom || cellDom.classList.contains('cell-label')) { renderPlacementBoard(); return; }
  const typeId = state.placement.selectedType;
  if (!typeId) { renderPlacementBoard(); return; }
  const type = FLEET.find(f => f.id === typeId);
  const r = +cellDom.dataset.r, c = +cellDom.dataset.c;
  const cells = shipCells(r, c, type.length, state.placement.orientation);
  const valid = canPlace(state.placement.placed, cells);
  renderPlacementBoard(cells, valid);
});
ownBoardEl.addEventListener('mouseleave', () => renderPlacementBoard());

document.getElementById('btn-rotate').addEventListener('click', () => {
  state.placement.orientation = state.placement.orientation === 'horizontal' ? 'vertical' : 'horizontal';
  renderTray();
  renderPlacementBoard();
});

document.getElementById('btn-random').addEventListener('click', () => {
  const placed = randomFleetPlacement();
  if (placed) {
    state.placement.placed = placed;
    state.placement.selectedType = null;
    renderTray();
    renderPlacementBoard();
    updateReadyState();
  }
});

document.getElementById('btn-clear').addEventListener('click', resetPlacement);

btnReady.addEventListener('click', onPlacementReady);

/* ---------------------------------------------------------
   Game flow: menu entry points
   --------------------------------------------------------- */
document.getElementById('btn-howto').addEventListener('click', () => showScreen('screen-howto'));

document.getElementById('btn-vs-computer').addEventListener('click', () => {
  state.mode = 'computer';
  state.role = null;
  enterPlacement();
});

document.getElementById('btn-vs-friend').addEventListener('click', () => {
  if (state.net.conn || state.net.peer) teardownConnection();
  state.mode = 'friend';
  state.net.selfReady = false;
  state.net.oppReady = false;
  friendEnemySunk = 0;
  document.getElementById('friend-choice').hidden = false;
  document.getElementById('host-panel').hidden = true;
  document.getElementById('join-panel').hidden = true;
  document.getElementById('join-code-input').value = '';
  document.getElementById('join-status').textContent = '';
  showScreen('screen-friend');
});

function enterPlacement() {
  resetPlacement();
  showScreen('screen-placement');
}

/* ---------------------------------------------------------
   Friend setup — PeerJS networking
   --------------------------------------------------------- */
function makeRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 5; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

function teardownConnection() {
  if (state.net.conn) { try { state.net.conn.close(); } catch (e) {} }
  if (state.net.peer) { try { state.net.peer.destroy(); } catch (e) {} }
  state.net.peer = null;
  state.net.conn = null;
  state.net.roomCode = null;
}

document.getElementById('btn-host').addEventListener('click', () => {
  document.getElementById('friend-choice').hidden = true;
  document.getElementById('host-panel').hidden = false;
  startHosting();
});

document.getElementById('btn-join').addEventListener('click', () => {
  document.getElementById('friend-choice').hidden = true;
  document.getElementById('join-panel').hidden = false;
});

document.getElementById('btn-copy-code').addEventListener('click', () => {
  if (!state.net.roomCode) return;
  navigator.clipboard?.writeText(state.net.roomCode).catch(() => {});
  const btn = document.getElementById('btn-copy-code');
  const original = btn.textContent;
  btn.textContent = 'Copied';
  setTimeout(() => { btn.textContent = original; }, 1200);
});

function startHosting() {
  state.role = 'host';
  const code = makeRoomCode();
  const peer = new Peer('seabattle-' + code, { debug: 0 });
  state.net.peer = peer;
  state.net.roomCode = code;
  document.getElementById('room-code-value').textContent = code;
  const statusEl = document.getElementById('host-status');

  peer.on('open', () => { statusEl.textContent = 'Waiting for your friend to connect\u2026'; });
  peer.on('connection', (conn) => {
    state.net.conn = conn;
    conn.on('open', () => {
      statusEl.textContent = 'Connected! Charting your waters\u2026';
      setupDataChannel(conn);
      setTimeout(() => enterPlacement(), 500);
    });
  });
  peer.on('error', (err) => {
    if (err.type === 'unavailable-id') {
      // retry with a fresh code
      try { peer.destroy(); } catch (e) {}
      startHosting();
    } else {
      statusEl.textContent = 'Connection trouble: ' + err.type + '. Try again.';
    }
  });
}

document.getElementById('btn-connect').addEventListener('click', () => {
  const input = document.getElementById('join-code-input');
  const code = input.value.trim().toUpperCase();
  const statusEl = document.getElementById('join-status');
  if (!code) return;
  state.role = 'guest';
  statusEl.textContent = 'Connecting\u2026';

  const peer = new Peer(undefined, { debug: 0 });
  state.net.peer = peer;
  peer.on('open', () => {
    const conn = peer.connect('seabattle-' + code, { reliable: true });
    state.net.conn = conn;
    conn.on('open', () => {
      statusEl.textContent = 'Connected! Charting your waters\u2026';
      setupDataChannel(conn);
      setTimeout(() => enterPlacement(), 500);
    });
    conn.on('error', () => { statusEl.textContent = 'Could not reach that code. Check it and try again.'; });
  });
  peer.on('error', (err) => {
    statusEl.textContent = 'Could not reach that code. Check it and try again.';
  });
});

function setupDataChannel(conn) {
  conn.on('data', handleNetMessage);
  conn.on('close', () => {
    if (document.getElementById('screen-game').classList.contains('active')) {
      logMessage('Connection to your friend was lost.');
    }
  });
}

function sendNet(msg) {
  if (state.net.conn && state.net.conn.open) state.net.conn.send(msg);
}

function handleNetMessage(msg) {
  switch (msg.type) {
    case 'ready':
      state.net.oppReady = true;
      if (state.net.selfReady) resolveBothReady();
      break;
    case 'start':
      state.turn = msg.first === state.role ? 'me' : 'opp';
      beginGameScreen();
      break;
    case 'shot':
      handleIncomingShot(msg.r, msg.c);
      break;
    case 'result':
      handleIncomingResult(msg);
      break;
    case 'rematch':
      friendEnemySunk = 0;
      resetPlacement();
      showScreen('screen-placement');
      logReset();
      break;
  }
}

function resolveBothReady() {
  if (state.role === 'host') {
    const first = Math.random() < 0.5 ? 'host' : 'guest';
    state.turn = first === 'host' ? 'me' : 'opp';
    sendNet({ type: 'start', first });
    beginGameScreen();
  } else {
    showScreen('screen-waiting');
    document.getElementById('waiting-text').textContent = 'Both fleets are charted \u2014 awaiting the first call\u2026';
  }
}

/* ---------------------------------------------------------
   Placement -> ready
   --------------------------------------------------------- */
function onPlacementReady() {
  const { board, ships } = buildBoardAndShips(state.placement.placed);
  state.own.board = board;
  state.own.ships = ships;

  if (state.mode === 'computer') {
    const aiPlaced = randomFleetPlacement();
    const built = buildBoardAndShips(aiPlaced);
    state.enemy.board = built.board;
    state.enemy.ships = built.ships;
    aiReset();
    state.turn = Math.random() < 0.5 ? 'me' : 'opp';
    beginGameScreen();
    if (state.turn === 'opp') setTimeout(aiTurn, 700);
  } else {
    // friend mode
    state.enemy.board = emptyBoard(); // tracking grid only, no ship info
    state.net.selfReady = true;
    sendNet({ type: 'ready' });
    if (state.net.oppReady) {
      resolveBothReady();
    } else {
      showScreen('screen-waiting');
      document.getElementById('waiting-text').textContent = 'Waiting for your friend to finish charting their waters\u2026';
    }
  }
}

/* ---------------------------------------------------------
   Game screen
   --------------------------------------------------------- */
const enemyBoardEl = document.getElementById('enemy-board');
const selfBoardEl = document.getElementById('self-board');
const overBoardEl = document.getElementById('over-board');
buildBoardGrid(enemyBoardEl);
buildBoardGrid(selfBoardEl);
buildBoardGrid(overBoardEl);

function shipsRemainingCount(ships) {
  return ships.filter(s => !s.sunk).length;
}

function logReset() {
  document.getElementById('log-strip').innerHTML = '';
}

function logMessage(text) {
  const el = document.getElementById('log-strip');
  el.innerHTML = `<span class="log-latest">${text}</span>`;
}

function updateTurnBanner() {
  const banner = document.getElementById('turn-banner');
  const text = document.getElementById('turn-text');
  if (state.turn === 'me') {
    banner.classList.remove('waiting-turn');
    text.textContent = 'Your move \u2014 fire when ready';
  } else {
    banner.classList.add('waiting-turn');
    text.textContent = state.mode === 'computer' ? 'The automaton is aiming\u2026' : "Awaiting your friend's shot\u2026";
  }
}

function updateScoreLine() {
  const mine = shipsRemainingCount(state.own.ships);
  const theirs = state.mode === 'computer'
    ? shipsRemainingCount(state.enemy.ships || [])
    : TOTAL_SHIPS - friendEnemySunk;
  document.getElementById('score-line').textContent =
    `Your fleet: ${mine}/${TOTAL_SHIPS}    Enemy fleet: ${theirs}/${TOTAL_SHIPS}`;
}

function beginGameScreen() {
  showScreen('screen-game');
  logReset();
  renderBoard(enemyBoardEl, state.enemy.board, { showShips: false });
  renderBoard(selfBoardEl, state.own.board, { showShips: true });
  updateTurnBanner();
  updateScoreLine();
  state.awaiting = false;
}

enemyBoardEl.addEventListener('click', (e) => {
  const cellDom = e.target.closest('.cell');
  if (!cellDom || cellDom.classList.contains('cell-label')) return;
  if (state.turn !== 'me' || state.awaiting) return;

  const r = +cellDom.dataset.r, c = +cellDom.dataset.c;
  const already = state.enemy.board[r][c];
  if (already === MISS || already === HIT || already === SUNK) return;

  if (state.mode === 'computer') {
    playerShotVsComputer(r, c);
  } else {
    state.awaiting = true;
    sendNet({ type: 'shot', r, c });
  }
});

function playerShotVsComputer(r, c) {
  const res = resolveShot(state.enemy, r, c);
  res.result === 'miss' ? Sound.playSplash() : Sound.playExplosion();
  renderBoard(enemyBoardEl, state.enemy.board, { showShips: false, lastShot: { r, c } });
  updateScoreLine();

  if (res.gameOver) { endGame(true); return; }

  if (res.result === 'miss') {
    logMessage('Miss. The wheel turns to the enemy.');
    state.turn = 'opp';
    updateTurnBanner();
    setTimeout(aiTurn, 700);
  } else {
    logMessage(res.sunk ? "Direct hit \u2014 enemy vessel sunk! Fire again." : 'Hit! Fire again.');
    updateTurnBanner();
  }
}

function aiTurn() {
  const cell = aiPickShot(state.own.board);
  const res = resolveShot(state.own, cell.r, cell.c);
  aiRegisterResult(cell, res, state.own.board);
  res.result === 'miss' ? Sound.playSplash() : Sound.playExplosion();
  renderBoard(selfBoardEl, state.own.board, { showShips: true, lastShot: cell });
  updateScoreLine();

  if (res.gameOver) { endGame(false); return; }

  if (res.result === 'miss') {
    logMessage("Enemy fires and misses. It's your move.");
    state.turn = 'me';
    updateTurnBanner();
  } else {
    logMessage(res.sunk ? 'One of your ships has gone down!' : 'Your fleet takes a hit.');
    setTimeout(aiTurn, 700);
  }
}

/* --- friend mode network shot handling --- */
function handleIncomingShot(r, c) {
  const res = resolveShot(state.own, r, c);
  res.result === 'miss' ? Sound.playSplash() : Sound.playExplosion();
  renderBoard(selfBoardEl, state.own.board, { showShips: true, lastShot: { r, c } });
  updateScoreLine();
  sendNet({ type: 'result', r, c, result: res.result, sunk: res.sunk, sunkCells: res.sunkCells, gameOver: res.gameOver });

  if (res.gameOver) { endGame(false); return; }

  if (res.result === 'miss') {
    logMessage("Your friend's shot misses. It's your move.");
    state.turn = 'me';
  } else {
    logMessage(res.sunk ? 'One of your ships has gone down!' : 'Your fleet takes a hit.');
    state.turn = 'opp';
  }
  updateTurnBanner();
}

let friendEnemySunk = 0;

function handleIncomingResult(msg) {
  const { r, c, result, sunk, gameOver } = msg;
  state.enemy.board[r][c] = result === 'miss' ? MISS : (sunk ? SUNK : HIT);
  result === 'miss' ? Sound.playSplash() : Sound.playExplosion();
  if (sunk && msg.sunkCells) {
    msg.sunkCells.forEach(cell => { state.enemy.board[cell.r][cell.c] = SUNK; });
    friendEnemySunk++;
  }
  renderBoard(enemyBoardEl, state.enemy.board, { showShips: false, lastShot: { r, c } });
  state.awaiting = false;

  if (gameOver) { endGame(true); return; }

  if (result === 'miss') {
    logMessage('Miss. The wheel turns to your friend.');
    state.turn = 'opp';
  } else {
    logMessage(sunk ? 'Direct hit \u2014 enemy vessel sunk! Fire again.' : 'Hit! Fire again.');
    state.turn = 'me';
  }
  updateTurnBanner();
  updateScoreLine();
}

/* ---------------------------------------------------------
   Game over
   --------------------------------------------------------- */
function endGame(won) {
  won ? Sound.playVictory() : Sound.playDefeat();
  const title = document.getElementById('over-title');
  const text = document.getElementById('over-text');
  const boardLabel = document.getElementById('over-board-label');

  const myLeft = shipsRemainingCount(state.own.ships);
  const myLost = TOTAL_SHIPS - myLeft;
  const theirLeft = state.mode === 'computer'
    ? shipsRemainingCount(state.enemy.ships || [])
    : TOTAL_SHIPS - friendEnemySunk;
  const theirLost = TOTAL_SHIPS - theirLeft;

  const opponentName = state.mode === 'computer' ? "the automaton's" : "your friend's";

  title.textContent = won ? 'You Win!' : 'You Lose';
  title.classList.toggle('lost', !won);
  text.textContent = won
    ? `Every vessel in ${opponentName} fleet rests on the seabed. You sank all ${theirLost} of their ships and lost ${myLost} of your own.`
    : `Your fleet has been sent to the deep. You sank ${theirLost} enemy ships before losing all ${myLost === 0 ? TOTAL_SHIPS : myLost} of your own.`;

  if (won) {
    boardLabel.textContent = 'Enemy Waters \u2014 Fleet Destroyed';
    renderBoard(overBoardEl, state.enemy.board, { showShips: true });
  } else {
    boardLabel.textContent = 'Your Fleet \u2014 Lost at Sea';
    renderBoard(overBoardEl, state.own.board, { showShips: true });
  }

  showScreen('screen-over');
}

document.getElementById('btn-rematch').addEventListener('click', () => {
  if (state.mode === 'friend' && state.net.conn) {
    sendNet({ type: 'rematch' });
    state.net.selfReady = false;
    state.net.oppReady = false;
    friendEnemySunk = 0;
    resetPlacement();
    showScreen('screen-placement');
  } else {
    resetPlacement();
    showScreen('screen-placement');
  }
});

document.getElementById('btn-menu').addEventListener('click', () => {
  if (state.net.conn) teardownConnection();
  state.mode = null;
  state.role = null;
  friendEnemySunk = 0;
  showScreen('screen-menu');
});
