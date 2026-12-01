// EMBERFALL — Survive the Wilds: world.js
// World generation: the lake, gatherable resources (pine + oak trees, rocks,
// berry bushes, fiber grass), ground decorations (grass tufts, wildflowers,
// mushrooms, pebbles, dirt patches), wildlife spawns, and the build/craft
// recipes. Everything is seeded, so every load grows the same forest.
'use strict';

// ---------- lake ----------
var LAKE = { x: 1850, y: 1150, rx: 260, ry: 150 };
function lakeContains(x, y) {
  var dx = (x - LAKE.x) / LAKE.rx, dy = (y - LAKE.y) / LAKE.ry;
  return dx * dx + dy * dy < 1;
}

// ---------- resources ----------
var resources = []; // {kind:'pine'|'oak'|'rock'|'bush'|'fiber', x, y, hp, maxHp, shake, shade}
var decor = [];     // {kind:'grass'|'flower'|'mushroom'|'pebble'|'dirt', x, y, s, c}
function scatterResources(kind, n, minGap) {
  var placed = 0, guard = 0;
  while (placed < n && guard++ < 6000) {
    var x = randomBetween(80, WORLD_W - 80), y = randomBetween(80, WORLD_H - 80);
    if (lakeContains(x, y)) continue;
    var ok = true;
    for (var i = 0; i < resources.length; i++) {
      if (distanceBetween(x, y, resources[i].x, resources[i].y) < minGap) { ok = false; break; }
    }
    if (!ok) continue;
    var hp = (kind === 'pine' || kind === 'oak') ? 3 : kind === 'rock' ? 4 : 1;
    resources.push({ kind: kind, x: x, y: y, hp: hp, maxHp: hp, shake: 0, shade: randomBetween(0.85, 1.15) });
    placed++;
  }
}
function scatterDecorations(kind, n) {
  for (var i = 0; i < n; i++) {
    var x = randomBetween(40, WORLD_W - 40), y = randomBetween(40, WORLD_H - 40);
    if (lakeContains(x, y)) continue;
    decor.push({
      kind: kind, x: x, y: y, s: randomBetween(0.7, 1.4),
      c: kind === 'flower' ? pickRandom(['#ff8fb3', '#ffd166', '#c9a7ff', '#ff6b6b', '#ffffff']) : 0
    });
  }
}
function generateWorld() {
  resources.length = 0;
  decor.length = 0;
  // A dense, mixed forest: pines and broadleaf oaks, plenty of everything.
  scatterResources('pine', 85, 70);
  scatterResources('oak', 70, 70);
  scatterResources('rock', 42, 85);
  scatterResources('bush', 38, 80);
  scatterResources('fiber', 32, 80);
  // Ground texture so no stretch of grass is ever bare.
  scatterDecorations('grass', 520);
  scatterDecorations('flower', 70);
  scatterDecorations('mushroom', 26);
  scatterDecorations('pebble', 46);
  scatterDecorations('dirt', 34);
}
function respawnResource(kind) {
  var x = randomBetween(80, WORLD_W - 80), y = randomBetween(80, WORLD_H - 80), guard = 0;
  while (lakeContains(x, y) && guard++ < 50) { x = randomBetween(80, WORLD_W - 80); y = randomBetween(80, WORLD_H - 80); }
  var hp = (kind === 'pine' || kind === 'oak') ? 3 : kind === 'rock' ? 4 : 1;
  resources.push({ kind: kind, x: x, y: y, hp: hp, maxHp: hp, shake: 0, shade: randomBetween(0.85, 1.15) });
}

// ---------- wildlife ----------
function spawnWildlife() {
  S.animals = [];
  var i, j;
  for (i = 0; i < 5; i++) S.animals.push({ kind: 'deer', x: randomBetween(300, 2100), y: randomBetween(300, 1300), hp: 20, dir: randomBetween(0, 6.28), wt: 0, flee: 0 });
  for (j = 0; j < 4; j++) S.animals.push({ kind: 'rabbit', x: randomBetween(300, 2100), y: randomBetween(300, 1300), hp: 8, dir: randomBetween(0, 6.28), wt: 0, flee: 0 });
}
function seedFireflies() {
  S.fireflies = [];
  for (var f = 0; f < 60; f++) S.fireflies.push({ x: randomBetween(0, WORLD_W), y: randomBetween(0, WORLD_H), ph: randomBetween(0, 6.28) });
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
