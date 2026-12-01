// EMBERFALL — Survive the Wilds
// Original survival game written for the make.fun "best survival game" bounty.
// Single-file canvas game: day/night cycle, hunger/thirst/health, gathering,
// building, crafting, night wolves, win by surviving 5 days. No network use.
(function () {
  'use strict';
  var canvas = document.getElementById('game');
  var ctx = canvas.getContext('2d');
  var W = 1280, H = 720, WORLD_W = 2400, WORLD_H = 1600;

  // ---------- utils ----------
  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  var rng = mulberry32(20261201);
  function rand(a, b) { return a + rng() * (b - a); }
  function randi(a, b) { return Math.floor(rand(a, b + 1)); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function dist(ax, ay, bx, by) { var dx = ax - bx, dy = ay - by; return Math.sqrt(dx * dx + dy * dy); }
  function $(id) { return document.getElementById(id); }
  var params = new URLSearchParams(location.search);
  var SHOT = params.get('shot') || '';
  var SELFTEST = params.get('selftest') === '1';

  // ---------- sound (synthesized, offline, toggleable) ----------
  var soundOn = true, audioCtx = null;
  function beep(freq, dur, type, vol) {
    if (!soundOn) return;
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      var o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.type = type || 'sine'; o.frequency.value = freq;
      g.gain.setValueAtTime(vol || 0.08, audioCtx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + dur);
      o.connect(g); g.connect(audioCtx.destination);
      o.start(); o.stop(audioCtx.currentTime + dur);
    } catch (e) { /* audio unavailable: game still plays */ }
  }
  function sfx(name) {
    if (name === 'chop') beep(180, 0.09, 'square', 0.06);
    else if (name === 'pickup') { beep(660, 0.08, 'sine', 0.07); setTimeout(function () { beep(880, 0.1, 'sine', 0.07); }, 70); }
    else if (name === 'hit') beep(120, 0.12, 'sawtooth', 0.09);
    else if (name === 'hurt') beep(90, 0.25, 'sawtooth', 0.1);
    else if (name === 'build') { beep(440, 0.1, 'triangle', 0.08); setTimeout(function () { beep(554, 0.12, 'triangle', 0.08); }, 90); }
    else if (name === 'craft') { beep(523, 0.09, 'triangle', 0.08); setTimeout(function () { beep(784, 0.14, 'triangle', 0.08); }, 100); }
    else if (name === 'eat') beep(500, 0.08, 'sine', 0.06);
    else if (name === 'win') { [523, 659, 784, 1046].forEach(function (f, i) { setTimeout(function () { beep(f, 0.25, 'triangle', 0.09); }, i * 160); }); }
    else if (name === 'lose') { [400, 300, 200, 120].forEach(function (f, i) { setTimeout(function () { beep(f, 0.3, 'sawtooth', 0.07); }, i * 200); }); }
  }

  // ---------- world ----------
  var LAKE = { x: 1850, y: 1150, rx: 260, ry: 150 };
  function inLake(x, y) {
    var dx = (x - LAKE.x) / LAKE.rx, dy = (y - LAKE.y) / LAKE.ry;
    return dx * dx + dy * dy < 1;
  }
  var resources = []; // {kind:'tree'|'rock'|'bush'|'fiber', x,y, hp, maxHp, shake}
  function scatter(kind, n, minGap) {
    var placed = 0, guard = 0;
    while (placed < n && guard++ < 4000) {
      var x = rand(80, WORLD_W - 80), y = rand(80, WORLD_H - 80);
      if (inLake(x, y)) continue;
      var ok = true;
      for (var i = 0; i < resources.length; i++) {
        if (dist(x, y, resources[i].x, resources[i].y) < minGap) { ok = false; break; }
      }
      if (!ok) continue;
      var hp = kind === 'tree' ? 3 : kind === 'rock' ? 4 : 1;
      resources.push({ kind: kind, x: x, y: y, hp: hp, maxHp: hp, shake: 0 });
      placed++;
    }
  }
  function genWorld() {
    resources.length = 0;
    scatter('tree', 70, 90);
    scatter('rock', 26, 110);
    scatter('bush', 22, 100);
    scatter('fiber', 18, 100);
  }

  // ---------- state ----------
  var S;
  function freshState() {
    return {
      started: false, paused: false, over: false, won: false,
      day: 1, time: 0.06,            // time in [0,1): 0 dawn, .25 noon, .5 dusk, .75 midnight
      px: 1200, py: 800, vx: 0, vy: 0, face: 1, moving: false, walkPhase: 0,
      hp: 100, hunger: 100, thirst: 100, warmth: 100,
      inv: { wood: 0, stone: 0, berry: 2, fiber: 0, meat: 0, cooked: 0 },
      gear: { axe: false, spear: false, torch: false },
      kills: 0, gathered: 0, built: 0, crafted: 0,
      structures: [],   // {kind:'fire'|'shelter'|'bench', x, y, lit}
      wolves: [], animals: [],
      particles: [], floaters: [],
      camX: 0, camY: 0, msg: '', msgT: 0,
      attackCd: 0, gatherCd: 0, hurtFlash: 0,
      buildMode: null, placing: null, // kind being placed
      fireflies: []
    };
  }
  S = freshState();
  genWorld();
  function spawnAnimals() {
    S.animals = [];
    for (var i = 0; i < 4; i++) S.animals.push({ kind: 'deer', x: rand(300, 2100), y: rand(300, 1300), hp: 20, dir: rand(0, 6.28), wt: 0 });
    for (var j = 0; j < 3; j++) S.animals.push({ kind: 'rabbit', x: rand(300, 2100), y: rand(300, 1300), hp: 8, dir: rand(0, 6.28), wt: 0 });
  }
  spawnAnimals();
  for (var f = 0; f < 40; f++) S.fireflies.push({ x: rand(0, WORLD_W), y: rand(0, WORLD_H), ph: rand(0, 6.28) });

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
  function nearFire() {
    for (var i = 0; i < S.structures.length; i++) {
      var s = S.structures[i];
      if (s.kind === 'fire' && dist(S.px, S.py, s.x, s.y) < 190) return s;
    }
    return null;
  }
  function nearBench() {
    for (var i = 0; i < S.structures.length; i++) {
      var s = S.structures[i];
      if (s.kind === 'bench' && dist(S.px, S.py, s.x, s.y) < 120) return s;
    }
    return null;
  }
  function nearShelter() {
    for (var i = 0; i < S.structures.length; i++) {
      var s = S.structures[i];
      if (s.kind === 'shelter' && dist(S.px, S.py, s.x, s.y) < 130) return s;
    }
    return null;
  }
  function toast(msg) {
    S.msg = msg; S.msgT = 3;
    var t = $('toast'); t.textContent = msg; t.style.opacity = 1;
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.style.opacity = 0; }, 2600);
  }
  function floater(x, y, text, color) {
    S.floaters.push({ x: x, y: y, text: text, color: color || '#ffe9a8', t: 1.2 });
  }
  function burst(x, y, color, n) {
    for (var i = 0; i < (n || 10); i++) {
      S.particles.push({ x: x, y: y, vx: rand(-70, 70), vy: rand(-110, -20), t: rand(0.4, 0.9), color: color });
    }
  }

  // ---------- recipes ----------
  var BUILD = {
    fire:    { name: '🔥 Campfire', cost: { wood: 5, stone: 3 }, desc: 'Light + warmth. Wolves keep their distance.' },
    shelter: { name: '🛖 Shelter', cost: { wood: 10, fiber: 4 }, desc: 'Rest here to heal and skip to morning.' },
    bench:   { name: '⚒️ Workbench', cost: { wood: 4, stone: 2 }, desc: 'Needed to craft a spear.' }
  };
  var CRAFT = {
    axe:     { name: '🪓 Stone Axe', cost: { wood: 3, stone: 2 }, desc: 'Gather 2x faster, +attack.' },
    torch:   { name: '🔦 Torch', cost: { wood: 2, fiber: 1 }, desc: 'See farther at night.' },
    bandage: { name: '🩹 Bandage', cost: { fiber: 2, berry: 1 }, desc: 'Heals 30 HP instantly.' },
    spear:   { name: '🔱 Spear', cost: { wood: 3, stone: 2 }, needBench: true, desc: 'Long reach, big damage. Needs workbench.' }
  };
  function hasCost(cost) {
    for (var k in cost) if ((S.inv[k] || 0) < cost[k]) return false;
    return true;
  }
  function payCost(cost) { for (var k in cost) S.inv[k] -= cost[k]; }
  function costText(cost) {
    var parts = [];
    var names = { wood: '🪵wood', stone: '🪨stone', berry: '🫐berry', fiber: '🌾fiber', meat: '🍖meat' };
    for (var k in cost) parts.push(cost[k] + ' ' + (names[k] || k));
    return parts.join(' + ');
  }

  // ---------- actions ----------
  function nearestResource(maxD) {
    var best = null, bd = maxD;
    for (var i = 0; i < resources.length; i++) {
      var r = resources[i], d = dist(S.px, S.py, r.x, r.y);
      if (d < bd) { bd = d; best = r; }
    }
    return best;
  }
  function nearestWolf(maxD) {
    var best = null, bd = maxD;
    for (var i = 0; i < S.wolves.length; i++) {
      var w = S.wolves[i], d = dist(S.px, S.py, w.x, w.y);
      if (d < bd) { bd = d; best = w; }
    }
    return best;
  }
  function gather() {
    if (!S.started || S.over || S.paused || S.gatherCd > 0) return false;
    var r = nearestResource(95);
    if (r) {
      S.gatherCd = S.gear.axe ? 0.28 : 0.5;
      r.hp--; r.shake = 0.25;
      sfx('chop'); burst(r.x, r.y - 20, r.kind === 'tree' ? '#8a5a2b' : r.kind === 'rock' ? '#9aa0a6' : '#7ec850', 8);
      if (r.hp <= 0) {
        var gain = { tree: ['wood', 3], rock: ['stone', 3], bush: ['berry', 3], fiber: ['fiber', 3] }[r.kind];
        S.inv[gain[0]] += gain[1];
        S.gathered += gain[1];
        floater(r.x, r.y - 40, '+' + gain[1] + ' ' + gain[0], '#ffe9a8');
        toast('Gathered ' + gain[1] + ' ' + gain[0] + (r.kind === 'tree' ? ' 🪵' : r.kind === 'rock' ? ' 🪨' : r.kind === 'bush' ? ' 🫐' : ' 🌾'));
        sfx('pickup');
        resources.splice(resources.indexOf(r), 1);
        setTimeout(function () { respawnResource(r.kind); }, 20000);
      }
      updateHUD();
      return true;
    }
    if (inLake(S.px, S.py + 10) || dist(S.px, S.py, LAKE.x, LAKE.y) < 300) {
      if (S.thirst < 100) {
        S.thirst = 100; S.gatherCd = 0.6; sfx('eat');
        floater(S.px, S.py - 40, 'Refreshed! 💧', '#7cc7ff');
        toast('You drink from the lake. Thirst restored.');
        updateHUD();
        return true;
      }
      toast('You are not thirsty.');
      return false;
    }
    return false;
  }
  function respawnResource(kind) {
    var x = rand(80, WORLD_W - 80), y = rand(80, WORLD_H - 80), guard = 0;
    while (inLake(x, y) && guard++ < 50) { x = rand(80, WORLD_W - 80); y = rand(80, WORLD_H - 80); }
    var hp = kind === 'tree' ? 3 : kind === 'rock' ? 4 : 1;
    resources.push({ kind: kind, x: x, y: y, hp: hp, maxHp: hp, shake: 0 });
  }
  function attack() {
    if (!S.started || S.over || S.paused || S.attackCd > 0) return false;
    S.attackCd = 0.45;
    var range = S.gear.spear ? 105 : 75;
    var dmg = S.gear.spear ? 22 : S.gear.axe ? 14 : 8;
    var w = nearestWolf(range);
    if (w) {
      w.hp -= dmg; w.flash = 0.2; sfx('hit');
      burst(w.x, w.y - 10, '#ff6b6b', 8);
      floater(w.x, w.y - 30, '-' + dmg, '#ff8a80');
      if (w.hp <= 0) {
        S.wolves.splice(S.wolves.indexOf(w), 1);
        S.kills++; S.inv.meat += 2;
        floater(w.x, w.y - 30, 'Wolf down! +2 meat 🍖', '#ffe9a8');
        toast('Wolf defeated! +2 raw meat.');
      }
      updateHUD();
      return true;
    }
    for (var i = 0; i < S.animals.length; i++) {
      var a = S.animals[i];
      if (dist(S.px, S.py, a.x, a.y) < range) {
        a.hp -= dmg; a.flee = 1.5; sfx('hit');
        if (a.hp <= 0) {
          S.animals.splice(i, 1);
          S.kills++; S.inv.meat += a.kind === 'deer' ? 3 : 1;
          floater(a.x, a.y - 30, 'Hunted ' + a.kind + '! +' + (a.kind === 'deer' ? 3 : 1) + ' meat', '#ffe9a8');
          toast('Hunted a ' + a.kind + '. Meat acquired.');
        }
        updateHUD();
        return true;
      }
    }
    return false;
  }
  function eatBerry() {
    if (S.inv.berry > 0 && S.hunger < 100) {
      S.inv.berry--; S.hunger = clamp(S.hunger + 22, 0, 100); S.thirst = clamp(S.thirst + 6, 0, 100);
      sfx('eat'); floater(S.px, S.py - 40, '+22 food 🫐', '#ffd166'); updateHUD(); return true;
    }
    if (S.inv.berry <= 0) toast('No berries. Pick some from bushes!');
    else toast('You are full.');
    return false;
  }
  function eatCooked() {
    if (S.inv.cooked > 0 && S.hunger < 100) {
      S.inv.cooked--; S.hunger = clamp(S.hunger + 45, 0, 100);
      sfx('eat'); floater(S.px, S.py - 40, '+45 food 🍖', '#ffd166'); updateHUD(); return true;
    }
    return false;
  }
  function drink() {
    if (dist(S.px, S.py, LAKE.x, LAKE.y) < 320) { gather(); return true; }
    toast('Go to the lake (south-east) to drink.');
    return false;
  }
  function cookMeat() {
    var f = nearFire();
    if (!f) { toast('Stand by a campfire to cook.'); return false; }
    if (S.inv.meat <= 0) { toast('No raw meat. Hunt wolves or deer first.'); return false; }
    S.inv.meat--; S.inv.cooked++;
    sfx('craft'); floater(f.x, f.y - 40, 'Cooked meat! 🍖', '#ffb347');
    toast('Cooked 1 meat at the campfire.'); updateHUD(); return true;
  }
  function craftItem(key) {
    var r = CRAFT[key];
    if (!r) return false;
    if (key === 'axe' && S.gear.axe) { toast('You already have an axe.'); return false; }
    if (key === 'spear' && S.gear.spear) { toast('You already have a spear.'); return false; }
    if (r.needBench && !nearBench()) { toast('You need a workbench nearby to craft a spear.'); return false; }
    if (!hasCost(r.cost)) { toast('Not enough resources: ' + costText(r.cost)); return false; }
    payCost(r.cost);
    if (key === 'bandage') { S.hp = clamp(S.hp + 30, 0, 100); floater(S.px, S.py - 40, '+30 HP 🩹', '#ff8a80'); }
    else if (key === 'axe') S.gear.axe = true;
    else if (key === 'spear') S.gear.spear = true;
    else if (key === 'torch') S.gear.torch = true;
    S.crafted++; sfx('craft');
    toast('Crafted ' + r.name + '!');
    updateHUD(); renderPanels(); return true;
  }
  function startPlacing(kind) {
    var b = BUILD[kind];
    if (!hasCost(b.cost)) { toast('Not enough resources: ' + costText(b.cost)); return false; }
    S.placing = kind; S.buildMode = kind;
    toast('Placing ' + b.name + ' — click the ground to build it.');
    return true;
  }
  function placeStructure(x, y) {
    var kind = S.placing;
    if (!kind) return false;
    if (inLake(x, y)) { toast('Too wet to build here.'); return false; }
    var b = BUILD[kind];
    payCost(b.cost);
    S.structures.push({ kind: kind, x: clamp(x, 60, WORLD_W - 60), y: clamp(y, 60, WORLD_H - 60), lit: kind === 'fire' });
    S.built++; S.placing = null; S.buildMode = null;
    sfx('build'); burst(x, y - 10, '#ffb347', 14);
    toast('Built ' + b.name + '!');
    updateHUD(); renderPanels(); return true;
  }
  function restAtShelter() {
    var sh = nearShelter();
    if (!sh) { toast('Stand by your shelter to rest.'); return false; }
    if (!isNight()) { toast('Resting is for the night. Come back after dusk.'); return false; }
    S.hp = clamp(S.hp + 40, 0, 100);
    S.hunger = clamp(S.hunger - 15, 0, 100);
    S.time = 0.97; S.wolves.length = 0;
    sfx('win');
    toast('You rest safely until dawn. +40 HP.');
    updateHUD(); return true;
  }
  function spawnWolf() {
    var ang = rand(0, Math.PI * 2), d = rand(420, 560);
    var x = clamp(S.px + Math.cos(ang) * d, 60, WORLD_W - 60);
    var y = clamp(S.py + Math.sin(ang) * d, 60, WORLD_H - 60);
    S.wolves.push({ x: x, y: y, hp: 30 + (S.day - 1) * 8, maxHp: 30 + (S.day - 1) * 8, speed: 95 + S.day * 6, atk: 8, atkCd: 0, flash: 0 });
  }
  function endGame(won) {
    S.over = true; S.won = won;
    $('end-title').textContent = won ? '🏆 You survived!' : '💀 The wilds took you';
    $('end-text').textContent = won
      ? 'Five days and five nights — through hunger, cold and wolves. Emberfall is yours.'
      : 'Day ' + S.day + ' was your last. The forest keeps what it catches.';
    $('end-stats').innerHTML = 'Days lived: <b>' + S.day + '</b> &nbsp;·&nbsp; Gathered: <b>' + S.gathered + '</b> &nbsp;·&nbsp; Built: <b>' + S.built + '</b> &nbsp;·&nbsp; Crafted: <b>' + S.crafted + '</b> &nbsp;·&nbsp; Kills: <b>' + S.kills + '</b>';
    $('overlay-end').classList.remove('hidden');
    sfx(won ? 'win' : 'lose');
  }
  function restart() {
    var keepShot = SHOT;
    S = freshState(); genWorld(); spawnAnimals();
    $('overlay-end').classList.add('hidden');
    $('overlay-pause').classList.add('hidden');
    $('overlay-title').classList.remove('hidden');
    updateHUD(); renderPanels();
    if (keepShot) applyShot(keepShot);
  }

  // ---------- input ----------
  var keys = {};
  var mouse = { x: 0, y: 0, wx: 0, wy: 0 };
  window.addEventListener('keydown', function (e) {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].indexOf(e.key) >= 0) e.preventDefault();
    keys[e.key.toLowerCase()] = true;
    if (e.key === ' ' ) attack();
    if (e.key.toLowerCase() === 'e') gather();
    if (e.key.toLowerCase() === 'b') togglePanel('panel-build');
    if (e.key.toLowerCase() === 'c') togglePanel('panel-craft');
    if (e.key.toLowerCase() === 'p' || e.key === 'Escape') togglePause();
    if (e.key.toLowerCase() === 'm') toggleSound();
    if (e.key.toLowerCase() === 'h') $('panel-help').classList.toggle('hidden');
    if (e.key === '1') eatBerry();
    if (e.key === '2') drink();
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
    if (w && (!r || dist(S.px, S.py, w.x, w.y) < dist(S.px, S.py, r.x, r.y))) { attack(); return; }
    if (r) {
      var steps = 0;
      while (r.hp > 0 && steps++ < 6) { S.px = r.x + (S.px > r.x ? 70 : -70); gather(); S.gatherCd = 0; }
      return;
    }
    for (var i = 0; i < S.animals.length; i++) {
      if (dist(mouse.wx, mouse.wy, S.animals[i].x, S.animals[i].y) < 45) { attack(); return; }
    }
  });
  function togglePanel(id) {
    var el = $(id);
    var other = id === 'panel-build' ? $('panel-craft') : $('panel-build');
    other.classList.add('hidden');
    el.classList.toggle('hidden');
    if (!el.classList.contains('hidden')) renderPanels();
  }
  function togglePause() {
    if (!S.started || S.over) return;
    S.paused = !S.paused;
    $('overlay-pause').classList.toggle('hidden', !S.paused);
    $('btn-pause').textContent = S.paused ? '▶ Resume' : '⏸ Pause';
  }
  function toggleSound() {
    soundOn = !soundOn;
    $('btn-sound').textContent = soundOn ? '🔊 Sound' : '🔇 Muted';
  }

  // ---------- HUD & panels ----------
  var INV_DEF = [
    ['wood', '🪵', 'Wood'], ['stone', '🪨', 'Stone'], ['berry', '🫐', 'Berry'],
    ['fiber', '🌾', 'Fiber'], ['meat', '🍖', 'Meat'], ['cooked', '🍗', 'Cooked']
  ];
  function updateHUD() {
    $('bar-hp').style.width = S.hp + '%'; $('txt-hp').textContent = Math.round(S.hp);
    $('bar-hunger').style.width = S.hunger + '%'; $('txt-hunger').textContent = Math.round(S.hunger);
    $('bar-thirst').style.width = S.thirst + '%'; $('txt-thirst').textContent = Math.round(S.thirst);
    $('bar-warmth').style.width = S.warmth + '%'; $('txt-warmth').textContent = Math.round(S.warmth);
    $('row-warmth').style.opacity = isNight() ? 1 : 0.45;
    $('day-label').textContent = 'Day ' + S.day + ' / 5';
    $('time-label').textContent = timeName() + (isNight() ? ' — wolves hunt' : '');
    $('time-sun').textContent = isNight() ? '🌙' : '☀';
    $('time-sun').style.left = (S.time * 100) + '%';
    var hb = $('hotbar'); hb.innerHTML = '';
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
    var btn = $('btn-action');
    var r = nearestResource(95);
    var w = nearestWolf(95);
    if (w) { btn.textContent = '⚔️ Attack! [Space]'; btn.disabled = false; }
    else if (r) { btn.textContent = (r.kind === 'tree' ? '🪓 Chop tree [E]' : r.kind === 'rock' ? '⛏️ Mine rock [E]' : r.kind === 'bush' ? '🫐 Pick berries [E]' : '🌾 Gather fiber [E]'); btn.disabled = false; }
    else if (dist(S.px, S.py, LAKE.x, LAKE.y) < 320) { btn.textContent = '💧 Drink [E]'; btn.disabled = false; }
    else if (nearFire() && S.inv.meat > 0) { btn.textContent = '🍖 Cook meat'; btn.disabled = false; }
    else if (nearShelter() && isNight()) { btn.textContent = '🛖 Rest until dawn'; btn.disabled = false; }
    else { btn.textContent = 'Explore — find trees & rocks'; btn.disabled = true; }
  }
  function renderPanels() {
    var bl = $('build-list'); bl.innerHTML = '';
    Object.keys(BUILD).forEach(function (k) {
      var b = BUILD[k];
      var div = document.createElement('div');
      div.className = 'recipe';
      div.innerHTML = '<div><b>' + b.name + '</b><br><span class="cost">' + costText(b.cost) + ' — ' + b.desc + '</span></div>';
      var btn = document.createElement('button');
      btn.textContent = S.placing === k ? 'Placing…' : 'Build';
      btn.disabled = !hasCost(b.cost);
      btn.onclick = function () { startPlacing(k); $('panel-build').classList.add('hidden'); };
      div.appendChild(btn);
      bl.appendChild(div);
    });
    var cl = $('craft-list'); cl.innerHTML = '';
    Object.keys(CRAFT).forEach(function (k) {
      var c = CRAFT[k];
      var div = document.createElement('div');
      div.className = 'recipe';
      div.innerHTML = '<div><b>' + c.name + '</b><br><span class="cost">' + costText(c.cost) + ' — ' + c.desc + '</span></div>';
      var btn = document.createElement('button');
      btn.textContent = 'Craft';
      btn.disabled = !hasCost(c.cost) || (k === 'axe' && S.gear.axe) || (k === 'spear' && S.gear.spear) || (c.needBench && !nearBench());
      btn.onclick = function () { craftItem(k); };
      div.appendChild(btn);
      cl.appendChild(div);
    });
    var cookRow = document.createElement('div');
    cookRow.className = 'recipe';
    cookRow.innerHTML = '<div><b>🍗 Cook meat</b><br><span class="cost">1 🍖 raw meat, at a campfire</span></div>';
    var cookBtn = document.createElement('button');
    cookBtn.textContent = 'Cook';
    cookBtn.disabled = !(nearFire() && S.inv.meat > 0);
    cookBtn.onclick = function () { cookMeat(); };
    cookRow.appendChild(cookBtn);
    cl.appendChild(cookRow);
  }

  // ---------- update ----------
  var lastT = 0;
  function update(dt) {
    if (!S.started || S.paused || S.over) return;
    S.time += dt / DAY_LEN;
    if (S.time >= 1) {
      S.time -= 1; S.day++;
      if (S.day > 5) { endGame(true); return; }
      toast('🌅 Day ' + S.day + ' — you survived the night!');
      sfx('pickup');
    }
    // needs
    S.hunger = clamp(S.hunger - dt * 0.55, 0, 100);
    S.thirst = clamp(S.thirst - dt * 0.7, 0, 100);
    if (S.hunger <= 0) S.hp -= dt * 1.6;
    if (S.thirst <= 0) S.hp -= dt * 2.0;
    if (S.hunger > 60 && S.thirst > 60 && S.hp > 0) S.hp = clamp(S.hp + dt * 0.8, 0, 100);
    // warmth at night
    if (isNight()) {
      if (nearFire()) S.warmth = clamp(S.warmth + dt * 8, 0, 100);
      else S.warmth = clamp(S.warmth - dt * 2.2, 0, 100);
      if (S.warmth <= 0) S.hp -= dt * 1.2;
    } else {
      S.warmth = clamp(S.warmth + dt * 4, 0, 100);
    }
    if (S.hp <= 0) { S.hp = 0; endGame(false); return; }
    // movement
    var sp = 230, mx = 0, my = 0;
    if (keys['w'] || keys['arrowup']) my -= 1;
    if (keys['s'] || keys['arrowdown']) my += 1;
    if (keys['a'] || keys['arrowleft']) mx -= 1;
    if (keys['d'] || keys['arrowright']) mx += 1;
    if (mx || my) {
      var len = Math.sqrt(mx * mx + my * my);
      S.px = clamp(S.px + (mx / len) * sp * dt, 40, WORLD_W - 40);
      S.py = clamp(S.py + (my / len) * sp * dt, 40, WORLD_H - 40);
      S.face = mx < 0 ? -1 : mx > 0 ? 1 : S.face;
      S.moving = true; S.walkPhase += dt * 10;
    } else S.moving = false;
    if (inLake(S.px, S.py)) { // wade out: push back toward shore
      var dx = S.px - LAKE.x, dy = S.py - LAKE.y;
      var d = Math.sqrt(dx * dx + dy * dy) || 1;
      S.px = LAKE.x + (dx / d) * LAKE.rx * 1.02;
      S.py = LAKE.y + (dy / d) * LAKE.ry * 1.02;
    }
    S.camX = clamp(S.px - W / 2, 0, WORLD_W - W);
    S.camY = clamp(S.py - H / 2, 0, WORLD_H - H);
    S.attackCd = Math.max(0, S.attackCd - dt);
    S.gatherCd = Math.max(0, S.gatherCd - dt);
    S.hurtFlash = Math.max(0, S.hurtFlash - dt);
    // wolves
    var want = isNight() ? Math.min(2 + S.day, 6) : 0;
    if (S.wolves.length < want && rng() < dt * 0.25) spawnWolf();
    for (var i = S.wolves.length - 1; i >= 0; i--) {
      var w = S.wolves[i];
      w.flash = Math.max(0, (w.flash || 0) - dt);
      w.atkCd = Math.max(0, (w.atkCd || 0) - dt);
      if (!isNight() && rng() < dt * 0.2) { S.wolves.splice(i, 1); continue; }
      var d = dist(S.px, S.py, w.x, w.y);
      var f = nearFire();
      var scared = f && dist(w.x, w.y, f.x, f.y) < 170;
      if (d > 34 && !scared) {
        w.x += ((S.px - w.x) / d) * w.speed * dt;
        w.y += ((S.py - w.y) / d) * w.speed * dt;
      } else if (scared) {
        w.x += ((w.x - f.x) / (dist(w.x, w.y, f.x, f.y) || 1)) * 120 * dt;
        w.y += ((w.y - f.y) / (dist(w.x, w.y, f.x, f.y) || 1)) * 120 * dt;
      }
      if (d < 40 && w.atkCd <= 0) {
        w.atkCd = 1.1;
        S.hp = clamp(S.hp - w.atk, 0, 100);
        S.hurtFlash = 0.35; sfx('hurt');
        floater(S.px, S.py - 40, '-' + w.atk + ' HP 🐺', '#ff8a80');
        toast('A wolf bites you! Fight back or run to the fire!');
        if (S.hp <= 0) { S.hp = 0; endGame(false); return; }
      }
    }
    // animals wander / flee
    S.animals.forEach(function (a) {
      a.wt -= dt;
      var pd = dist(S.px, S.py, a.x, a.y);
      if (pd < 130 || a.flee > 0) {
        a.flee = Math.max(0, (a.flee || 0) - dt);
        a.dir = Math.atan2(a.y - S.py, a.x - S.px);
        a.x = clamp(a.x + Math.cos(a.dir) * (a.kind === 'deer' ? 150 : 190) * dt, 40, WORLD_W - 40);
        a.y = clamp(a.y + Math.sin(a.dir) * (a.kind === 'deer' ? 150 : 190) * dt, 40, WORLD_H - 40);
      } else if (a.wt <= 0) {
        a.dir = rand(0, Math.PI * 2); a.wt = rand(2, 6);
        a.x = clamp(a.x + Math.cos(a.dir) * 30 * dt, 40, WORLD_W - 40);
        a.y = clamp(a.y + Math.sin(a.dir) * 30 * dt, 40, WORLD_H - 40);
      }
    });
    // particles & floaters
    S.particles.forEach(function (p) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 160 * dt; p.t -= dt; });
    S.particles = S.particles.filter(function (p) { return p.t > 0; });
    S.floaters.forEach(function (fl) { fl.y -= 30 * dt; fl.t -= dt; });
    S.floaters = S.floaters.filter(function (fl) { return fl.t > 0; });
    resources.forEach(function (r) { r.shake = Math.max(0, r.shake - dt); });
    if (S.msgT > 0) S.msgT -= dt;
    updateHUD();
  }

  // ---------- render ----------
  function skyColors() {
    var t = S.time;
    if (t < 0.12) return ['#f7c873', '#e8a56b'];       // dawn
    if (t < 0.38) return ['#8ec9ee', '#cfeefb'];       // morning
    if (t < 0.52) return ['#7fb8e8', '#ffe9a8'];       // afternoon
    if (t < 0.62) return ['#f08c4a', '#7a5a8c'];       // dusk
    if (t < 0.85) return ['#101a3a', '#050914'];       // night
    return ['#2a2a55', '#0d0d24'];                     // deep night
  }
  function render() {
    var sky = skyColors();
    var g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, sky[0]); g.addColorStop(1, sky[1]);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    var camX = S.camX, camY = S.camY;
    // stars at night
    if (isNight()) {
      ctx.fillStyle = '#fff';
      for (var si = 0; si < 90; si++) {
        var sx = (si * 137.5) % W, sy = (si * 89.3) % (H * 0.55);
        ctx.globalAlpha = 0.35 + 0.4 * Math.abs(Math.sin(si * 1.7 + performance.now() / 900));
        ctx.fillRect(sx, sy, 2, 2);
      }
      ctx.globalAlpha = 1;
      // moon
      var mx = W - 140, my = 90;
      ctx.fillStyle = '#f4f1de'; ctx.beginPath(); ctx.arc(mx, my, 30, 0, 6.29); ctx.fill();
      ctx.fillStyle = '#d8d2b0';
      ctx.beginPath(); ctx.arc(mx - 8, my - 5, 6, 0, 6.29); ctx.fill();
      ctx.beginPath(); ctx.arc(mx + 9, my + 8, 4, 0, 6.29); ctx.fill();
    } else {
      // sun
      var sunX = 120 + S.time * 900, sunY = 150 - Math.sin(S.time * Math.PI) * 60;
      ctx.fillStyle = '#fff3b0';
      ctx.beginPath(); ctx.arc(sunX, sunY, 34, 0, 6.29); ctx.fill();
      ctx.fillStyle = 'rgba(255,243,176,.35)';
      ctx.beginPath(); ctx.arc(sunX, sunY, 52, 0, 6.29); ctx.fill();
    }
    // ground
    var gg = ctx.createLinearGradient(0, 0, 0, H);
    if (isNight()) { gg.addColorStop(0, '#1d3320'); gg.addColorStop(1, '#0f1f13'); }
    else { gg.addColorStop(0, '#7fae5a'); gg.addColorStop(1, '#4e7d3a'); }
    ctx.fillStyle = gg; ctx.fillRect(0, 0, W, H);
    // grass tufts (deterministic)
    ctx.strokeStyle = isNight() ? 'rgba(0,0,0,.25)' : 'rgba(40,90,30,.5)';
    ctx.lineWidth = 2;
    for (var gi = 0; gi < 130; gi++) {
      var gx = ((gi * 173.3) % WORLD_W) - camX, gy = ((gi * 271.7) % WORLD_H) - camY;
      if (gx < -10 || gx > W + 10 || gy < -10 || gy > H + 10) continue;
      ctx.beginPath(); ctx.moveTo(gx, gy); ctx.lineTo(gx - 3, gy - 9); ctx.moveTo(gx + 3, gy); ctx.lineTo(gx + 5, gy - 8); ctx.stroke();
    }
    // lake
    var lx = LAKE.x - camX, ly = LAKE.y - camY;
    ctx.fillStyle = isNight() ? '#16324a' : '#4aa3df';
    ctx.beginPath(); ctx.ellipse(lx, ly, LAKE.rx, LAKE.ry, 0, 0, 6.29); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.45)'; ctx.lineWidth = 2;
    for (var wi = 0; wi < 4; wi++) {
      var wy = ly - 60 + wi * 32 + Math.sin(performance.now() / 700 + wi) * 3;
      ctx.beginPath(); ctx.ellipse(lx, wy, 60 - wi * 8, 5, 0, 0, 6.29); ctx.stroke();
    }
    ctx.fillStyle = isNight() ? '#9fd8ff' : '#eaf7ff';
    ctx.font = 'bold 15px Trebuchet MS';
    ctx.fillText('💧 Crystal Lake — drink here', lx - 105, ly + 6);
    // world objects sorted by y
    var drawables = [];
    resources.forEach(function (r) { drawables.push({ y: r.y, f: function () { drawResource(r, camX, camY); } }); });
    S.structures.forEach(function (s) { drawables.push({ y: s.y, f: function () { drawStructure(s, camX, camY); } }); });
    S.animals.forEach(function (a) { drawables.push({ y: a.y, f: function () { drawAnimal(a, camX, camY); } }); });
    S.wolves.forEach(function (w) { drawables.push({ y: w.y, f: function () { drawWolf(w, camX, camY); } }); });
    drawables.push({ y: S.py + 1, f: function () { drawPlayer(camX, camY); } });
    drawables.sort(function (a, b) { return a.y - b.y; });
    drawables.forEach(function (d) { d.f(); });
    // placement ghost
    if (S.placing) {
      ctx.globalAlpha = 0.65;
      drawStructure({ kind: S.placing, x: mouse.wx, y: mouse.wy, lit: true }, camX, camY);
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#fff'; ctx.font = 'bold 14px Trebuchet MS';
      ctx.fillText('Click to place — right-click / Esc to cancel', mouse.x + 14, mouse.y - 12);
    }
    // particles
    S.particles.forEach(function (p) {
      ctx.globalAlpha = clamp(p.t * 2, 0, 1);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - camX - 2, p.y - camY - 2, 4, 4);
    });
    ctx.globalAlpha = 1;
    // floaters
    ctx.font = 'bold 15px Trebuchet MS'; ctx.textAlign = 'center';
    S.floaters.forEach(function (fl) {
      ctx.globalAlpha = clamp(fl.t, 0, 1);
      ctx.fillStyle = fl.color;
      ctx.fillText(fl.text, fl.x - camX, fl.y - camY);
    });
    ctx.textAlign = 'left'; ctx.globalAlpha = 1;
    // campfire glow
    S.structures.forEach(function (s) {
      if (s.kind !== 'fire') return;
      var fx = s.x - camX, fy = s.y - camY;
      var rg = ctx.createRadialGradient(fx, fy - 14, 8, fx, fy - 14, 190);
      rg.addColorStop(0, 'rgba(255,170,60,.5)'); rg.addColorStop(1, 'rgba(255,170,60,0)');
      ctx.fillStyle = rg; ctx.beginPath(); ctx.arc(fx, fy - 14, 190, 0, 6.29); ctx.fill();
    });
    // fireflies at night
    if (isNight()) {
      S.fireflies.forEach(function (fl) {
        var fx = fl.x - camX, fy = fl.y - camY;
        if (fx < 0 || fx > W || fy < 0 || fy > H) return;
        ctx.globalAlpha = 0.4 + 0.4 * Math.sin(performance.now() / 400 + fl.ph);
        ctx.fillStyle = '#d8ff7a';
        ctx.beginPath(); ctx.arc(fx, fy, 2.5, 0, 6.29); ctx.fill();
      });
      ctx.globalAlpha = 1;
    }
    // night darkness (keep a light radius around player & fires)
    if (isNight()) {
      ctx.fillStyle = 'rgba(4,8,26,.42)'; ctx.fillRect(0, 0, W, H);
      var px = S.px - camX, py = S.py - camY;
      var lightR = S.gear.torch ? 260 : 170;
      var lg = ctx.createRadialGradient(px, py, 30, px, py, lightR);
      lg.addColorStop(0, 'rgba(255,220,150,.28)'); lg.addColorStop(1, 'rgba(255,220,150,0)');
      ctx.fillStyle = lg; ctx.beginPath(); ctx.arc(px, py, lightR, 0, 6.29); ctx.fill();
    }
    // hurt flash + vignette
    if (S.hurtFlash > 0) { ctx.fillStyle = 'rgba(255,0,0,' + (S.hurtFlash * 0.5) + ')'; ctx.fillRect(0, 0, W, H); }
    var vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, H * 0.85);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.34)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
    // world position readout (bottom-right corner, clear of buttons)
    ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.font = '12px Trebuchet MS'; ctx.textAlign = 'right';
    ctx.fillText('📍 ' + Math.round(S.px) + ', ' + Math.round(S.py), W - 14, H - 12);
    ctx.textAlign = 'left';
  }
  function drawResource(r, camX, camY) {
    var x = r.x - camX + (r.shake > 0 ? rand(-3, 3) : 0), y = r.y - camY;
    if (x < -80 || x > W + 80 || y < -80 || y > H + 80) return;
    if (r.kind === 'tree') {
      ctx.fillStyle = '#6b4423'; ctx.fillRect(x - 5, y - 6, 10, 26);
      ctx.fillStyle = '#2d6b34';
      ctx.beginPath(); ctx.moveTo(x, y - 78); ctx.lineTo(x - 26, y - 18); ctx.lineTo(x + 26, y - 18); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#3a8a44';
      ctx.beginPath(); ctx.moveTo(x, y - 96); ctx.lineTo(x - 19, y - 48); ctx.lineTo(x + 19, y - 48); ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,.25)';
      ctx.beginPath(); ctx.ellipse(x + 8, y + 22, 22, 6, 0, 0, 6.29); ctx.fill();
    } else if (r.kind === 'rock') {
      ctx.fillStyle = 'rgba(0,0,0,.25)';
      ctx.beginPath(); ctx.ellipse(x + 4, y + 12, 26, 7, 0, 0, 6.29); ctx.fill();
      ctx.fillStyle = '#8d949c';
      ctx.beginPath(); ctx.moveTo(x - 24, y + 10); ctx.lineTo(x - 14, y - 18); ctx.lineTo(x + 10, y - 24); ctx.lineTo(x + 26, y + 10); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#b9bec4';
      ctx.beginPath(); ctx.moveTo(x - 14, y - 18); ctx.lineTo(x + 10, y - 24); ctx.lineTo(x + 4, y - 6); ctx.lineTo(x - 8, y - 4); ctx.closePath(); ctx.fill();
    } else if (r.kind === 'bush') {
      ctx.fillStyle = '#2f7d32';
      ctx.beginPath(); ctx.arc(x - 12, y, 14, 0, 6.29); ctx.arc(x + 12, y, 14, 0, 6.29); ctx.arc(x, y - 12, 15, 0, 6.29); ctx.fill();
      ctx.fillStyle = '#e5484d';
      [[-10, -4], [8, -10], [12, 2], [-2, 4]].forEach(function (p) {
        ctx.beginPath(); ctx.arc(x + p[0], y + p[1], 4, 0, 6.29); ctx.fill();
      });
    } else if (r.kind === 'fiber') {
      ctx.strokeStyle = '#d8c25a'; ctx.lineWidth = 3;
      for (var i = -2; i <= 2; i++) {
        ctx.beginPath(); ctx.moveTo(x + i * 6, y + 8); ctx.quadraticCurveTo(x + i * 8, y - 12, x + i * 11, y - 26); ctx.stroke();
      }
    }
    if (r.hp < r.maxHp) {
      ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.fillRect(x - 18, y - 108, 36, 6);
      ctx.fillStyle = '#ffd166'; ctx.fillRect(x - 18, y - 108, 36 * (r.hp / r.maxHp), 6);
    }
  }
  function drawStructure(s, camX, camY) {
    var x = s.x - camX, y = s.y - camY;
    if (x < -120 || x > W + 120 || y < -120 || y > H + 120) return;
    if (s.kind === 'fire') {
      ctx.fillStyle = '#7a7a7a';
      ctx.beginPath(); ctx.arc(x - 14, y + 6, 7, 0, 6.29); ctx.arc(x + 14, y + 6, 7, 0, 6.29); ctx.arc(x, y + 10, 7, 0, 6.29); ctx.fill();
      ctx.strokeStyle = '#6b4423'; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(x - 18, y + 2); ctx.lineTo(x + 18, y - 6); ctx.moveTo(x + 18, y + 2); ctx.lineTo(x - 18, y - 6); ctx.stroke();
      var fl = 10 + Math.sin(performance.now() / 130) * 4;
      ctx.fillStyle = '#ff7a1a';
      ctx.beginPath(); ctx.moveTo(x, y - 34 - fl); ctx.quadraticCurveTo(x + 12, y - 12, x + 5, y); ctx.quadraticCurveTo(x - 8, y - 6, x - 10, y - 2); ctx.quadraticCurveTo(x - 12, y - 16, x, y - 34 - fl); ctx.fill();
      ctx.fillStyle = '#ffd166';
      ctx.beginPath(); ctx.moveTo(x, y - 24 - fl * 0.6); ctx.quadraticCurveTo(x + 7, y - 8, x, y); ctx.quadraticCurveTo(x - 7, y - 8, x, y - 24 - fl * 0.6); ctx.fill();
    } else if (s.kind === 'shelter') {
      ctx.fillStyle = '#8a5a2b';
      ctx.beginPath(); ctx.moveTo(x - 46, y + 16); ctx.lineTo(x, y - 42); ctx.lineTo(x + 46, y + 16); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#a9743c';
      ctx.beginPath(); ctx.moveTo(x - 30, y + 16); ctx.lineTo(x, y - 24); ctx.lineTo(x + 30, y + 16); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#3a2410'; ctx.fillRect(x - 11, y - 6, 22, 22);
    } else if (s.kind === 'bench') {
      ctx.fillStyle = '#6b4423'; ctx.fillRect(x - 30, y - 8, 60, 10);
      ctx.fillRect(x - 26, y + 2, 7, 18); ctx.fillRect(x + 19, y + 2, 7, 18);
      ctx.fillStyle = '#c9a86a'; ctx.fillRect(x - 18, y - 20, 36, 12);
    }
  }
  function drawPlayer(camX, camY) {
    var x = S.px - camX, y = S.py - camY;
    var bob = S.moving ? Math.sin(S.walkPhase) * 2 : 0;
    ctx.fillStyle = 'rgba(0,0,0,.3)';
    ctx.beginPath(); ctx.ellipse(x, y + 16, 16, 5, 0, 0, 6.29); ctx.fill();
    // cloak body
    ctx.fillStyle = '#c96f2e';
    ctx.beginPath(); ctx.moveTo(x, y - 26 + bob); ctx.lineTo(x - 13, y + 14); ctx.lineTo(x + 13, y + 14); ctx.closePath(); ctx.fill();
    // head + hood
    ctx.fillStyle = '#f2c89b'; ctx.beginPath(); ctx.arc(x, y - 28 + bob, 9, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#8a4b1d';
    ctx.beginPath(); ctx.arc(x, y - 30 + bob, 10, Math.PI, 0); ctx.fill();
    ctx.fillRect(x - 10, y - 32 + bob, 20, 4);
    // held tool
    if (S.gear.spear || S.gear.axe) {
      ctx.strokeStyle = '#6b4423'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(x + 12 * S.face, y - 6 + bob); ctx.lineTo(x + 22 * S.face, y - 24 + bob); ctx.stroke();
      ctx.fillStyle = S.gear.spear ? '#cfd6dd' : '#9aa0a6';
      if (S.gear.spear) { ctx.beginPath(); ctx.moveTo(x + 22 * S.face, y - 30 + bob); ctx.lineTo(x + 28 * S.face, y - 18 + bob); ctx.lineTo(x + 18 * S.face, y - 20 + bob); ctx.closePath(); ctx.fill(); }
      else { ctx.beginPath(); ctx.arc(x + 22 * S.face, y - 24 + bob, 6, 0, 6.29); ctx.fill(); }
    }
    // name tag
    ctx.fillStyle = 'rgba(255,255,255,.9)'; ctx.font = 'bold 11px Trebuchet MS'; ctx.textAlign = 'center';
    ctx.fillText('YOU', x, y - 44 + bob); ctx.textAlign = 'left';
  }
  function drawAnimal(a, camX, camY) {
    var x = a.x - camX, y = a.y - camY;
    if (x < -60 || x > W + 60 || y < -60 || y > H + 60) return;
    if (a.kind === 'deer') {
      ctx.fillStyle = '#a9805a';
      ctx.beginPath(); ctx.ellipse(x, y, 20, 11, 0, 0, 6.29); ctx.fill();
      ctx.beginPath(); ctx.arc(x + 18, y - 12, 8, 0, 6.29); ctx.fill();
      ctx.strokeStyle = '#7a5a34'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(x + 16, y - 18); ctx.lineTo(x + 12, y - 28); ctx.moveTo(x + 20, y - 18); ctx.lineTo(x + 24, y - 28); ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x + 3, y - 2, 3, 0, 6.29); ctx.fill();
    } else {
      ctx.fillStyle = '#cbb59a';
      ctx.beginPath(); ctx.ellipse(x, y, 11, 8, 0, 0, 6.29); ctx.fill();
      ctx.beginPath(); ctx.arc(x + 9, y - 5, 6, 0, 6.29); ctx.fill();
      ctx.fillStyle = '#cbb59a'; ctx.fillRect(x + 5, y - 18, 3, 10); ctx.fillRect(x + 9, y - 18, 3, 10);
    }
    ctx.fillStyle = '#fff'; ctx.font = '10px Trebuchet MS'; ctx.textAlign = 'center';
    ctx.fillText(a.kind, x, y - 30); ctx.textAlign = 'left';
  }
  function drawWolf(w, camX, camY) {
    var x = w.x - camX, y = w.y - camY;
    if (x < -60 || x > W + 60 || y < -60 || y > H + 60) return;
    var dir = S.px > w.x ? 1 : -1;
    ctx.fillStyle = 'rgba(0,0,0,.3)';
    ctx.beginPath(); ctx.ellipse(x, y + 12, 18, 5, 0, 0, 6.29); ctx.fill();
    ctx.fillStyle = w.flash > 0 ? '#ff9a9a' : '#5a5f6b';
    ctx.beginPath(); ctx.ellipse(x, y, 22, 12, 0, 0, 6.29); ctx.fill();
    ctx.beginPath(); ctx.arc(x + 20 * dir, y - 8, 9, 0, 6.29); ctx.fill();
    ctx.beginPath(); ctx.moveTo(x + 14 * dir, y - 15); ctx.lineTo(x + 17 * dir, y - 24); ctx.lineTo(x + 21 * dir, y - 15); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ff3b30';
    ctx.beginPath(); ctx.arc(x + 23 * dir, y - 10, 2.5, 0, 6.29); ctx.fill();
    ctx.strokeStyle = '#5a5f6b'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(x - 20, y - 2); ctx.quadraticCurveTo(x - 32, y - 10, x - 30, y - 20); ctx.stroke();
    ctx.fillStyle = '#ff3b30'; ctx.font = 'bold 11px Trebuchet MS'; ctx.textAlign = 'center';
    ctx.fillText('🐺 WOLF', x, y - 30); ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.fillRect(x - 18, y - 42, 36, 5);
    ctx.fillStyle = '#e5484d'; ctx.fillRect(x - 18, y - 42, 36 * (w.hp / w.maxHp), 5);
  }

  // ---------- shot presets (real renders for screenshots) ----------
  function applyShot(shot) {
    S.started = true; S.paused = false;
    $('overlay-title').classList.add('hidden');
    if (shot === 'day') {
      S.time = 0.22; S.day = 1;
      S.px = 1000; S.py = 700; S.inv = { wood: 6, stone: 2, berry: 5, fiber: 2, meat: 0, cooked: 0 };
      S.gear.axe = true;
    } else if (shot === 'night') {
      S.time = 0.72; S.day = 2;
      S.px = 1180; S.py = 820;
      S.inv = { wood: 8, stone: 5, berry: 3, fiber: 4, meat: 2, cooked: 1 };
      S.gear.axe = true; S.gear.torch = true;
      S.structures.push({ kind: 'fire', x: 1180, y: 760, lit: true });
      S.structures.push({ kind: 'shelter', x: 1300, y: 900, lit: false });
      S.wolves.push({ x: 1000, y: 700, hp: 30, maxHp: 30, speed: 100, atk: 8, atkCd: 0, flash: 0 });
      S.wolves.push({ x: 1400, y: 700, hp: 30, maxHp: 30, speed: 100, atk: 8, atkCd: 0, flash: 0 });
      S.hunger = 62; S.thirst = 55; S.warmth = 88;
    } else if (shot === 'build') {
      S.time = 0.3; S.day = 2;
      S.px = 1150; S.py = 800;
      S.inv = { wood: 14, stone: 9, berry: 6, fiber: 8, meat: 1, cooked: 2 };
      S.gear.axe = true; S.gear.spear = true;
      S.structures.push({ kind: 'fire', x: 1150, y: 720, lit: true });
      S.structures.push({ kind: 'bench', x: 1250, y: 830, lit: false });
      $('panel-craft').classList.remove('hidden');
      renderPanels();
    } else if (shot === 'base') {
      S.time = 0.45; S.day = 3;
      S.px = 1200; S.py = 850;
      S.inv = { wood: 12, stone: 7, berry: 8, fiber: 5, meat: 3, cooked: 2 };
      S.gear.axe = true; S.gear.spear = true; S.gear.torch = true;
      S.structures.push({ kind: 'fire', x: 1200, y: 780, lit: true });
      S.structures.push({ kind: 'shelter', x: 1330, y: 880, lit: false });
      S.structures.push({ kind: 'bench', x: 1080, y: 890, lit: false });
      S.kills = 2; S.gathered = 41; S.built = 3; S.crafted = 3;
    }
    S.camX = clamp(S.px - W / 2, 0, WORLD_W - W);
    S.camY = clamp(S.py - H / 2, 0, WORLD_H - H);
    updateHUD();
  }

  // ---------- self test (runs the real code paths in-browser) ----------
  function selfTest() {
    var out = [];
    function check(name, cond) { out.push((cond ? 'PASS' : 'FAIL') + ' ' + name); }
    try {
      S.started = true; $('overlay-title').classList.add('hidden');
      // gather: teleport next to a tree and chop it down
      var tree = resources.find(function (r) { return r.kind === 'tree'; });
      S.px = tree.x + 60; S.py = tree.y; S.gatherCd = 0;
      var wood0 = S.inv.wood;
      gather(); S.gatherCd = 0; gather(); S.gatherCd = 0; gather();
      check('gather tree gives wood', S.inv.wood === wood0 + 3);
      // craft axe (give resources first)
      S.inv.wood += 5; S.inv.stone += 5;
      check('craft axe', craftItem('axe') === true && S.gear.axe === true);
      check('craft axe twice refused', craftItem('axe') === false);
      // build campfire via placing
      S.inv.wood += 10; S.inv.stone += 10;
      startPlacing('fire');
      check('place campfire', placeStructure(S.px + 80, S.py) === true && S.structures.length === 1);
      // cook needs meat + fire
      S.inv.meat = 1;
      check('cook meat at fire', cookMeat() === true && S.inv.cooked === 1);
      check('eat cooked restores hunger', (function () { S.hunger = 50; eatCooked(); return S.hunger === 95; })());
      check('eat berry restores hunger', (function () { S.inv.berry = 1; S.hunger = 50; eatBerry(); return S.hunger === 72; })());
      // wolf combat
      S.wolves.push({ x: S.px + 40, y: S.py, hp: 14, maxHp: 30, speed: 100, atk: 8, atkCd: 0, flash: 0 });
      S.attackCd = 0;
      check('attack kills wolf, drops meat', (function () { attack(); return S.wolves.length === 0 && S.inv.meat === 2; })());
      // night warmth: near fire restores, away drains
      S.time = 0.72; S.warmth = 50;
      update(1); check('warmth rises near fire at night', S.warmth > 50);
      S.px += 800; S.py += 800;
      var w0 = S.warmth; update(2);
      check('warmth drains away from fire at night', S.warmth < w0);
      // day rollover + win path
      S.day = 5; S.time = 0.99; S.hp = 100; S.hunger = 100; S.thirst = 100; S.warmth = 100;
      update(2);
      check('surviving day 5 wins', S.over === true && S.won === true);
      // lose path
      restart(); S.started = true; $('overlay-title').classList.add('hidden');
      S.hp = 1; S.hunger = 0; S.thirst = 0; update(2);
      check('starving to 0 hp loses', S.over === true && S.won === false);
      check('no console errors recorded', !window.__err);
      var fails = out.filter(function (l) { return l.indexOf('FAIL') === 0; }).length;
      out.push(fails === 0 ? 'SELFTEST ALL PASS' : 'SELFTEST ' + fails + ' FAILURES');
    } catch (err) {
      out.push('FAIL exception: ' + err.message);
      out.push('SELFTEST FAILED');
    }
    var pre = $('selftest');
    pre.textContent = out.join('\n');
    pre.classList.remove('hidden');
    document.title = out[out.length - 1];
  }
  window.addEventListener('error', function (e) { window.__err = (window.__err || '') + e.message + ';'; });

  // ---------- wiring ----------
  $('btn-start').onclick = function () { S.started = true; $('overlay-title').classList.add('hidden'); sfx('pickup'); updateHUD(); };
  $('btn-resume').onclick = togglePause;
  $('btn-restart1').onclick = restart;
  $('btn-restart2').onclick = restart;
  $('btn-pause').onclick = togglePause;
  $('btn-sound').onclick = toggleSound;
  $('btn-help').onclick = function () { $('panel-help').classList.remove('hidden'); };
  $('btn-help-close').onclick = function () { $('panel-help').classList.add('hidden'); };
  $('btn-build').onclick = function () { togglePanel('panel-build'); };
  $('btn-craft').onclick = function () { togglePanel('panel-craft'); };
  $('btn-eat').onclick = eatBerry;
  $('btn-drink').onclick = drink;
  $('btn-action').onclick = function () {
    if (nearestWolf(95)) attack();
    else if (nearestResource(95)) gather();
    else if (dist(S.px, S.py, LAKE.x, LAKE.y) < 320) gather();
    else if (nearFire() && S.inv.meat > 0) cookMeat();
    else if (nearShelter() && isNight()) restAtShelter();
  };
  document.querySelectorAll('[data-close]').forEach(function (b) {
    b.onclick = function () { $(b.getAttribute('data-close')).classList.add('hidden'); };
  });
  window.addEventListener('contextmenu', function (e) {
    if (S.placing) { e.preventDefault(); S.placing = null; S.buildMode = null; toast('Placement cancelled.'); }
  });
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && S.placing) { S.placing = null; S.buildMode = null; toast('Placement cancelled.'); }
  });

  // ---------- main loop ----------
  function loop(t) {
    var dt = Math.min(0.05, (t - lastT) / 1000 || 0.016);
    lastT = t;
    update(dt);
    render();
    requestAnimationFrame(loop);
  }
  updateHUD(); renderPanels();
  if (SELFTEST) { selfTest(); }
  else if (SHOT) { applyShot(SHOT); }
  requestAnimationFrame(loop);
})();
