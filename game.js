'use strict';

const COLS = 10;
const ROWS = 20;
const BLOCK = 30;

const COLORS = [
  null,
  '#4dd0e1', // I - cyan
  '#ffd54f', // O - yellow
  '#ba68c8', // T - purple
  '#81c784', // S - green
  '#e57373', // Z - red
  '#7986cb', // J - indigo
  '#ffb74d', // L - orange
];

const PIECES = [
  null,
  [[0,0,0,0],[1,1,1,1],[0,0,0,0],[0,0,0,0]], // I
  [[2,2],[2,2]],                               // O
  [[0,3,0],[3,3,3],[0,0,0]],                  // T
  [[0,4,4],[4,4,0],[0,0,0]],                  // S
  [[5,5,0],[0,5,5],[0,0,0]],                  // Z
  [[6,0,0],[6,6,6],[0,0,0]],                  // J
  [[0,0,7],[7,7,7],[0,0,0]],                  // L
];

const LINE_SCORES = [0, 100, 300, 500, 800];

// ---- Skins visuales ----
// Paletas por skin: el índice = identidad de la pieza/color (0 = null placeholder).
const SKINS = ['retro', 'neon', 'pastel', 'pixel'];
const SKIN_PALETTES = {
  retro: COLORS,
  neon: [null, '#00eaff', '#fff300', '#d400ff', '#00ff6a', '#ff1744', '#2979ff', '#ff9100'],
  pastel: [null, '#a8e6e8', '#fdf3b4', '#e4c1f0', '#c3ecc9', '#f6bcbc', '#c5caf0', '#fbd9ad'],
  pixel: COLORS,
};
const SKIN_KEY = 'tetris.skin';
let activeSkin = 'retro';

const canvas = document.getElementById('board');
const ctx = canvas.getContext('2d');
const nextCanvas = document.getElementById('next-canvas');
const nextCtx = nextCanvas.getContext('2d');
const scoreEl = document.getElementById('score');
const linesEl = document.getElementById('lines');
const levelEl = document.getElementById('level');
const overlay = document.getElementById('overlay');
const overlayTitle = document.getElementById('overlay-title');
const overlayScore = document.getElementById('overlay-score');
const restartBtn = document.getElementById('restart-btn');
const skinSelect = document.getElementById('skin-select');

const pauseMenu = document.getElementById('pause-menu');
const menuMain = document.getElementById('menu-main');
const menuControlsView = document.getElementById('menu-controls-view');
const menuResumeBtn = document.getElementById('menu-resume');
const menuRestartBtn = document.getElementById('menu-restart');
const menuControlsBtn = document.getElementById('menu-controls');
const menuControlsBackBtn = document.getElementById('menu-controls-back');
const startLevelSelect = document.getElementById('menu-start-level');

const startOverlay = document.getElementById('start-overlay');
const startBtn = document.getElementById('start-btn');
const startRecordsTable = document.getElementById('start-records');
const gameoverRecordsTable = document.getElementById('gameover-records');
const nameEntry = document.getElementById('name-entry');
const nameInput = document.getElementById('name-input');
const saveScoreBtn = document.getElementById('save-score-btn');
const resetRecordsBtnStart = document.getElementById('reset-records-btn-start');
const resetRecordsBtnOverlay = document.getElementById('reset-records-btn-overlay');

const HIGHSCORES_KEY = 'tetris.highscores';
const MAX_SCORES = 5;

let board, current, next, score, lines, level, paused, gameOver, lastTime, dropAccum, dropInterval, animId;
let startLevel = 1;
let combo, bestCombo, scoreSaved;

function createBoard() {
  return Array.from({ length: ROWS }, () => new Array(COLS).fill(0));
}

function randomPiece() {
  const type = Math.floor(Math.random() * 7) + 1;
  const shape = PIECES[type].map(row => [...row]);
  return { type, shape, x: Math.floor(COLS / 2) - Math.floor(shape[0].length / 2), y: 0 };
}

function collide(shape, ox, oy) {
  for (let r = 0; r < shape.length; r++) {
    for (let c = 0; c < shape[r].length; c++) {
      if (!shape[r][c]) continue;
      const nx = ox + c;
      const ny = oy + r;
      if (nx < 0 || nx >= COLS || ny >= ROWS) return true;
      if (ny >= 0 && board[ny][nx]) return true;
    }
  }
  return false;
}

function rotateCW(shape) {
  const rows = shape.length, cols = shape[0].length;
  const result = Array.from({ length: cols }, () => new Array(rows).fill(0));
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++)
      result[c][rows - 1 - r] = shape[r][c];
  return result;
}

function tryRotate() {
  const rotated = rotateCW(current.shape);
  const kicks = [0, -1, 1, -2, 2];
  for (const kick of kicks) {
    if (!collide(rotated, current.x + kick, current.y)) {
      current.shape = rotated;
      current.x += kick;
      return;
    }
  }
}

function merge() {
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      if (current.shape[r][c])
        board[current.y + r][current.x + c] = current.shape[r][c];
}

function clearLines() {
  let cleared = 0;
  for (let r = ROWS - 1; r >= 0; r--) {
    if (board[r].every(v => v !== 0)) {
      board.splice(r, 1);
      board.unshift(new Array(COLS).fill(0));
      cleared++;
      r++;
    }
  }
  if (cleared) {
    lines += cleared;
    score += (LINE_SCORES[cleared] || 0) * level;
    level = Math.floor(lines / 10) + 1;
    dropInterval = Math.max(100, 1000 - (level - 1) * 90);
    combo++;
    if (combo > bestCombo) bestCombo = combo;
    updateHUD();
  } else {
    combo = 0;
  }
}

function ghostY() {
  let gy = current.y;
  while (!collide(current.shape, current.x, gy + 1)) gy++;
  return gy;
}

function hardDrop() {
  const gy = ghostY();
  score += (gy - current.y) * 2;
  current.y = gy;
  lockPiece();
}

function softDrop() {
  if (!collide(current.shape, current.x, current.y + 1)) {
    current.y++;
    score += 1;
    updateHUD();
  } else {
    lockPiece();
  }
}

function lockPiece() {
  merge();
  clearLines();
  spawn();
}

function spawn() {
  current = next;
  next = randomPiece();
  if (collide(current.shape, current.x, current.y)) {
    endGame();
  }
  drawNext();
}

function updateHUD() {
  scoreEl.textContent = score.toLocaleString();
  linesEl.textContent = lines;
  levelEl.textContent = level;
}

function drawBlock(context, x, y, colorIndex, size, alpha) {
  if (!colorIndex) return;
  const palette = SKIN_PALETTES[activeSkin] || COLORS;
  const color = palette[colorIndex];
  const px = x * size + 1;
  const py = y * size + 1;
  const s = size - 2;
  context.save();
  context.globalAlpha = alpha ?? 1;
  switch (activeSkin) {
    case 'neon':
      drawNeonBlock(context, px, py, s, color);
      break;
    case 'pastel':
      drawPastelBlock(context, px, py, s, color);
      break;
    case 'pixel':
      drawPixelBlock(context, px, py, s, color);
      break;
    default:
      drawRetroBlock(context, px, py, s, color);
  }
  context.restore();
}

function drawRetroBlock(context, px, py, s, color) {
  context.fillStyle = color;
  context.fillRect(px, py, s, s);
  context.fillStyle = 'rgba(255,255,255,0.12)';
  context.fillRect(px, py, s, 4);
}

function drawNeonBlock(context, px, py, s, color) {
  context.shadowBlur = Math.max(8, s * 0.45);
  context.shadowColor = color;
  context.fillStyle = color;
  context.fillRect(px, py, s, s);
  context.shadowBlur = 0;
  // núcleo más claro para resaltar el brillo
  context.fillStyle = 'rgba(255,255,255,0.3)';
  context.fillRect(px + s * 0.28, py + s * 0.28, s * 0.44, s * 0.44);
}

function roundRectPath(context, px, py, s, r) {
  if (typeof context.roundRect === 'function') {
    context.beginPath();
    context.roundRect(px, py, s, s, r);
    return;
  }
  // Fallback para navegadores sin roundRect
  context.beginPath();
  context.moveTo(px + r, py);
  context.arcTo(px + s, py, px + s, py + s, r);
  context.arcTo(px + s, py + s, px, py + s, r);
  context.arcTo(px, py + s, px, py, r);
  context.arcTo(px, py, px + s, py, r);
  context.closePath();
}

function drawPastelBlock(context, px, py, s, color) {
  const r = Math.max(2, s * 0.28);
  context.fillStyle = color;
  roundRectPath(context, px, py, s, r);
  context.fill();
  context.fillStyle = 'rgba(255,255,255,0.28)';
  roundRectPath(context, px + s * 0.15, py + s * 0.12, s * 0.7, s * 0.32, r * 0.6);
  context.fill();
}

function drawPixelBlock(context, px, py, s, color) {
  context.fillStyle = color;
  context.fillRect(px, py, s, s);
  // textura en cuadrícula 4x4 (damero claro/oscuro)
  const cell = s / 4;
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) {
      if ((i + j) % 2 === 0) continue;
      context.fillStyle = (i * 2 + j) % 3 === 0
        ? 'rgba(255,255,255,0.18)'
        : 'rgba(0,0,0,0.18)';
      context.fillRect(px + i * cell, py + j * cell, cell, cell);
    }
  }
  // bisel pixelado: borde claro arriba/izquierda, oscuro abajo/derecha
  context.fillStyle = 'rgba(255,255,255,0.3)';
  context.fillRect(px, py, s, cell * 0.5);
  context.fillRect(px, py, cell * 0.5, s);
  context.fillStyle = 'rgba(0,0,0,0.3)';
  context.fillRect(px, py + s - cell * 0.5, s, cell * 0.5);
  context.fillRect(px + s - cell * 0.5, py, cell * 0.5, s);
}

function applySkin(skin) {
  if (!SKINS.includes(skin)) skin = 'retro';
  activeSkin = skin;
  document.body.classList.remove(...SKINS.map(s => 'skin-' + s));
  document.body.classList.add('skin-' + skin);
  try { localStorage.setItem(SKIN_KEY, skin); } catch (e) { /* ignore */ }
  if (skinSelect) skinSelect.value = skin;
  // Re-dibujar sin recargar
  if (board) draw();
  if (next) drawNext();
}

function gridColor() {
  return getComputedStyle(document.body).getPropertyValue('--grid').trim() || '#22222e';
}

function drawGrid() {
  ctx.strokeStyle = gridColor();
  ctx.lineWidth = 0.5;
  for (let c = 1; c < COLS; c++) {
    ctx.beginPath();
    ctx.moveTo(c * BLOCK, 0);
    ctx.lineTo(c * BLOCK, ROWS * BLOCK);
    ctx.stroke();
  }
  for (let r = 1; r < ROWS; r++) {
    ctx.beginPath();
    ctx.moveTo(0, r * BLOCK);
    ctx.lineTo(COLS * BLOCK, r * BLOCK);
    ctx.stroke();
  }
}

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  drawGrid();

  // board
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++)
      drawBlock(ctx, c, r, board[r][c], BLOCK);

  // ghost
  const gy = ghostY();
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      if (current.shape[r][c])
        drawBlock(ctx, current.x + c, gy + r, current.shape[r][c], BLOCK, 0.2);

  // current piece
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      drawBlock(ctx, current.x + c, current.y + r, current.shape[r][c], BLOCK);
}

function drawNext() {
  const NB = 30;
  nextCtx.clearRect(0, 0, nextCanvas.width, nextCanvas.height);
  const shape = next.shape;
  const offX = Math.floor((4 - shape[0].length) / 2);
  const offY = Math.floor((4 - shape.length) / 2);
  for (let r = 0; r < shape.length; r++)
    for (let c = 0; c < shape[r].length; c++)
      drawBlock(nextCtx, offX + c, offY + r, shape[r][c], NB);
}

// ---- Récords (localStorage) ----
function loadHighscores() {
  try {
    const raw = localStorage.getItem(HIGHSCORES_KEY);
    if (!raw) return [];
    const data = JSON.parse(raw);
    if (!Array.isArray(data)) return [];
    return data.filter(e => e && typeof e.score === 'number');
  } catch (e) {
    return [];
  }
}

function saveHighscores(scores) {
  try {
    localStorage.setItem(HIGHSCORES_KEY, JSON.stringify(scores));
  } catch (e) {
    /* almacenamiento no disponible */
  }
}

function qualifiesForTop(value) {
  if (value <= 0) return false;
  const scores = loadHighscores();
  if (scores.length < MAX_SCORES) return true;
  return value > scores[scores.length - 1].score;
}

function addHighscore(entry) {
  const scores = loadHighscores();
  scores.push(entry);
  scores.sort((a, b) => b.score - a.score);
  const trimmed = scores.slice(0, MAX_SCORES);
  saveHighscores(trimmed);
  return trimmed;
}

function renderRecords(table, highlightEntry) {
  const scores = loadHighscores();
  if (scores.length === 0) {
    table.innerHTML = '<tr><td class="empty" colspan="5">Sin récords todavía</td></tr>';
    return;
  }
  let html = '<tr><th>#</th><th>Nombre</th><th>Puntos</th><th>Combo</th><th>Líneas</th></tr>';
  scores.forEach((e, i) => {
    const isHL = highlightEntry && e.date === highlightEntry.date &&
      e.score === highlightEntry.score;
    const name = String(e.name || '—')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
    html += `<tr class="${isHL ? 'highlight' : ''}">` +
      `<td>${i + 1}</td>` +
      `<td>${name}</td>` +
      `<td>${(e.score || 0).toLocaleString()}</td>` +
      `<td>${e.combo || 0}</td>` +
      `<td>${e.lines || 0}</td>` +
      '</tr>';
  });
  table.innerHTML = html;
}

function resetHighscores() {
  if (!confirm('¿Seguro que quieres borrar todos los récords?')) return;
  saveHighscores([]);
  renderRecords(startRecordsTable);
  renderRecords(gameoverRecordsTable);
}

function endGame() {
  gameOver = true;
  cancelAnimationFrame(animId);
  overlayTitle.textContent = 'GAME OVER';
  overlayScore.textContent =
    `Puntuación: ${score.toLocaleString()} · Mejor combo: ${bestCombo} · Líneas: ${lines}`;
  scoreSaved = false;

  if (qualifiesForTop(score)) {
    nameEntry.classList.remove('hidden');
    nameInput.value = '';
    renderRecords(gameoverRecordsTable);
    setTimeout(() => nameInput.focus(), 50);
  } else {
    nameEntry.classList.add('hidden');
    renderRecords(gameoverRecordsTable);
  }
  overlay.classList.remove('hidden');
}

function showMenuView(view) {
  menuMain.classList.toggle('hidden', view !== 'main');
  menuControlsView.classList.toggle('hidden', view !== 'controls');
}

function openPauseMenu() {
  paused = true;
  cancelAnimationFrame(animId);
  showMenuView('main');
  pauseMenu.classList.remove('hidden');
}

function closePauseMenu() {
  paused = false;
  pauseMenu.classList.add('hidden');
  lastTime = performance.now();
  cancelAnimationFrame(animId);
  animId = requestAnimationFrame(loop);
}

function saveCurrentScore() {
  if (scoreSaved) return;
  const name = (nameInput.value || '').trim() || 'Anónimo';
  const entry = { name, score, combo: bestCombo, lines, date: Date.now() };
  addHighscore(entry);
  scoreSaved = true;
  nameEntry.classList.add('hidden');
  renderRecords(gameoverRecordsTable, entry);
  renderRecords(startRecordsTable);
}

function togglePause() {
  if (gameOver) return;
  if (paused) {
    closePauseMenu();
  } else {
    openPauseMenu();
  }
}

function loop(ts) {
  const dt = ts - lastTime;
  lastTime = ts;
  dropAccum += dt;
  if (dropAccum >= dropInterval) {
    dropAccum = 0;
    if (!collide(current.shape, current.x, current.y + 1)) {
      current.y++;
    } else {
      lockPiece();
    }
  }
  draw();
  animId = requestAnimationFrame(loop);
}

function init() {
  board = createBoard();
  score = 0;
  lines = 0;
  level = startLevel;
  paused = false;
  gameOver = false;
  combo = 0;
  bestCombo = 0;
  scoreSaved = false;
  dropInterval = Math.max(100, 1000 - (level - 1) * 90);
  dropAccum = 0;
  lastTime = performance.now();
  next = randomPiece();
  spawn();
  updateHUD();
  overlay.classList.add('hidden');
  pauseMenu.classList.add('hidden');
  showMenuView('main');
  startOverlay.classList.add('hidden');
  nameEntry.classList.add('hidden');
  cancelAnimationFrame(animId);
  animId = requestAnimationFrame(loop);
}

document.addEventListener('keydown', e => {
  if (e.code === 'KeyP' || e.code === 'Escape') { togglePause(); return; }
  if (paused || gameOver) return;
  switch (e.code) {
    case 'ArrowLeft':
      if (!collide(current.shape, current.x - 1, current.y)) current.x--;
      break;
    case 'ArrowRight':
      if (!collide(current.shape, current.x + 1, current.y)) current.x++;
      break;
    case 'ArrowDown':
      softDrop();
      break;
    case 'ArrowUp':
    case 'KeyX':
      tryRotate();
      break;
    case 'Space':
      e.preventDefault();
      hardDrop();
      break;
  }
  updateHUD();
});

restartBtn.addEventListener('click', init);
startBtn.addEventListener('click', init);
saveScoreBtn.addEventListener('click', saveCurrentScore);
nameInput.addEventListener('keydown', e => {
  if (e.code === 'Enter') { e.preventDefault(); saveCurrentScore(); }
  e.stopPropagation();
});
resetRecordsBtnStart.addEventListener('click', resetHighscores);
resetRecordsBtnOverlay.addEventListener('click', resetHighscores);

// ---- Menú de pausa ----
menuResumeBtn.addEventListener('click', closePauseMenu);
menuRestartBtn.addEventListener('click', init);
menuControlsBtn.addEventListener('click', () => showMenuView('controls'));
menuControlsBackBtn.addEventListener('click', () => showMenuView('main'));
startLevelSelect.addEventListener('change', () => {
  const val = parseInt(startLevelSelect.value, 10);
  startLevel = Number.isNaN(val) ? 1 : val;
});

// ---- Tema claro / oscuro (oscuro por defecto) ----
const themeSwitch = document.getElementById('theme-switch');
const themeLabel = document.querySelector('.theme-label');
function applyTheme(light) {
  document.body.classList.toggle('light', light);
  document.body.classList.toggle('dark', !light);
  themeLabel.textContent = light ? 'Modo claro' : 'Modo oscuro';
}
applyTheme(false);
themeSwitch.addEventListener('change', () => applyTheme(themeSwitch.checked));

// ---- Skin visual (persistida en localStorage) ----
let savedSkin = 'retro';
try { savedSkin = localStorage.getItem(SKIN_KEY) || 'retro'; } catch (e) { /* ignore */ }
skinSelect.addEventListener('change', () => applySkin(skinSelect.value));
applySkin(savedSkin);

// ---- Arranque: mostrar pantalla de inicio con récords (sin auto-start) ----
gameOver = true; // evita entradas de teclado antes de empezar
renderRecords(startRecordsTable);
startOverlay.classList.remove('hidden');
