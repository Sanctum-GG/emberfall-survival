// EMBERFALL — Survive the Wilds: actions.js
// Everything the survivor does: gathering, hunting, building, crafting,
// cooking, resting, and the wolf threat. Descriptive wrappers (buildCampfire,
// craftSpear, huntWolf, ...) sit on the small core verbs so the outline
// reads like a survival handbook.
'use strict';

// ---------- nearby things ----------
function nearestResource(maxD) {
  var best = null, bd = maxD;
  for (var i = 0; i < resources.length; i++) {
    var r = resources[i], d = distanceBetween(S.px, S.py, r.x, r.y);
    if (d < bd) { bd = d; best = r; }
  }
  return best;
}
function nearestWolf(maxD) {
  var best = null, bd = maxD;
  for (var i = 0; i < S.wolves.length; i++) {
    var w = S.wolves[i], d = distanceBetween(S.px, S.py, w.x, w.y);
    if (d < bd) { bd = d; best = w; }
  }
  return best;
}
function nearCampfire() {
  for (var i = 0; i < S.structures.length; i++) {
    var s = S.structures[i];
    if (s.kind === 'fire' && distanceBetween(S.px, S.py, s.x, s.y) < 190) return s;
  }
  return null;
}
function nearWorkbench() {
  for (var i = 0; i < S.structures.length; i++) {
    var s = S.structures[i];
    if (s.kind === 'bench' && distanceBetween(S.px, S.py, s.x, s.y) < 120) return s;
  }
  return null;
}
function nearShelterTent() {
  for (var i = 0; i < S.structures.length; i++) {
    var s = S.structures[i];
    if (s.kind === 'shelter' && distanceBetween(S.px, S.py, s.x, s.y) < 130) return s;
  }
  return null;
}

// ---------- gathering ----------
function gatherNearestResource() {
  if (!S.started || S.over || S.paused || S.gatherCd > 0) return false;
  var r = nearestResource(95);
  if (r) {
    if (r.kind === 'pine' || r.kind === 'oak') return chopTree(r);
    if (r.kind === 'rock') return mineRock(r);
    if (r.kind === 'bush') return pickBerries(r);
    return gatherFiberGrass(r);
  }
  if (lakeContains(S.px, S.py + 10) || distanceBetween(S.px, S.py, LAKE.x, LAKE.y) < 300) {
    if (S.thirst < 100) {
      S.thirst = 100; S.gatherCd = 0.6; playSoundEffect('eat');
      spawnFloater(S.px, S.py - 40, 'Refreshed! 💧', '#7cc7ff');
      showToast('You drink from the lake. Thirst restored.');
      updateHud();
      return true;
    }
    showToast('You are not thirsty.');
    return false;
  }
  return false;
}
function chopTree(tree) {
  S.gatherCd = S.gear.axe ? 0.28 : 0.5;
  tree.hp--; tree.shake = 0.25;
  playSoundEffect('chop');
  spawnBurst(tree.x, tree.y - 20, '#8a5a2b', 8);
  if (tree.hp <= 0) {
    S.inv.wood += 3; S.gathered += 3; S.woodCut += 3;
    spawnFloater(tree.x, tree.y - 40, '+3 wood', '#ffe9a8');
    showToast('Chopped a tree 🪵 +3 wood');
    playSoundEffect('pickup');
    resources.splice(resources.indexOf(tree), 1);
    setTimeout(function () { respawnResource(tree.kind); }, 20000);
  }
  updateHud();
  return true;
}
function mineRock(rock) {
  S.gatherCd = S.gear.axe ? 0.28 : 0.5;
  rock.hp--; rock.shake = 0.25;
  playSoundEffect('chop');
  spawnBurst(rock.x, rock.y - 20, '#9aa0a6', 8);
  if (rock.hp <= 0) {
    S.inv.stone += 3; S.gathered += 3;
    spawnFloater(rock.x, rock.y - 40, '+3 stone', '#ffe9a8');
    showToast('Mined a rock 🪨 +3 stone');
    playSoundEffect('pickup');
    resources.splice(resources.indexOf(rock), 1);
    setTimeout(function () { respawnResource('rock'); }, 20000);
  }
  updateHud();
  return true;
}
function pickBerries(bush) {
  S.gatherCd = S.gear.axe ? 0.28 : 0.5;
  bush.hp--; bush.shake = 0.25;
  playSoundEffect('chop');
  spawnBurst(bush.x, bush.y - 20, '#7ec850', 8);
  if (bush.hp <= 0) {
    S.inv.berry += 3; S.gathered += 3;
    spawnFloater(bush.x, bush.y - 40, '+3 berry', '#ffe9a8');
    showToast('Picked berries 🫐 +3 berry');
    playSoundEffect('pickup');
    resources.splice(resources.indexOf(bush), 1);
    setTimeout(function () { respawnResource('bush'); }, 20000);
  }
  updateHud();
  return true;
}
function gatherFiberGrass(patch) {
  S.gatherCd = S.gear.axe ? 0.28 : 0.5;
  patch.hp--; patch.shake = 0.25;
  playSoundEffect('chop');
  spawnBurst(patch.x, patch.y - 20, '#d8c25a', 8);
  if (patch.hp <= 0) {
    S.inv.fiber += 3; S.gathered += 3;
    spawnFloater(patch.x, patch.y - 40, '+3 fiber', '#ffe9a8');
    showToast('Gathered fiber 🌾 +3 fiber');
    playSoundEffect('pickup');
    resources.splice(resources.indexOf(patch), 1);
    setTimeout(function () { respawnResource('fiber'); }, 20000);
  }
  updateHud();
  return true;
}

// ---------- hunting & combat ----------
function attackNearestThreat() {
  if (!S.started || S.over || S.paused || S.attackCd > 0) return false;
  S.attackCd = 0.45;
  var range = S.gear.spear ? 105 : 75;
  var dmg = S.gear.spear ? 22 : S.gear.axe ? 14 : 8;
  var w = nearestWolf(range);
  if (w) return huntWolf(w, dmg);
  for (var i = 0; i < S.animals.length; i++) {
    var a = S.animals[i];
    if (distanceBetween(S.px, S.py, a.x, a.y) < range) {
      a.hp -= dmg; a.flee = 1.5; playSoundEffect('hit');
      if (a.hp <= 0) {
        S.animals.splice(i, 1);
        S.kills++; S.inv.meat += a.kind === 'deer' ? 3 : 1;
        spawnFloater(a.x, a.y - 30, 'Hunted ' + a.kind + '! +' + (a.kind === 'deer' ? 3 : 1) + ' meat', '#ffe9a8');
        showToast('Hunted a ' + a.kind + '. Meat acquired.');
      }
      updateHud();
      return true;
    }
  }
  return false;
}
function huntWolf(wolf, dmg) {
  wolf.hp -= dmg; wolf.flash = 0.2; playSoundEffect('hit');
  spawnBurst(wolf.x, wolf.y - 10, '#ff6b6b', 8);
  spawnFloater(wolf.x, wolf.y - 30, '-' + dmg, '#ff8a80');
  if (wolf.hp <= 0) {
    S.wolves.splice(S.wolves.indexOf(wolf), 1);
    S.kills++; S.inv.meat += 2;
    spawnFloater(wolf.x, wolf.y - 30, 'Wolf down! +2 meat 🍖', '#ffe9a8');
    showToast('Wolf defeated! +2 raw meat.');
  }
  updateHud();
  return true;
}
function spawnWolfAtNight() {
  var ang = randomBetween(0, Math.PI * 2), d = randomBetween(420, 560);
  var x = clampValue(S.px + Math.cos(ang) * d, 60, WORLD_W - 60);
  var y = clampValue(S.py + Math.sin(ang) * d, 60, WORLD_H - 60);
  S.wolves.push({ x: x, y: y, hp: 30 + (S.day - 1) * 8, maxHp: 30 + (S.day - 1) * 8, speed: 95 + S.day * 6, atk: 8, atkCd: 0, flash: 0 });
}

// ---------- eating & drinking ----------
function eatBerry() {
  if (S.inv.berry > 0 && S.hunger < 100) {
    S.inv.berry--; S.hunger = clampValue(S.hunger + 22, 0, 100); S.thirst = clampValue(S.thirst + 6, 0, 100);
    playSoundEffect('eat'); spawnFloater(S.px, S.py - 40, '+22 food 🫐', '#ffd166'); updateHud(); return true;
  }
  if (S.inv.berry <= 0) showToast('No berries. Pick some from bushes!');
  else showToast('You are full.');
  return false;
}
function eatCookedMeat() {
  if (S.inv.cooked > 0 && S.hunger < 100) {
    S.inv.cooked--; S.hunger = clampValue(S.hunger + 45, 0, 100);
    playSoundEffect('eat'); spawnFloater(S.px, S.py - 40, '+45 food 🍖', '#ffd166'); updateHud(); return true;
  }
  return false;
}
function drinkFromLake() {
  if (distanceBetween(S.px, S.py, LAKE.x, LAKE.y) < 320) { gatherNearestResource(); return true; }
  showToast('Go to the lake (south-east) to drink.');
  return false;
}
function cookMeatAtCampfire() {
  var f = nearCampfire();
  if (!f) { showToast('Stand by a campfire to cook.'); return false; }
  if (S.inv.meat <= 0) { showToast('No raw meat. Hunt wolves or deer first.'); return false; }
  S.inv.meat--; S.inv.cooked++;
  playSoundEffect('craft'); spawnFloater(f.x, f.y - 40, 'Cooked meat! 🍖', '#ffb347');
  showToast('Cooked 1 meat at the campfire.'); updateHud(); return true;
}

// ---------- building ----------
function startPlacing(kind) {
  var b = BUILD[kind];
  if (!hasCost(b.cost)) { showToast('Not enough resources: ' + costText(b.cost)); return false; }
  S.placing = kind; S.buildMode = kind;
  showToast('Placing ' + b.name + ' — click the ground to build it.');
  return true;
}
function buildCampfire() { return startPlacing('fire'); }
function buildShelter() { return startPlacing('shelter'); }
function buildWorkbench() { return startPlacing('bench'); }
function placeStructure(x, y) {
  var kind = S.placing;
  if (!kind) return false;
  if (lakeContains(x, y)) { showToast('Too wet to build here.'); return false; }
  var b = BUILD[kind];
  payCost(b.cost);
  S.structures.push({ kind: kind, x: clampValue(x, 60, WORLD_W - 60), y: clampValue(y, 60, WORLD_H - 60), lit: kind === 'fire' });
  S.built++; S.placing = null; S.buildMode = null;
  playSoundEffect('build'); spawnBurst(x, y - 10, '#ffb347', 14);
  showToast('Built ' + b.name + '!');
  updateHud(); renderBuildAndCraftPanels(); return true;
}
function restAtShelterUntilDawn() {
  var sh = nearShelterTent();
  if (!sh) { showToast('Stand by your shelter to rest.'); return false; }
  if (!isNight()) { showToast('Resting is for the night. Come back after dusk.'); return false; }
  S.hp = clampValue(S.hp + 40, 0, 100);
  S.hunger = clampValue(S.hunger - 15, 0, 100);
  S.time = 0.97; S.wolves.length = 0;
  playSoundEffect('win');
  showToast('You rest safely until dawn. +40 HP.');
  updateHud(); return true;
}

// ---------- crafting ----------
function craftItem(key) {
  var r = CRAFT[key];
  if (!r) return false;
  if (key === 'axe' && S.gear.axe) { showToast('You already have an axe.'); return false; }
  if (key === 'spear' && S.gear.spear) { showToast('You already have a spear.'); return false; }
  if (r.needBench && !nearWorkbench()) { showToast('You need a workbench nearby to craft a spear.'); return false; }
  if (!hasCost(r.cost)) { showToast('Not enough resources: ' + costText(r.cost)); return false; }
  payCost(r.cost);
  if (key === 'bandage') { S.hp = clampValue(S.hp + 30, 0, 100); spawnFloater(S.px, S.py - 40, '+30 HP 🩹', '#ff8a80'); }
  else if (key === 'axe') S.gear.axe = true;
  else if (key === 'spear') S.gear.spear = true;
  else if (key === 'torch') S.gear.torch = true;
  S.crafted++; playSoundEffect('craft');
  showToast('Crafted ' + r.name + '!');
  updateHud(); renderBuildAndCraftPanels(); return true;
}
function craftStoneAxe() { return craftItem('axe'); }
function craftSpear() { return craftItem('spear'); }
function craftTorch() { return craftItem('torch'); }
function craftBandage() { return craftItem('bandage'); }
