// EMBERFALL — Survive the Wilds: main.js
// Game state, the update loop, input, HUD (stats, clock, quests, hotbar),
// build/craft panels, screenshot presets and the in-browser self-test.
// Loaded last; wires everything together and starts the loop.
'use strict';

var canvas = getElement('game');
var ctx = canvas.getContext('2d');

// ---------- canvas fills the window (no black bars) ----------
function fitCanvasToWindow() {
  var w = window.innerWidth, h = window.innerHeight;
  canvas.width = w; canvas.height = h;
  W = w; H = h;
  if (typeof S !== 'undefined' && S) {
    S.camX = clampValue(S.px - W / 2, 0, WORLD_W - W);
    S.camY = clampValue(S.py - H / 2, 0, WORLD_H - H);
  }
}
window.addEventListener('resize', fitCanvasToWindow);

// ---------- state ----------
var S;
function createFreshState() {
  return {
    started: false, paused: false, over: false, won: false,
    day: 1, time: 0.06,            // time in [0,1): 0 dawn, .25 noon, .5 dusk, .75 midnight
    px: 1200, py: 800, vx: 0, vy: 0, face: 1, moving: false, walkPhase: 0,
    hp: 100, hunger: 100, thirst: 100, warmth: 100,
    inv: { wood: 0, stone: 0, berry: 2, fiber: 0, meat: 0, cooked: 0 },
    gear: { axe: false, spear: false, torch: false },
    kills: 0, gathered: 0, woodCut: 0, built: 0, crafted: 0,
    structures: [],   // {kind:'fire'|'shelter'|'bench', x, y, lit}
    wolves: [], animals: [],
    particles: [], floaters: [],
    camX: 0, camY: 0, msg: '', msgT: 0,
    attackCd: 0, gatherCd: 0, hurtFlash: 0,
    buildMode: null, placing: null, // kind being placed
    fireflies: []
  };
}
var DAY_LEN = 150; // seconds per full day
function isNight() { return S.time > 0.55 && S.time < 0.96; }
function timeName() {
  if (S.time < 0.12) return 'Dawn';
  if (S.time < 0.38) return 'Morning';
  if (S.time < 0.52) return 'Afternoon';
  if (S.time < 0.62) return 'Dusk';
  if (S.time < 0.85) return 'Night';
  return 'Deep night';
}

// ---------- toasts, floaters, particles ----------
function showToast(msg) {
  S.msg = msg; S.msgT = 3;
  var t = getElement('toast'); t.textContent = msg; t.style.opacity = 1;
  clearTimeout(showToast._t);
  showToast._t = setTimeout(function () { t.style.opacity = 0; }, 2600);
}
function spawnFloater(x, y, text, color) {
  S.floaters.push({ x: x, y: y, text: text, color: color || '#ffe9a8', t: 1.2 });
}
function spawnBurst(x, y, color, n) {
  for (var i = 0; i < (n || 10); i++) {
    S.particles.push({ x: x, y: y, vx: randomBetween(-70, 70), vy: randomBetween(-110, -20), t: randomBetween(0.4, 0.9), color: color });
  }
}

// ---------- game over / restart ----------
function endGame(won) {
  S.over = true; S.won = won;
  getElement('end-title').textContent = won ? '🏆 You survived!' : '💀 The wilds took you';
  getElement('end-text').textContent = won
    ? 'Five days and five nights — through hunger, cold and wolves. Emberfall is yours.'
    : 'Day ' + S.day + ' was your last. The forest keeps what it catches.';
  getElement('end-stats').innerHTML = 'Days lived: <b>' + S.day + '</b> &nbsp;·&nbsp; Gathered: <b>' + S.gathered + '</b> &nbsp;·&nbsp; Built: <b>' + S.built + '</b> &nbsp;·&nbsp; Crafted: <b>' + S.crafted + '</b> &nbsp;·&nbsp; Kills: <b>' + S.kills + '</b>';
  getElement('overlay-end').classList.remove('hidden');
  playSoundEffect(won ? 'win' : 'lose');
}
function restartGame() {
  var keepShot = SHOT;
  S = createFreshState(); generateWorld(); spawnWildlife(); seedFireflies();
  getElement('overlay-end').classList.add('hidden');
  getElement('overlay-pause').classList.add('hidden');
  getElement('overlay-title').classList.remove('hidden');
  updateHud(); renderBuildAndCraftPanels();
  if (keepShot) applyScreenshotPreset(keepShot);
}

// ---------- HUD & panels ----------
var INV_DEF = [
  ['wood', '🪵', 'Wood'], ['stone', '🪨', 'Stone'], ['berry', '🫐', 'Berry'],
  ['fiber', '🌾', 'Fiber'], ['meat', '🍖', 'Meat'], ['cooked', '🍗', 'Cooked']
];
var QUESTS = [
  { text: 'Chop 10 wood', done: function () { return S.woodCut >= 10; } },
  { text: 'Build a campfire', done: function () { return S.structures.some(function (s) { return s.kind === 'fire'; }); } },
  { text: 'Craft a spear', done: function () { return S.gear.spear; } },
  { text: 'Survive the first night', done: function () { return S.day >= 2; } },
  { text: 'Survive Day 5 — win!', done: function () { return S.won; } }
];
var lastQuestSig = '';
function updateHud() {
  getElement('bar-hp').style.width = S.hp + '%'; getElement('txt-hp').textContent = Math.round(S.hp);
  getElement('bar-hunger').style.width = S.hunger + '%'; getElement('txt-hunger').textContent = Math.round(S.hunger);
  getElement('bar-thirst').style.width = S.thirst + '%'; getElement('txt-thirst').textContent = Math.round(S.thirst);
  getElement('bar-warmth').style.width = S.warmth + '%'; getElement('txt-warmth').textContent = Math.round(S.warmth);
  getElement('row-warmth').style.opacity = isNight() ? 1 : 0.45;
  getElement('day-label').textContent = 'Day ' + S.day + ' / 5';
  getElement('time-label').textContent = timeName() + (isNight() ? ' — wolves hunt' : '');
  getElement('time-sun').textContent = isNight() ? '🌙' : '☀';
  getElement('time-sun').style.left = (S.time * 100) + '%';
  // Quest tracker: only rebuild the list when a quest flips.
  var sig = QUESTS.map(function (q) { return q.done() ? '1' : '0'; }).join('');
  if (sig !== lastQuestSig) {
    lastQuestSig = sig;
    var ql = getElement('quest-list'); ql.innerHTML = '';
    QUESTS.forEach(function (q, i) {
      var li = document.createElement('li');
      li.className = q.done() ? 'done' : '';
      li.textContent = (q.done() ? '✓ ' : '○ ') + q.text;
      ql.appendChild(li);
    });
  }
  // Hotbar.
  var hb = getElement('hotbar'); hb.innerHTML = '';
  INV_DEF.forEach(function (d) {
    var div = document.createElement('div');
    div.className = 'slot';
    div.innerHTML = '<div class="ic">' + d[1] + '</div><div class="nm">' + d[2] + '</div><div class="ct">' + S.inv[d[0]] + '</div>';
    hb.appendChild(div);
  });
  var gear = document.createElement('div');
  gear.className = 'slot';
  gear.innerHTML = '<div class="ic">' + (S.gear.spear ? '🔱' : S.gear.axe ? '🪓' : '✋') + '</div><div class="nm">Weapon</div><div class="ct">' + (S.gear.spear ? 'Spear' : S.gear.axe ? 'Axe' : 'Hands') + '</div>';
  hb.appendChild(gear);
  // Context action button.
  var btn = getElement('btn-action');
  var r = nearestResource(95);
  var w = nearestWolf(95);
  if (w) { btn.textContent = '⚔️ Attack! [Space]'; btn.disabled = false; }
  else if (r) { btn.textContent = (r.kind === 'pine' || r.kind === 'oak' ? '🪓 Chop tree [E]' : r.kind === 'rock' ? '⛏️ Mine rock [E]' : r.kind === 'bush' ? '🫐 Pick berries [E]' : '🌾 Gather fiber [E]'); btn.disabled = false; }
  else if (distanceBetween(S.px, S.py, LAKE.x, LAKE.y) < 320) { btn.textContent = '💧 Drink [E]'; btn.disabled = false; }
  else if (nearCampfire() && S.inv.meat > 0) { btn.textContent = '🍖 Cook meat'; btn.disabled = false; }
  else if (nearShelterTent() && isNight()) { btn.textContent = '🛖 Rest until dawn'; btn.disabled = false; }
  else { btn.textContent = 'Explore — find trees & rocks'; btn.disabled = true; }
}
function renderBuildAndCraftPanels() {
  var bl = getElement('build-list'); bl.innerHTML = '';
  Object.keys(BUILD).forEach(function (k) {
    var b = BUILD[k];
    var div = document.createElement('div');
    div.className = 'recipe';
    div.innerHTML = '<div><b>' + b.name + '</b><br><span class="cost">' + costText(b.cost) + ' — ' + b.desc + '</span></div>';
    var btn = document.createElement('button');
    btn.textContent = S.placing === k ? 'Placing…' : 'Build';
    btn.disabled = !hasCost(b.cost);
    btn.onclick = function () { startPlacing(k); getElement('panel-build').classList.add('hidden'); };
    div.appendChild(btn);
    bl.appendChild(div);
  });
  var cl = getElement('craft-list'); cl.innerHTML = '';
  Object.keys(CRAFT).forEach(function (k) {
    var c = CRAFT[k];
    var div = document.createElement('div');
    div.className = 'recipe';
    div.innerHTML = '<div><b>' + c.name + '</b><br><span class="cost">' + costText(c.cost) + ' — ' + c.desc + '</span></div>';
    var btn = document.createElement('button');
    btn.textContent = 'Craft';
    btn.disabled = !hasCost(c.cost) || (k === 'axe' && S.gear.axe) || (k === 'spear' && S.gear.spear) || (c.needBench && !nearWorkbench());
    btn.onclick = function () { craftItem(k); };
    div.appendChild(btn);
    cl.appendChild(div);
  });
  var cookRow = document.createElement('div');
  cookRow.className = 'recipe';
  cookRow.innerHTML = '<div><b>🍗 Cook meat</b><br><span class="cost">1 🍖 raw meat, at a campfire</span></div>';
  var cookBtn = document.createElement('button');
  cookBtn.textContent = 'Cook';
  cookBtn.disabled = !(nearCampfire() && S.inv.meat > 0);
  cookBtn.onclick = function () { cookMeatAtCampfire(); };
  cookRow.appendChild(cookBtn);
  cl.appendChild(cookRow);
}

// ---------- input ----------
var keys = {};
var mouse = { x: 0, y: 0, wx: 0, wy: 0 };
window.addEventListener('keydown', function (e) {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].indexOf(e.key) >= 0) e.preventDefault();
  keys[e.key.toLowerCase()] = true;
  if (e.key === ' ') attackNearestThreat();
  if (e.key.toLowerCase() === 'e') gatherNearestResource();
  if (e.key.toLowerCase() === 'b') togglePanel('panel-build');
  if (e.key.toLowerCase() === 'c') togglePanel('panel-craft');
  if (e.key.toLowerCase() === 'p' || e.key === 'Escape') togglePause();
  if (e.key.toLowerCase() === 'm') toggleSound();
  if (e.key.toLowerCase() === 'h') getElement('panel-help').classList.toggle('hidden');
  if (e.key === '1') eatBerry();
  if (e.key === '2') drinkFromLake();
});
window.addEventListener('keyup', function (e) { keys[e.key.toLowerCase()] = false; });
canvas.addEventListener('mousemove', function (e) {
  var r = canvas.getBoundingClientRect();
  mouse.x = (e.clientX - r.left) * (W / r.width);
  mouse.y = (e.clientY - r.top) * (H / r.height);
  mouse.wx = mouse.x + S.camX; mouse.wy = mouse.y + S.camY;
});
canvas.addEventListener('click', function (e) {
  if (!S.started || S.over || S.paused) return;
  if (S.placing) { placeStructure(mouse.wx, mouse.wy); return; }
  var r = nearestResource(110);
  var w = nearestWolf(110);
  if (w && (!r || distanceBetween(S.px, S.py, w.x, w.y) < distanceBetween(S.px, S.py, r.x, r.y))) { attackNearestThreat(); return; }
  if (r) {
    var steps = 0;
    while (r.hp > 0 && steps++ < 6) { S.px = r.x + (S.px > r.x ? 70 : -70); gatherNearestResource(); S.gatherCd = 0; }
    return;
  }
  for (var i = 0; i < S.animals.length; i++) {
    if (distanceBetween(mouse.wx, mouse.wy, S.animals[i].x, S.animals[i].y) < 45) { attackNearestThreat(); return; }
  }
});
function togglePanel(id) {
  var el = getElement(id);
  var other = id === 'panel-build' ? getElement('panel-craft') : getElement('panel-build');
  other.classList.add('hidden');
  el.classList.toggle('hidden');
  if (!el.classList.contains('hidden')) renderBuildAndCraftPanels();
}
function togglePause() {
  if (!S.started || S.over) return;
  S.paused = !S.paused;
  getElement('overlay-pause').classList.toggle('hidden', !S.paused);
  getElement('btn-pause').textContent = S.paused ? '▶ Resume' : '⏸ Pause';
}
function toggleSound() {
  setSoundOn(!getSoundOn());
  getElement('btn-sound').textContent = getSoundOn() ? '🔊 Sound' : '🔇 Muted';
}
window.addEventListener('contextmenu', function (e) {
  if (S.placing) { e.preventDefault(); S.placing = null; S.buildMode = null; showToast('Placement cancelled.'); }
});
window.addEventListener('keydown', function (e) {
  if (e.key === 'Escape' && S.placing) { S.placing = null; S.buildMode = null; showToast('Placement cancelled.'); }
});

// ---------- update ----------
var lastT = 0;
function update(dt) {
  if (!S.started || S.paused || S.over) return;
  S.time += dt / DAY_LEN;
  if (S.time >= 1) {
    S.time -= 1; S.day++;
    if (S.day > 5) { endGame(true); return; }
    showToast('🌅 Day ' + S.day + ' — you survived the night!');
    playSoundEffect('pickup');
  }
  // Needs drain / recover.
  S.hunger = clampValue(S.hunger - dt * 0.55, 0, 100);
  S.thirst = clampValue(S.thirst - dt * 0.7, 0, 100);
  if (S.hunger <= 0) S.hp -= dt * 1.6;
  if (S.thirst <= 0) S.hp -= dt * 2.0;
  if (S.hunger > 60 && S.thirst > 60 && S.hp > 0) S.hp = clampValue(S.hp + dt * 0.8, 0, 100);
  // Warmth at night: the campfire is life.
  if (isNight()) {
    if (nearCampfire()) S.warmth = clampValue(S.warmth + dt * 8, 0, 100);
    else S.warmth = clampValue(S.warmth - dt * 2.2, 0, 100);
    if (S.warmth <= 0) S.hp -= dt * 1.2;
  } else {
    S.warmth = clampValue(S.warmth + dt * 4, 0, 100);
  }
  if (S.hp <= 0) { S.hp = 0; endGame(false); return; }
  // Movement.
  var sp = 230, mx = 0, my = 0;
  if (keys['w'] || keys['arrowup']) my -= 1;
  if (keys['s'] || keys['arrowdown']) my += 1;
  if (keys['a'] || keys['arrowleft']) mx -= 1;
  if (keys['d'] || keys['arrowright']) mx += 1;
  if (mx || my) {
    var len = Math.sqrt(mx * mx + my * my);
    S.px = clampValue(S.px + (mx / len) * sp * dt, 40, WORLD_W - 40);
    S.py = clampValue(S.py + (my / len) * sp * dt, 40, WORLD_H - 40);
    S.face = mx < 0 ? -1 : mx > 0 ? 1 : S.face;
    S.moving = true; S.walkPhase += dt * 10;
  } else S.moving = false;
  if (lakeContains(S.px, S.py)) { // wade out: push back toward shore
    var dx = S.px - LAKE.x, dy = S.py - LAKE.y;
    var d = Math.sqrt(dx * dx + dy * dy) || 1;
    S.px = LAKE.x + (dx / d) * LAKE.rx * 1.02;
    S.py = LAKE.y + (dy / d) * LAKE.ry * 1.02;
  }
  S.camX = clampValue(S.px - W / 2, 0, WORLD_W - W);
  S.camY = clampValue(S.py - H / 2, 0, WORLD_H - H);
  S.attackCd = Math.max(0, S.attackCd - dt);
  S.gatherCd = Math.max(0, S.gatherCd - dt);
  S.hurtFlash = Math.max(0, S.hurtFlash - dt);
  updateWolves(dt);
  updateWildlife(dt);
  // Particles & floaters.
  S.particles.forEach(function (p) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 160 * dt; p.t -= dt; });
  S.particles = S.particles.filter(function (p) { return p.t > 0; });
  S.floaters.forEach(function (fl) { fl.y -= 30 * dt; fl.t -= dt; });
  S.floaters = S.floaters.filter(function (fl) { return fl.t > 0; });
  resources.forEach(function (r) { r.shake = Math.max(0, r.shake - dt); });
  if (S.msgT > 0) S.msgT -= dt;
  updateHud();
}
function updateWolves(dt) {
  var want = isNight() ? Math.min(2 + S.day, 6) : 0;
  if (S.wolves.length < want && rng() < dt * 0.25) spawnWolfAtNight();
  for (var i = S.wolves.length - 1; i >= 0; i--) {
    var w = S.wolves[i];
    w.flash = Math.max(0, (w.flash || 0) - dt);
    w.atkCd = Math.max(0, (w.atkCd || 0) - dt);
    if (!isNight() && rng() < dt * 0.2) { S.wolves.splice(i, 1); continue; }
    var d = distanceBetween(S.px, S.py, w.x, w.y);
    var f = nearCampfire();
    var scared = f && distanceBetween(w.x, w.y, f.x, f.y) < 170;
    if (d > 34 && !scared) {
      w.x += ((S.px - w.x) / d) * w.speed * dt;
      w.y += ((S.py - w.y) / d) * w.speed * dt;
    } else if (scared) {
      w.x += ((w.x - f.x) / (distanceBetween(w.x, w.y, f.x, f.y) || 1)) * 120 * dt;
      w.y += ((w.y - f.y) / (distanceBetween(w.x, w.y, f.x, f.y) || 1)) * 120 * dt;
    }
    if (d < 40 && w.atkCd <= 0) {
      w.atkCd = 1.1;
      S.hp = clampValue(S.hp - w.atk, 0, 100);
      S.hurtFlash = 0.35; playSoundEffect('hurt');
      spawnFloater(S.px, S.py - 40, '-' + w.atk + ' HP 🐺', '#ff8a80');
      showToast('A wolf bites you! Fight back or run to the fire!');
      if (S.hp <= 0) { S.hp = 0; endGame(false); return; }
    }
  }
}
function updateWildlife(dt) {
  S.animals.forEach(function (a) {
    a.wt -= dt;
    var pd = distanceBetween(S.px, S.py, a.x, a.y);
    if (pd < 130 || a.flee > 0) {
      a.flee = Math.max(0, (a.flee || 0) - dt);
      a.dir = Math.atan2(a.y - S.py, a.x - S.px);
      a.x = clampValue(a.x + Math.cos(a.dir) * (a.kind === 'deer' ? 150 : 190) * dt, 40, WORLD_W - 40);
      a.y = clampValue(a.y + Math.sin(a.dir) * (a.kind === 'deer' ? 150 : 190) * dt, 40, WORLD_H - 40);
    } else if (a.wt <= 0) {
      a.dir = randomBetween(0, Math.PI * 2); a.wt = randomBetween(2, 6);
      a.x = clampValue(a.x + Math.cos(a.dir) * 30 * dt, 40, WORLD_W - 40);
      a.y = clampValue(a.y + Math.sin(a.dir) * 30 * dt, 40, WORLD_H - 40);
    }
  });
}

// ---------- screenshot presets (real renders for screenshots) ----------
function applyScreenshotPreset(shot) {
  S.started = true; S.paused = false;
  getElement('overlay-title').classList.add('hidden');
  if (shot === 'day') {
    // Cover: bright morning camp by the lake — HUD, campfire, shelter,
    // workbench, deer + rabbit, full hotbar, quests in progress.
    S.time = 0.25; S.day = 1;
    S.px = 1500; S.py = 900;
    S.inv = { wood: 12, stone: 8, berry: 6, fiber: 5, meat: 2, cooked: 2 };
    S.gear.axe = true; S.gear.spear = true;
    S.structures.push({ kind: 'fire', x: 1500, y: 820, lit: true });
    S.structures.push({ kind: 'shelter', x: 1630, y: 950, lit: false });
    S.structures.push({ kind: 'bench', x: 1370, y: 960, lit: false });
    S.animals = [
      { kind: 'deer', x: 1330, y: 780, hp: 20, dir: 0, wt: 0, flee: 0 },
      { kind: 'rabbit', x: 1700, y: 1030, hp: 8, dir: 0, wt: 0, flee: 0 },
      { kind: 'deer', x: 1620, y: 690, hp: 20, dir: 0, wt: 0, flee: 0 }
    ];
    S.woodCut = 12; S.gathered = 41; S.built = 3; S.crafted = 3; S.kills = 2;
  } else if (shot === 'night') {
    // Night: three wolves closing in on a lit campfire, glowing eyes.
    S.time = 0.72; S.day = 2;
    S.px = 1240; S.py = 860;
    S.inv = { wood: 8, stone: 5, berry: 3, fiber: 4, meat: 2, cooked: 1 };
    S.gear.axe = true; S.gear.torch = true;
    S.structures.push({ kind: 'fire', x: 1180, y: 760, lit: true });
    S.structures.push({ kind: 'shelter', x: 1300, y: 900, lit: false });
    S.wolves.push({ x: 1000, y: 700, hp: 30, maxHp: 30, speed: 100, atk: 8, atkCd: 0, flash: 0 });
    S.wolves.push({ x: 1400, y: 700, hp: 30, maxHp: 30, speed: 100, atk: 8, atkCd: 0, flash: 0 });
    S.wolves.push({ x: 1030, y: 960, hp: 30, maxHp: 30, speed: 100, atk: 8, atkCd: 0, flash: 0 });
    S.animals = [{ kind: 'deer', x: 1480, y: 960, hp: 20, dir: 0, wt: 0, flee: 0 }];
    S.hunger = 62; S.thirst = 55; S.warmth = 88;
    S.woodCut = 12; S.gathered = 33; S.built = 2; S.crafted = 1; S.kills = 1;
  } else if (shot === 'build') {
    // Build + craft: both panels open beside the camp.
    S.time = 0.3; S.day = 2;
    S.px = 1150; S.py = 800;
    S.inv = { wood: 14, stone: 9, berry: 6, fiber: 8, meat: 1, cooked: 2 };
    S.gear.axe = true; S.gear.spear = true;
    S.structures.push({ kind: 'fire', x: 1150, y: 720, lit: true });
    S.structures.push({ kind: 'bench', x: 1250, y: 830, lit: false });
    S.woodCut = 14; S.gathered = 52; S.built = 2; S.crafted = 2; S.kills = 1;
    getElement('panel-build').classList.remove('hidden');
    var cp = getElement('panel-craft');
    cp.classList.remove('hidden');
    cp.classList.add('shift-left');
    renderBuildAndCraftPanels();
  } else if (shot === 'base') {
    S.time = 0.45; S.day = 3;
    S.px = 1200; S.py = 850;
    S.inv = { wood: 12, stone: 7, berry: 8, fiber: 5, meat: 3, cooked: 2 };
    S.gear.axe = true; S.gear.spear = true; S.gear.torch = true;
    S.structures.push({ kind: 'fire', x: 1200, y: 780, lit: true });
    S.structures.push({ kind: 'shelter', x: 1330, y: 880, lit: false });
    S.structures.push({ kind: 'bench', x: 1080, y: 890, lit: false });
    S.animals = [
      { kind: 'deer', x: 1420, y: 760, hp: 20, dir: 0, wt: 0, flee: 0 },
      { kind: 'rabbit', x: 1000, y: 980, hp: 8, dir: 0, wt: 0, flee: 0 }
    ];
    S.woodCut = 18; S.gathered = 63; S.built = 3; S.crafted = 3; S.kills = 2;
  } else if (shot === 'win') {
    // Day 5 victory screen over the finished camp.
    S.time = 0.3; S.day = 5;
    S.px = 1200; S.py = 850;
    S.inv = { wood: 16, stone: 10, berry: 9, fiber: 7, meat: 4, cooked: 3 };
    S.gear.axe = true; S.gear.spear = true; S.gear.torch = true;
    S.structures.push({ kind: 'fire', x: 1200, y: 780, lit: true });
    S.structures.push({ kind: 'shelter', x: 1330, y: 880, lit: false });
    S.structures.push({ kind: 'bench', x: 1080, y: 890, lit: false });
    S.animals = [{ kind: 'deer', x: 1420, y: 760, hp: 20, dir: 0, wt: 0, flee: 0 }];
    S.hp = 92; S.hunger = 78; S.thirst = 84; S.warmth = 100;
    S.woodCut = 24; S.gathered = 87; S.built = 3; S.crafted = 4; S.kills = 5;
    updateHud();
    endGame(true);
  }
  S.camX = clampValue(S.px - W / 2, 0, WORLD_W - W);
  S.camY = clampValue(S.py - H / 2, 0, WORLD_H - H);
  updateHud();
}

// ---------- self test (runs the real code paths in-browser) ----------
function runSelfTest() {
  var out = [];
  function check(name, cond) { out.push((cond ? 'PASS' : 'FAIL') + ' ' + name); }
  try {
    S.started = true; getElement('overlay-title').classList.add('hidden');
    // Gather: teleport next to a tree and chop it down.
    var tree = resources.find(function (r) { return r.kind === 'pine' || r.kind === 'oak'; });
    S.px = tree.x + 60; S.py = tree.y; S.gatherCd = 0;
    var wood0 = S.inv.wood;
    gatherNearestResource(); S.gatherCd = 0; gatherNearestResource(); S.gatherCd = 0; gatherNearestResource();
    check('gather tree gives wood', S.inv.wood === wood0 + 3);
    // Craft axe (give resources first).
    S.inv.wood += 5; S.inv.stone += 5;
    check('craft axe', craftItem('axe') === true && S.gear.axe === true);
    check('craft axe twice refused', craftItem('axe') === false);
    // Build campfire via placing.
    S.inv.wood += 10; S.inv.stone += 10;
    startPlacing('fire');
    check('place campfire', placeStructure(S.px + 80, S.py) === true && S.structures.length === 1);
    // Cook needs meat + fire.
    S.inv.meat = 1;
    check('cook meat at fire', cookMeatAtCampfire() === true && S.inv.cooked === 1);
    check('eat cooked restores hunger', (function () { S.hunger = 50; eatCookedMeat(); return S.hunger === 95; })());
    check('eat berry restores hunger', (function () { S.inv.berry = 1; S.hunger = 50; eatBerry(); return S.hunger === 72; })());
    // Wolf combat.
    S.wolves.push({ x: S.px + 40, y: S.py, hp: 14, maxHp: 30, speed: 100, atk: 8, atkCd: 0, flash: 0 });
    S.attackCd = 0;
    check('attack kills wolf, drops meat', (function () { attackNearestThreat(); return S.wolves.length === 0 && S.inv.meat === 2; })());
    // Night warmth: near fire restores, away drains.
    S.time = 0.72; S.warmth = 50;
    update(1); check('warmth rises near fire at night', S.warmth > 50);
    S.px += 800; S.py += 800;
    var w0 = S.warmth; update(2);
    check('warmth drains away from fire at night', S.warmth < w0);
    // Day rollover + win path.
    S.day = 5; S.time = 0.99; S.hp = 100; S.hunger = 100; S.thirst = 100; S.warmth = 100;
    update(2);
    check('surviving day 5 wins', S.over === true && S.won === true);
    // Lose path.
    restartGame(); S.started = true; getElement('overlay-title').classList.add('hidden');
    S.hp = 1; S.hunger = 0; S.thirst = 0; update(2);
    check('starving to 0 hp loses', S.over === true && S.won === false);
    check('no console errors recorded', !window.__err);
    var fails = out.filter(function (l) { return l.indexOf('FAIL') === 0; }).length;
    out.push(fails === 0 ? 'SELFTEST ALL PASS' : 'SELFTEST ' + fails + ' FAILURES');
  } catch (err) {
    out.push('FAIL exception: ' + err.message);
    out.push('SELFTEST FAILED');
  }
  var pre = getElement('selftest');
  pre.textContent = out.join('\n');
  pre.classList.remove('hidden');
  document.title = out[out.length - 1];
}
window.addEventListener('error', function (e) { window.__err = (window.__err || '') + e.message + ';'; });

// ---------- wiring ----------
getElement('btn-start').onclick = function () { S.started = true; getElement('overlay-title').classList.add('hidden'); playSoundEffect('pickup'); updateHud(); };
getElement('btn-resume').onclick = togglePause;
getElement('btn-restart1').onclick = restartGame;
getElement('btn-restart2').onclick = restartGame;
getElement('btn-pause').onclick = togglePause;
getElement('btn-sound').onclick = toggleSound;
getElement('btn-help').onclick = function () { getElement('panel-help').classList.remove('hidden'); };
getElement('btn-help-close').onclick = function () { getElement('panel-help').classList.add('hidden'); };
getElement('btn-build').onclick = function () { togglePanel('panel-build'); };
getElement('btn-craft').onclick = function () { togglePanel('panel-craft'); };
getElement('btn-eat').onclick = eatBerry;
getElement('btn-drink').onclick = drinkFromLake;
getElement('btn-action').onclick = function () {
  if (nearestWolf(95)) attackNearestThreat();
  else if (nearestResource(95)) gatherNearestResource();
  else if (distanceBetween(S.px, S.py, LAKE.x, LAKE.y) < 320) gatherNearestResource();
  else if (nearCampfire() && S.inv.meat > 0) cookMeatAtCampfire();
  else if (nearShelterTent() && isNight()) restAtShelterUntilDawn();
};
document.querySelectorAll('[data-close]').forEach(function (b) {
  b.onclick = function () { getElement(b.getAttribute('data-close')).classList.add('hidden'); };
});

// ---------- boot + main loop ----------
function gameLoop(t) {
  var dt = Math.min(0.05, (t - lastT) / 1000 || 0.016);
  lastT = t;
  update(dt);
  renderWorld();
  requestAnimationFrame(gameLoop);
}
S = createFreshState();
generateWorld();
spawnWildlife();
seedFireflies();
fitCanvasToWindow();
updateHud(); renderBuildAndCraftPanels();
if (SELFTEST) { runSelfTest(); }
else if (SHOT) { applyScreenshotPreset(SHOT); }
requestAnimationFrame(gameLoop);
