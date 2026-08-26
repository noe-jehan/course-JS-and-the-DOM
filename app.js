/* Youriding V3 — mini surf runner (Canvas 2D + DOM HUD) */

const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');
const container = document.getElementById('game-container');

const scoreEl = document.getElementById('score');
const bestEl = document.getElementById('best');
const livesEl = document.getElementById('lives');
const levelLabelEl = document.getElementById('level-label');
const xpFillEl = document.getElementById('xp-fill');
const comboTextEl = document.getElementById('combo-text');
const levelToastEl = document.getElementById('level-toast');

const startScreen = document.getElementById('start-screen');
const gameoverScreen = document.getElementById('gameover-screen');
const startBtn = document.getElementById('start-btn');
const restartBtn = document.getElementById('restart-btn');
const finalScoreEl = document.getElementById('final-score');
const finalLevelEl = document.getElementById('final-level');
const finalBestEl = document.getElementById('final-best');

const LANE_COUNT = 3;
const HIGH_SCORE_KEY = 'youriding-v3-highscore';
const LEVEL_NAMES = [
  'Débutant', 'Débutant confirmé', 'Intermédiaire', 'Intermédiaire+',
  'Confirmé', 'Confirmé+', 'Expert', 'Pro', 'Pro+', 'Légende'
];
const TRICKS = {
  reverse: { label: 'Air Reverse', points: 50 },
  frontside: { label: '360 Frontside', points: 45 },
  backside: { label: '360 Backside', points: 45 },
  grab: { label: 'Grab', points: 35 },
};

const KEYS = {
  left: ['ArrowLeft', 'KeyA', 'KeyQ'],
  right: ['ArrowRight', 'KeyD'],
  jump: ['ArrowUp', 'KeyW', 'KeyZ'],
  space: ['Space'],
};

let width = 0;
let height = 0;
let laneX = [];
let laneSpacing = 0;
let dpr = Math.max(1, window.devicePixelRatio || 1);

function resize() {
  const rect = container.getBoundingClientRect();
  width = rect.width;
  height = rect.height;
  dpr = Math.max(1, window.devicePixelRatio || 1);
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  laneSpacing = width / (LANE_COUNT + 1);
  laneX = [laneSpacing, laneSpacing * 2, laneSpacing * 3];

  if (player) {
    player.x = laneX[player.laneIndex];
    player.targetX = player.x;
    player.y = height * 0.78;
  }
}

window.addEventListener('resize', resize);

let player = null;
let obstacles = [];
let bestScore = Number(localStorage.getItem(HIGH_SCORE_KEY)) || 0;
let state = null;
let rafId = null;
let lastTime = 0;

function createPlayer() {
  return {
    laneIndex: 1,
    x: 0,
    targetX: 0,
    y: 0,
    width: 40,
    height: 58,
    jumping: false,
    jumpElapsed: 0,
    jumpDuration: 0.85,
    trickDone: false,
    lastTrick: '',
    lean: 0,
    invincible: 0,
  };
}

function createState() {
  return {
    running: false,
    elapsed: 0,
    score: 0,
    xpIntoLevel: 0,
    level: 1,
    lives: 3,
    speed: 230,
    spawnTimer: 0.9,
    lastRockLane: -1,
  };
}

function xpNeeded(level) {
  return 250 + level * 140;
}

function levelName(level) {
  const idx = Math.min(LEVEL_NAMES.length - 1, level - 1);
  return LEVEL_NAMES[idx];
}

function shiftLane(dir) {
  const next = player.laneIndex + dir;
  if (next < 0 || next >= LANE_COUNT) return;
  player.laneIndex = next;
  player.targetX = laneX[next];
  player.lean = dir;
}

function startJump() {
  player.jumping = true;
  player.jumpElapsed = 0;
  player.trickDone = false;
}

function popCombo(text) {
  comboTextEl.textContent = text;
  comboTextEl.classList.remove('pop');
  // eslint-disable-next-line no-unused-expressions
  void comboTextEl.offsetWidth; // restart CSS animation
  comboTextEl.classList.add('pop');
}

function maybeTrick(kind) {
  if (!player.jumping || player.trickDone) return;
  player.trickDone = true;
  const trick = TRICKS[kind];
  player.lastTrick = trick.label;
  addScore(trick.points, `${trick.label} +${trick.points}`);
}

function addScore(amount, popupText) {
  state.score += amount;
  state.xpIntoLevel += amount;
  let leveledUp = false;
  while (state.xpIntoLevel >= xpNeeded(state.level)) {
    state.xpIntoLevel -= xpNeeded(state.level);
    state.level += 1;
    leveledUp = true;
  }
  if (popupText) popCombo(popupText);
  if (leveledUp) {
    levelToastEl.textContent = `Niveau ${state.level} — ${levelName(state.level)} !`;
    levelToastEl.classList.remove('show');
    // eslint-disable-next-line no-unused-expressions
    void levelToastEl.offsetWidth;
    levelToastEl.classList.add('show');
  }
}

function handleAction(action) {
  if (!state.running) return;
  if (action === 'left') {
    shiftLane(-1);
    maybeTrick('frontside');
  } else if (action === 'right') {
    shiftLane(1);
    maybeTrick('backside');
  } else if (action === 'jump') {
    if (!player.jumping) startJump();
    else maybeTrick('reverse');
  } else if (action === 'space') {
    if (!player.jumping) startJump();
    else maybeTrick('grab');
  }
}

function keyToAction(code) {
  if (KEYS.left.includes(code)) return 'left';
  if (KEYS.right.includes(code)) return 'right';
  if (KEYS.jump.includes(code)) return 'jump';
  if (KEYS.space.includes(code)) return 'space';
  return null;
}

window.addEventListener('keydown', (e) => {
  const action = keyToAction(e.code);
  if (action) {
    e.preventDefault();
    handleAction(action);
  }
});

// Touch controls: left/right half of the screen = change lane, tap top area = jump.
let touchStartX = null;
let touchStartY = null;
canvas.addEventListener('touchstart', (e) => {
  const t = e.changedTouches[0];
  touchStartX = t.clientX;
  touchStartY = t.clientY;
}, { passive: true });

canvas.addEventListener('touchend', (e) => {
  if (touchStartX === null) return;
  const t = e.changedTouches[0];
  const dx = t.clientX - touchStartX;
  const dy = t.clientY - touchStartY;
  if (Math.abs(dy) > Math.abs(dx) && dy < -30) {
    handleAction('jump');
  } else if (Math.abs(dx) > 24) {
    handleAction(dx < 0 ? 'left' : 'right');
  } else {
    handleAction('jump');
  }
  touchStartX = null;
  touchStartY = null;
}, { passive: true });

function spawnObstacle() {
  const roll = Math.random();
  let type = 'rock';
  if (roll < 0.35) type = 'rock';
  else if (roll < 0.55) type = 'fin';
  else if (roll < 0.75) type = 'ramp';
  else type = 'star';

  let lane = Math.floor(Math.random() * LANE_COUNT);
  if (type === 'rock' && lane === state.lastRockLane && Math.random() < 0.7) {
    lane = (lane + 1 + Math.floor(Math.random() * 2)) % LANE_COUNT;
  }
  if (type === 'rock') state.lastRockLane = lane;

  obstacles.push({
    type,
    lane,
    y: -60,
    hit: false,
    spawnY: -60,
  });
}

function currentDifficulty() {
  const t = Math.min(state.elapsed, 90);
  return {
    speed: 230 + t * 2.4,
    minInterval: Math.max(0.5, 1.05 - t * 0.006),
    maxInterval: Math.max(0.9, 1.6 - t * 0.008),
  };
}

function update(dt) {
  state.elapsed += dt;
  const diff = currentDifficulty();
  state.speed = diff.speed;

  addScore(Math.round(state.speed * dt * 0.05));

  player.x += (player.targetX - player.x) * Math.min(1, dt * 12);
  player.lean *= 0.9;
  if (player.invincible > 0) player.invincible -= dt;

  if (player.jumping) {
    player.jumpElapsed += dt;
    if (player.jumpElapsed >= player.jumpDuration) {
      player.jumping = false;
      if (!player.trickDone) addScore(10, 'Saut +10');
    }
  }

  state.spawnTimer -= dt;
  if (state.spawnTimer <= 0) {
    spawnObstacle();
    state.spawnTimer = diff.minInterval + Math.random() * (diff.maxInterval - diff.minInterval);
  }

  for (let i = obstacles.length - 1; i >= 0; i -= 1) {
    const ob = obstacles[i];
    ob.y += state.speed * dt;

    if (!ob.hit && ob.lane === player.laneIndex) {
      const overlapping = Math.abs(ob.y - player.y) < player.height * 0.5;
      if (overlapping) {
        if (ob.type === 'rock' || ob.type === 'fin') {
          if (!player.jumping && player.invincible <= 0) {
            ob.hit = true;
            wipeout();
          }
        } else if (ob.type === 'ramp') {
          ob.hit = true;
          if (!player.jumping) startJump();
        } else if (ob.type === 'star') {
          ob.hit = true;
          addScore(25, 'Étoile +25');
        }
      }
    }

    if (ob.y > height + 60) obstacles.splice(i, 1);
  }

  if (state.score > bestScore) {
    bestScore = state.score;
  }
}

function wipeout() {
  state.lives -= 1;
  player.invincible = 1.4;
  popCombo('Wipeout !');
  if (state.lives <= 0) {
    endGame();
  }
}

function endGame() {
  state.running = false;
  cancelAnimationFrame(rafId);
  if (state.score > Number(localStorage.getItem(HIGH_SCORE_KEY) || 0)) {
    localStorage.setItem(HIGH_SCORE_KEY, String(Math.round(state.score)));
  }
  bestScore = Number(localStorage.getItem(HIGH_SCORE_KEY));
  finalScoreEl.textContent = Math.round(state.score);
  finalLevelEl.textContent = state.level;
  finalBestEl.textContent = Math.round(bestScore);
  gameoverScreen.classList.remove('hidden');
}

function drawSea() {
  ctx.clearRect(0, 0, width, height);
  const grad = ctx.createLinearGradient(0, 0, 0, height);
  grad.addColorStop(0, '#0a5f8a');
  grad.addColorStop(1, '#04395e');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  const laneWidth = laneSpacing;
  ctx.strokeStyle = 'rgba(232,251,255,0.12)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= LANE_COUNT; i += 1) {
    const x = i * laneWidth + (width - laneWidth * (LANE_COUNT + 1)) / 2 + laneWidth;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();
  }

  const phase = state.elapsed * state.speed * 0.02;
  ctx.strokeStyle = 'rgba(232,251,255,0.22)';
  ctx.lineWidth = 3;
  for (let row = 0; row < 6; row += 1) {
    const baseY = ((row * 140) + (phase % 140)) % (height + 140) - 70;
    ctx.beginPath();
    for (let x = -10; x <= width + 10; x += 12) {
      const y = baseY + Math.sin((x + phase * 3) * 0.04) * 8;
      if (x === -10) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
}

function drawRock(ob, x, y) {
  ctx.fillStyle = '#5a5f66';
  ctx.beginPath();
  ctx.ellipse(x, y, 24, 16, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#7d838c';
  ctx.beginPath();
  ctx.ellipse(x - 4, y - 4, 12, 7, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawFin(ob, x, y) {
  const wobble = Math.sin(ob.y * 0.03) * 6;
  ctx.fillStyle = '#2b2f33';
  ctx.beginPath();
  ctx.moveTo(x + wobble, y - 24);
  ctx.lineTo(x + wobble - 14, y + 12);
  ctx.lineTo(x + wobble + 14, y + 12);
  ctx.closePath();
  ctx.fill();
}

function drawRamp(ob, x, y) {
  ctx.fillStyle = '#ffd23f';
  ctx.beginPath();
  ctx.moveTo(x - 26, y + 14);
  ctx.lineTo(x + 26, y + 14);
  ctx.lineTo(x, y - 16);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#04395e';
  ctx.font = 'bold 14px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('▲', x, y + 8);
}

function drawStar(ob, x, y) {
  const spikes = 5;
  const outer = 13;
  const inner = 6;
  ctx.fillStyle = '#ffd23f';
  ctx.beginPath();
  for (let i = 0; i < spikes * 2; i += 1) {
    const r = i % 2 === 0 ? outer : inner;
    const angle = (Math.PI / spikes) * i - Math.PI / 2;
    const px = x + Math.cos(angle) * r;
    const py = y + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
}

function drawObstacles() {
  obstacles.forEach((ob) => {
    if (ob.hit && ob.type !== 'fin' && ob.type !== 'rock') return;
    const x = laneX[ob.lane];
    const y = ob.y;
    if (ob.type === 'rock') drawRock(ob, x, y);
    else if (ob.type === 'fin') drawFin(ob, x, y);
    else if (ob.type === 'ramp') drawRamp(ob, x, y);
    else if (ob.type === 'star') drawStar(ob, x, y);
  });
}

function drawPlayer() {
  const jumpProgress = player.jumping ? player.jumpElapsed / player.jumpDuration : 0;
  const arc = player.jumping ? Math.sin(jumpProgress * Math.PI) : 0;
  const liftY = arc * 46;
  const scale = 1 + arc * 0.12;
  const flashHidden = player.invincible > 0 && Math.floor(player.invincible * 10) % 2 === 0;

  if (flashHidden) return;

  ctx.save();
  ctx.translate(player.x, player.y - liftY);
  ctx.scale(scale, scale);
  ctx.rotate(player.lean * -0.25);

  if (player.jumping) {
    ctx.fillStyle = 'rgba(4,57,94,0.25)';
    ctx.beginPath();
    ctx.ellipse(0, liftY + 8, 20, 7, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = '#ff6b4a';
  ctx.beginPath();
  ctx.ellipse(0, 22, 24, 8, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#f4d9a0';
  ctx.beginPath();
  ctx.moveTo(-9, -6);
  ctx.lineTo(9, -6);
  ctx.lineTo(6, 16);
  ctx.lineTo(-6, 16);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#f4d9a0';
  ctx.beginPath();
  ctx.arc(0, -18, 9, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#04395e';
  ctx.fillRect(-8, -2, 16, 6);

  ctx.restore();
}

function render() {
  drawSea();
  drawObstacles();
  drawPlayer();
}

function updateHud() {
  scoreEl.textContent = Math.round(state.score);
  bestEl.textContent = `Record : ${Math.round(bestScore)}`;
  livesEl.textContent = '❤️'.repeat(Math.max(0, state.lives));
  levelLabelEl.textContent = `${levelName(state.level)} · Niv. ${state.level}`;
  const pct = Math.min(100, (state.xpIntoLevel / xpNeeded(state.level)) * 100);
  xpFillEl.style.width = `${pct}%`;
}

function loop(timestamp) {
  if (!state.running) return;
  const dt = Math.min(0.05, (timestamp - lastTime) / 1000 || 0);
  lastTime = timestamp;
  update(dt);
  render();
  updateHud();
  rafId = requestAnimationFrame(loop);
}

function resetGame() {
  player = createPlayer();
  state = createState();
  obstacles = [];
  resize();
  player.x = laneX[1];
  player.targetX = player.x;
  player.y = height * 0.78;
}

function startGame() {
  resetGame();
  state.running = true;
  startScreen.classList.add('hidden');
  gameoverScreen.classList.add('hidden');
  updateHud();
  lastTime = performance.now();
  rafId = requestAnimationFrame(loop);
}

startBtn.addEventListener('click', startGame);
restartBtn.addEventListener('click', startGame);

resize();
player = createPlayer();
state = createState();
player.x = laneX[1];
player.targetX = player.x;
player.y = height * 0.78;
bestEl.textContent = `Record : ${Math.round(bestScore)}`;
render();
