// EMBERFALL — Survive the Wilds: render.js
// All drawing: sky and light, the dense forest floor, the lake, structures,
// the survivor, deer, rabbits and wolves (with glowing night eyes), plus
// drifting clouds, birds, butterflies and fireflies. Canvas 2D only.
'use strict';

// ---------- readable world labels (dark outline + bright fill) ----------
function drawWorldLabel(text, x, y, fontSize, color) {
  ctx.font = 'bold ' + fontSize + 'px Trebuchet MS';
  ctx.textAlign = 'center';
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(0,0,0,.75)';
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color || '#ffffff';
  ctx.fillText(text, x, y);
  ctx.textAlign = 'left';
}

function skyColors() {
  var t = S.time;
  if (t < 0.12) return ['#f7c873', '#e8a56b'];       // dawn
  if (t < 0.38) return ['#8ec9ee', '#cfeefb'];       // morning
  if (t < 0.52) return ['#7fb8e8', '#ffe9a8'];       // afternoon
  if (t < 0.62) return ['#f08c4a', '#7a5a8c'];       // dusk
  if (t < 0.85) return ['#1a2a55', '#0a1030'];       // night (lighter: readable)
  return ['#33336a', '#141432'];                     // deep night (lighter)
}

// ---------- sky, ground, decorations ----------
function drawGroundDecorations(camX, camY) {
  var i, d, x, y;
  for (i = 0; i < decor.length; i++) {
    d = decor[i];
    x = d.x - camX; y = d.y - camY;
    if (x < -20 || x > W + 20 || y < -20 || y > H + 20) continue;
    if (d.kind === 'grass') {
      ctx.strokeStyle = isNight() ? 'rgba(20,60,25,.8)' : 'rgba(46,110,38,.75)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, y); ctx.lineTo(x - 3 * d.s, y - 10 * d.s);
      ctx.moveTo(x + 3 * d.s, y); ctx.lineTo(x + 5 * d.s, y - 9 * d.s);
      ctx.moveTo(x, y); ctx.lineTo(x + 1 * d.s, y - 12 * d.s);
      ctx.stroke();
    } else if (d.kind === 'flower') {
      ctx.fillStyle = d.c;
      ctx.beginPath(); ctx.arc(x, y - 6 * d.s, 3.5 * d.s, 0, 6.29); ctx.fill();
      ctx.beginPath(); ctx.arc(x - 4 * d.s, y - 2 * d.s, 3 * d.s, 0, 6.29); ctx.fill();
      ctx.beginPath(); ctx.arc(x + 4 * d.s, y - 2 * d.s, 3 * d.s, 0, 6.29); ctx.fill();
      ctx.fillStyle = '#ffd166';
      ctx.beginPath(); ctx.arc(x, y - 3 * d.s, 2.5 * d.s, 0, 6.29); ctx.fill();
    } else if (d.kind === 'mushroom') {
      ctx.fillStyle = '#e8dcc0'; ctx.fillRect(x - 1.5 * d.s, y - 6 * d.s, 3 * d.s, 7 * d.s);
      ctx.fillStyle = '#e5484d';
      ctx.beginPath(); ctx.arc(x, y - 6 * d.s, 6 * d.s, Math.PI, 0); ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(x - 2 * d.s, y - 8 * d.s, 1.2, 0, 6.29); ctx.arc(x + 2 * d.s, y - 7 * d.s, 1.2, 0, 6.29); ctx.fill();
    } else if (d.kind === 'pebble') {
      ctx.fillStyle = 'rgba(140,140,140,.85)';
      ctx.beginPath(); ctx.ellipse(x, y, 5 * d.s, 3.5 * d.s, 0, 0, 6.29); ctx.fill();
    } else if (d.kind === 'dirt') {
      ctx.fillStyle = 'rgba(90,60,30,.5)';
      ctx.beginPath(); ctx.ellipse(x, y, 16 * d.s, 9 * d.s, 0, 0, 6.29); ctx.fill();
    }
  }
}

function drawDriftingClouds(now) {
  // Soft white puffs + their shadows drifting over the world (day: bright,
  // night: faint). Screen space, slow, endless.
  var i, cx, cy, a = isNight() ? 0.05 : 0.13;
  for (i = 0; i < 5; i++) {
    cx = ((i * 397 + now * 0.012 * (1 + i * 0.2)) % (W + 360)) - 180;
    cy = 40 + i * 62;
    ctx.fillStyle = 'rgba(255,255,255,' + a + ')';
    ctx.beginPath();
    ctx.ellipse(cx, cy, 90, 22, 0, 0, 6.29);
    ctx.ellipse(cx + 50, cy + 8, 60, 18, 0, 0, 6.29);
    ctx.ellipse(cx - 55, cy + 9, 55, 16, 0, 0, 6.29);
    ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,' + (a * 0.55) + ')';
    ctx.beginPath(); ctx.ellipse(cx + 46, cy + 92, 95, 20, 0, 0, 6.29); ctx.fill();
  }
}

function drawBirdsAndButterflies(now) {
  var i, bx, by, flap;
  if (!isNight()) {
    // Three birds crossing the sky, wings flapping.
    ctx.strokeStyle = 'rgba(40,40,50,.85)'; ctx.lineWidth = 2.5;
    for (i = 0; i < 3; i++) {
      bx = ((i * 431 + now * 0.045 * (1 + i * 0.15)) % (W + 240)) - 120;
      by = 70 + i * 55 + Math.sin(now / 900 + i) * 12;
      flap = Math.sin(now / 130 + i * 2) * 6;
      ctx.beginPath();
      ctx.moveTo(bx - 11, by - flap); ctx.quadraticCurveTo(bx - 4, by + 3, bx, by);
      ctx.quadraticCurveTo(bx + 4, by + 3, bx + 11, by - flap);
      ctx.stroke();
    }
    // Butterflies fluttering around the flowers (world space).
    for (i = 0; i < 6; i++) {
      var f = decor[(i * 11 + 3) % decor.length];
      if (!f) continue;
      bx = f.x - S.camX + Math.sin(now / 300 + i * 1.7) * 18;
      by = f.y - S.camY - 14 + Math.cos(now / 260 + i) * 10;
      if (bx < 0 || bx > W || by < 0 || by > H) continue;
      flap = Math.sin(now / 90 + i) * 3;
      ctx.fillStyle = ['#ffb347', '#ffffff', '#8ec9ee', '#ff8fb3'][i % 4];
      ctx.beginPath(); ctx.ellipse(bx - 3, by - flap * 0.4, 4, 2.6, -0.5, 0, 6.29); ctx.fill();
      ctx.beginPath(); ctx.ellipse(bx + 3, by - flap * 0.4, 4, 2.6, 0.5, 0, 6.29); ctx.fill();
    }
  }
}

function drawLakeWithRipples(camX, camY, now) {
  var lx = LAKE.x - camX, ly = LAKE.y - camY;
  ctx.fillStyle = isNight() ? '#1d3f5e' : '#4aa3df';
  ctx.beginPath(); ctx.ellipse(lx, ly, LAKE.rx, LAKE.ry, 0, 0, 6.29); ctx.fill();
  // Sun / moon shimmer: a soft bright band across the water.
  var sg = ctx.createLinearGradient(lx - LAKE.rx, ly, lx + LAKE.rx, ly);
  sg.addColorStop(0, 'rgba(255,255,255,0)');
  sg.addColorStop(0.5, isNight() ? 'rgba(190,220,255,.20)' : 'rgba(255,255,255,.28)');
  sg.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = sg;
  ctx.beginPath(); ctx.ellipse(lx, ly, LAKE.rx, LAKE.ry, 0, 0, 6.29); ctx.fill();
  // Moving ripples + sparkles.
  ctx.strokeStyle = 'rgba(255,255,255,.5)'; ctx.lineWidth = 2;
  for (var wi = 0; wi < 5; wi++) {
    var wy = ly - 70 + wi * 32 + Math.sin(now / 700 + wi * 1.3) * 4;
    ctx.beginPath(); ctx.ellipse(lx, wy, 64 - wi * 9, 5, 0, 0, 6.29); ctx.stroke();
  }
  ctx.fillStyle = 'rgba(255,255,255,.85)';
  for (var si = 0; si < 12; si++) {
    var sx = lx + Math.sin(si * 2.7) * LAKE.rx * 0.7;
    var sy = ly + Math.cos(si * 1.9) * LAKE.ry * 0.6;
    ctx.globalAlpha = 0.25 + 0.45 * Math.abs(Math.sin(now / 500 + si * 2.1));
    ctx.beginPath(); ctx.arc(sx, sy, 2, 0, 6.29); ctx.fill();
  }
  ctx.globalAlpha = 1;
  // Label clamped inside the viewport so it never clips at a screen edge.
  var labelX = clampValue(lx, 150, W - 150), labelY = clampValue(ly + 8, 24, H - 24);
  drawWorldLabel('💧 Crystal Lake — drink here', labelX, labelY, 16, isNight() ? '#bfe3ff' : '#eaf7ff');
}

function drawFirefliesAtNight(camX, camY, now) {
  S.fireflies.forEach(function (fl) {
    var fx = fl.x - camX, fy = fl.y - camY;
    if (fx < 0 || fx > W || fy < 0 || fy > H) return;
    var tw = 0.45 + 0.45 * Math.sin(now / 400 + fl.ph);
    ctx.globalAlpha = Math.max(0.1, tw);
    ctx.fillStyle = '#d8ff7a';
    ctx.beginPath(); ctx.arc(fx, fy, 3, 0, 6.29); ctx.fill();
    ctx.globalAlpha = tw * 0.25;
    ctx.beginPath(); ctx.arc(fx, fy, 8, 0, 6.29); ctx.fill();
  });
  ctx.globalAlpha = 1;
}

// ---------- main render ----------
function renderWorld() {
  var now = performance.now();
  var sky = skyColors();
  var g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, sky[0]); g.addColorStop(1, sky[1]);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  var camX = S.camX, camY = S.camY;
  // Stars + moon at night; warm sun by day.
  if (isNight()) {
    ctx.fillStyle = '#fff';
    for (var si = 0; si < 90; si++) {
      var sx = (si * 137.5) % W, sy = (si * 89.3) % (H * 0.55);
      ctx.globalAlpha = 0.35 + 0.4 * Math.abs(Math.sin(si * 1.7 + now / 900));
      ctx.fillRect(sx, sy, 2, 2);
    }
    ctx.globalAlpha = 1;
    var mx = W - 140, my = 90;
    var mg = ctx.createRadialGradient(mx, my, 10, mx, my, 120);
    mg.addColorStop(0, 'rgba(220,230,255,.35)'); mg.addColorStop(1, 'rgba(220,230,255,0)');
    ctx.fillStyle = mg; ctx.beginPath(); ctx.arc(mx, my, 120, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#f4f1de'; ctx.beginPath(); ctx.arc(mx, my, 30, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#d8d2b0';
    ctx.beginPath(); ctx.arc(mx - 8, my - 5, 6, 0, 6.29); ctx.fill();
    ctx.beginPath(); ctx.arc(mx + 9, my + 8, 4, 0, 6.29); ctx.fill();
  } else {
    var sunX = 120 + S.time * 900, sunY = 150 - Math.sin(S.time * Math.PI) * 60;
    var sg2 = ctx.createRadialGradient(sunX, sunY, 10, sunX, sunY, 110);
    sg2.addColorStop(0, 'rgba(255,243,176,.75)'); sg2.addColorStop(1, 'rgba(255,243,176,0)');
    ctx.fillStyle = sg2; ctx.beginPath(); ctx.arc(sunX, sunY, 110, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#fff3b0';
    ctx.beginPath(); ctx.arc(sunX, sunY, 34, 0, 6.29); ctx.fill();
  }
  // Ground: rich green with a warm daylight tint.
  var gg = ctx.createLinearGradient(0, 0, 0, H);
  if (isNight()) { gg.addColorStop(0, '#26452a'); gg.addColorStop(1, '#16280f'); }
  else { gg.addColorStop(0, '#86b95e'); gg.addColorStop(1, '#557f3c'); }
  ctx.fillStyle = gg; ctx.fillRect(0, 0, W, H);
  if (!isNight()) {
    ctx.fillStyle = 'rgba(255,196,110,.07)'; ctx.fillRect(0, 0, W, H);
  }
  drawGroundDecorations(camX, camY);
  drawDriftingClouds(now);
  drawBirdsAndButterflies(now);
  drawLakeWithRipples(camX, camY, now);
  // World objects sorted by y (painter's order).
  var drawables = [];
  resources.forEach(function (r) { drawables.push({ y: r.y, f: function () { drawResource(r, camX, camY); } }); });
  S.structures.forEach(function (s) { drawables.push({ y: s.y, f: function () { drawStructure(s, camX, camY); } }); });
  S.animals.forEach(function (a) { drawables.push({ y: a.y, f: function () { drawAnimal(a, camX, camY); } }); });
  S.wolves.forEach(function (w) { drawables.push({ y: w.y, f: function () { drawWolfWithGlowingEyes(w, camX, camY); } }); });
  drawables.push({ y: S.py + 1, f: function () { drawSurvivor(camX, camY); } });
  drawables.sort(function (a, b) { return a.y - b.y; });
  drawables.forEach(function (d) { d.f(); });
  // Placement ghost.
  if (S.placing) {
    ctx.globalAlpha = 0.65;
    drawStructure({ kind: S.placing, x: mouse.wx, y: mouse.wy, lit: true }, camX, camY);
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#fff'; ctx.font = 'bold 14px Trebuchet MS';
    ctx.fillText('Click to place — right-click / Esc to cancel', mouse.x + 14, mouse.y - 12);
  }
  // Particles.
  S.particles.forEach(function (p) {
    ctx.globalAlpha = clampValue(p.t * 2, 0, 1);
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x - camX - 2, p.y - camY - 2, 4, 4);
  });
  ctx.globalAlpha = 1;
  // Floaters.
  ctx.font = 'bold 15px Trebuchet MS'; ctx.textAlign = 'center';
  S.floaters.forEach(function (fl) {
    ctx.globalAlpha = clampValue(fl.t, 0, 1);
    ctx.fillStyle = fl.color;
    ctx.fillText(fl.text, fl.x - camX, fl.y - camY);
  });
  ctx.textAlign = 'left'; ctx.globalAlpha = 1;
  applyDaylightAndNightLighting(camX, camY, now);
  // Hurt flash + vignette.
  if (S.hurtFlash > 0) { ctx.fillStyle = 'rgba(255,0,0,' + (S.hurtFlash * 0.5) + ')'; ctx.fillRect(0, 0, W, H); }
  var vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, H * 0.85);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.30)');
  ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
  // World position readout (bottom-right corner, clear of buttons).
  ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.font = '12px Trebuchet MS'; ctx.textAlign = 'right';
  ctx.fillText('📍 ' + Math.round(S.px) + ', ' + Math.round(S.py), W - 14, H - 12);
  ctx.textAlign = 'left';
}

// ---------- light: campfire flicker, moonlight, readable night ----------
function applyDaylightAndNightLighting(camX, camY, now) {
  // Campfire glow, flickering.
  S.structures.forEach(function (s) {
    if (s.kind !== 'fire') return;
    var fx = s.x - camX, fy = s.y - camY;
    var rr = 185 + Math.sin(now / 180) * 22;
    var rg = ctx.createRadialGradient(fx, fy - 14, 8, fx, fy - 14, rr);
    rg.addColorStop(0, 'rgba(255,170,60,.55)'); rg.addColorStop(1, 'rgba(255,170,60,0)');
    ctx.fillStyle = rg; ctx.beginPath(); ctx.arc(fx, fy - 14, rr, 0, 6.29); ctx.fill();
  });
  if (isNight()) {
    drawFirefliesAtNight(camX, camY, now);
    // Night darkness, lighter than before so the world stays readable.
    ctx.fillStyle = 'rgba(6,10,32,.30)'; ctx.fillRect(0, 0, W, H);
    // Cool moonlight wash.
    ctx.fillStyle = 'rgba(120,160,255,.05)'; ctx.fillRect(0, 0, W, H);
    // Warm light pool around the survivor.
    var px = S.px - camX, py = S.py - camY;
    var lightR = S.gear.torch ? 330 : 235;
    var lg = ctx.createRadialGradient(px, py, 30, px, py, lightR);
    lg.addColorStop(0, 'rgba(255,220,150,.34)'); lg.addColorStop(1, 'rgba(255,220,150,0)');
    ctx.fillStyle = lg; ctx.beginPath(); ctx.arc(px, py, lightR, 0, 6.29); ctx.fill();
    // Firelight pools again on top of the dark, so fires read at night.
    S.structures.forEach(function (s) {
      if (s.kind !== 'fire') return;
      var fx2 = s.x - camX, fy2 = s.y - camY;
      var rg2 = ctx.createRadialGradient(fx2, fy2 - 14, 10, fx2, fy2 - 14, 210);
      rg2.addColorStop(0, 'rgba(255,180,70,.5)'); rg2.addColorStop(1, 'rgba(255,180,70,0)');
      ctx.fillStyle = rg2; ctx.beginPath(); ctx.arc(fx2, fy2 - 14, 210, 0, 6.29); ctx.fill();
    });
  }
}

// ---------- resources: pines, oaks, rocks, berry bushes, fiber ----------
function drawResource(r, camX, camY) {
  var x = r.x - camX + (r.shake > 0 ? randomBetween(-3, 3) : 0), y = r.y - camY;
  if (x < -90 || x > W + 90 || y < -130 || y > H + 90) return;
  var sh = r.shade || 1;
  // Soft ground shadow under everything.
  ctx.fillStyle = 'rgba(0,0,0,.25)';
  ctx.beginPath(); ctx.ellipse(x + 8, y + 22, 24, 6, 0, 0, 6.29); ctx.fill();
  if (r.kind === 'pine') {
    ctx.fillStyle = '#6b4423'; ctx.fillRect(x - 6, y - 6, 12, 28);
    ctx.fillStyle = sh > 1 ? '#2f7a3c' : '#27632f';
    ctx.beginPath(); ctx.moveTo(x, y - 84); ctx.lineTo(x - 30, y - 18); ctx.lineTo(x + 30, y - 18); ctx.closePath(); ctx.fill();
    ctx.fillStyle = sh > 1 ? '#3f9a4c' : '#35853f';
    ctx.beginPath(); ctx.moveTo(x, y - 104); ctx.lineTo(x - 22, y - 52); ctx.lineTo(x + 22, y - 52); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#4cb35a';
    ctx.beginPath(); ctx.moveTo(x, y - 122); ctx.lineTo(x - 14, y - 82); ctx.lineTo(x + 14, y - 82); ctx.closePath(); ctx.fill();
  } else if (r.kind === 'oak') {
    ctx.fillStyle = '#5d3a1e'; ctx.fillRect(x - 7, y - 6, 14, 30);
    ctx.fillStyle = sh > 1 ? '#4c8a3f' : '#3e7a35';
    ctx.beginPath(); ctx.arc(x - 20, y - 34, 24, 0, 6.29); ctx.arc(x + 20, y - 34, 24, 0, 6.29); ctx.arc(x, y - 56, 28, 0, 6.29); ctx.fill();
    ctx.fillStyle = sh > 1 ? '#6fae4e' : '#5d9a44';
    ctx.beginPath(); ctx.arc(x - 10, y - 62, 18, 0, 6.29); ctx.arc(x + 14, y - 58, 16, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#8a5a2b';
    ctx.beginPath(); ctx.arc(x - 16, y - 30, 2.5, 0, 6.29); ctx.arc(x + 12, y - 24, 2.5, 0, 6.29); ctx.arc(x + 2, y - 44, 2.5, 0, 6.29); ctx.fill();
  } else if (r.kind === 'rock') {
    ctx.fillStyle = '#8d949c';
    ctx.beginPath(); ctx.moveTo(x - 28, y + 10); ctx.lineTo(x - 16, y - 22); ctx.lineTo(x + 12, y - 28); ctx.lineTo(x + 30, y + 10); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#c3c8cd';
    ctx.beginPath(); ctx.moveTo(x - 16, y - 22); ctx.lineTo(x + 12, y - 28); ctx.lineTo(x + 5, y - 6); ctx.lineTo(x - 10, y - 4); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#6e747b';
    ctx.beginPath(); ctx.moveTo(x - 28, y + 10); ctx.lineTo(x - 10, y - 4); ctx.lineTo(x + 5, y - 6); ctx.lineTo(x + 12, y + 10); ctx.closePath(); ctx.fill();
  } else if (r.kind === 'bush') {
    ctx.fillStyle = '#2f7d32';
    ctx.beginPath(); ctx.arc(x - 15, y, 17, 0, 6.29); ctx.arc(x + 15, y, 17, 0, 6.29); ctx.arc(x, y - 15, 19, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#3a9a3e';
    ctx.beginPath(); ctx.arc(x - 6, y - 16, 12, 0, 6.29); ctx.arc(x + 10, y - 8, 10, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#ff5a5a';
    [[-12, -5], [10, -12], [15, 2], [-2, 5], [2, -14], [-16, 4]].forEach(function (p) {
      ctx.beginPath(); ctx.arc(x + p[0], y + p[1], 4.5, 0, 6.29); ctx.fill();
    });
  } else if (r.kind === 'fiber') {
    ctx.strokeStyle = '#e0c95e'; ctx.lineWidth = 3.5;
    for (var i = -2; i <= 2; i++) {
      ctx.beginPath(); ctx.moveTo(x + i * 7, y + 10); ctx.quadraticCurveTo(x + i * 9, y - 14, x + i * 13, y - 32); ctx.stroke();
    }
    ctx.fillStyle = '#f5e08a';
    ctx.beginPath(); ctx.arc(x - 22, y - 30, 3, 0, 6.29); ctx.arc(x + 24, y - 28, 3, 0, 6.29); ctx.fill();
  }
  if (r.hp < r.maxHp) {
    var barY = (r.kind === 'pine' || r.kind === 'oak') ? -134 : -44;
    ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(x - 22, y + barY, 44, 7);
    ctx.fillStyle = '#ffd166'; ctx.fillRect(x - 22, y + barY, 44 * (r.hp / r.maxHp), 7);
  }
}

// ---------- structures ----------
function drawStructure(s, camX, camY) {
  var x = s.x - camX, y = s.y - camY;
  if (x < -130 || x > W + 130 || y < -130 || y > H + 130) return;
  if (s.kind === 'fire') {
    ctx.fillStyle = 'rgba(0,0,0,.28)';
    ctx.beginPath(); ctx.ellipse(x, y + 14, 30, 8, 0, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#7a7a7a';
    ctx.beginPath(); ctx.arc(x - 16, y + 6, 8, 0, 6.29); ctx.arc(x + 16, y + 6, 8, 0, 6.29); ctx.arc(x, y + 11, 8, 0, 6.29); ctx.fill();
    ctx.strokeStyle = '#6b4423'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(x - 21, y + 2); ctx.lineTo(x + 21, y - 7); ctx.moveTo(x + 21, y + 2); ctx.lineTo(x - 21, y - 7); ctx.stroke();
    var fl = 12 + Math.sin(performance.now() / 130) * 5;
    ctx.fillStyle = '#ff7a1a';
    ctx.beginPath(); ctx.moveTo(x, y - 40 - fl); ctx.quadraticCurveTo(x + 14, y - 14, x + 6, y); ctx.quadraticCurveTo(x - 9, y - 7, x - 12, y - 2); ctx.quadraticCurveTo(x - 14, y - 18, x, y - 40 - fl); ctx.fill();
    ctx.fillStyle = '#ffd166';
    ctx.beginPath(); ctx.moveTo(x, y - 28 - fl * 0.6); ctx.quadraticCurveTo(x + 8, y - 9, x, y); ctx.quadraticCurveTo(x - 8, y - 9, x, y - 28 - fl * 0.6); ctx.fill();
    drawWorldLabel('🔥 Campfire', x, y - 58 - fl * 0.4, 13, '#ffe9a8');
  } else if (s.kind === 'shelter') {
    ctx.fillStyle = 'rgba(0,0,0,.28)';
    ctx.beginPath(); ctx.ellipse(x, y + 20, 52, 9, 0, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#8a5a2b';
    ctx.beginPath(); ctx.moveTo(x - 54, y + 18); ctx.lineTo(x, y - 50); ctx.lineTo(x + 54, y + 18); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#a9743c';
    ctx.beginPath(); ctx.moveTo(x - 36, y + 18); ctx.lineTo(x, y - 28); ctx.lineTo(x + 36, y + 18); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#5d9a44';
    ctx.beginPath(); ctx.moveTo(x - 54, y + 18); ctx.lineTo(x, y - 50); ctx.lineTo(x - 20, y - 8); ctx.lineTo(x - 40, y + 18); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#3a2410'; ctx.fillRect(x - 13, y - 6, 26, 24);
    drawWorldLabel('🛖 Shelter', x, y - 62, 13, '#ffe9a8');
  } else if (s.kind === 'bench') {
    ctx.fillStyle = 'rgba(0,0,0,.28)';
    ctx.beginPath(); ctx.ellipse(x, y + 22, 36, 7, 0, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#6b4423'; ctx.fillRect(x - 36, y - 8, 72, 12);
    ctx.fillRect(x - 31, y + 4, 8, 20); ctx.fillRect(x + 23, y + 4, 8, 20);
    ctx.fillStyle = '#c9a86a'; ctx.fillRect(x - 22, y - 24, 44, 14);
    ctx.fillStyle = '#8d949c'; ctx.fillRect(x - 6, y - 30, 12, 6);
    drawWorldLabel('⚒️ Workbench', x, y - 40, 13, '#ffe9a8');
  }
}

// ---------- survivor (bigger, clearer) ----------
function drawSurvivor(camX, camY) {
  var x = S.px - camX, y = S.py - camY;
  var bob = S.moving ? Math.sin(S.walkPhase) * 2.5 : 0;
  ctx.fillStyle = 'rgba(0,0,0,.32)';
  ctx.beginPath(); ctx.ellipse(x, y + 22, 22, 7, 0, 0, 6.29); ctx.fill();
  // Cloak body (scaled up ~1.45x).
  ctx.fillStyle = '#c96f2e';
  ctx.beginPath(); ctx.moveTo(x, y - 38 + bob); ctx.lineTo(x - 19, y + 20); ctx.lineTo(x + 19, y + 20); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#a85420';
  ctx.beginPath(); ctx.moveTo(x, y - 38 + bob); ctx.lineTo(x - 6, y + 20); ctx.lineTo(x + 8, y + 20); ctx.closePath(); ctx.fill();
  // Satchel on the back.
  ctx.fillStyle = '#7a4a21';
  ctx.beginPath(); ctx.arc(x - 14 * S.face, y - 8 + bob, 7, 0, 6.29); ctx.fill();
  // Head + hood.
  ctx.fillStyle = '#f2c89b'; ctx.beginPath(); ctx.arc(x, y - 40 + bob, 13, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#8a4b1d';
  ctx.beginPath(); ctx.arc(x, y - 43 + bob, 14, Math.PI, 0); ctx.fill();
  ctx.fillRect(x - 14, y - 46 + bob, 28, 5);
  // Eyes.
  ctx.fillStyle = '#2a1a05';
  ctx.beginPath(); ctx.arc(x - 4, y - 40 + bob, 1.8, 0, 6.29); ctx.arc(x + 4, y - 40 + bob, 1.8, 0, 6.29); ctx.fill();
  // Held tool.
  if (S.gear.spear || S.gear.axe) {
    ctx.strokeStyle = '#6b4423'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(x + 17 * S.face, y - 8 + bob); ctx.lineTo(x + 30 * S.face, y - 34 + bob); ctx.stroke();
    ctx.fillStyle = S.gear.spear ? '#dfe6ec' : '#9aa0a6';
    if (S.gear.spear) {
      ctx.beginPath(); ctx.moveTo(x + 30 * S.face, y - 42 + bob); ctx.lineTo(x + 38 * S.face, y - 26 + bob); ctx.lineTo(x + 25 * S.face, y - 28 + bob); ctx.closePath(); ctx.fill();
    } else { ctx.beginPath(); ctx.arc(x + 30 * S.face, y - 34 + bob, 8, 0, 6.29); ctx.fill(); }
  }
  // Torch glow in hand at night.
  if (S.gear.torch && isNight()) {
    ctx.fillStyle = 'rgba(255,200,90,.9)';
    ctx.beginPath(); ctx.arc(x + 26 * S.face, y - 30 + bob, 4, 0, 6.29); ctx.fill();
  }
  drawWorldLabel('YOU', x, y - 62 + bob, 15, '#ffffff');
}

// ---------- animals (bigger, labelled) ----------
function drawAnimal(a, camX, camY) {
  var x = a.x - camX, y = a.y - camY;
  if (x < -70 || x > W + 70 || y < -70 || y > H + 70) return;
  ctx.fillStyle = 'rgba(0,0,0,.28)';
  if (a.kind === 'deer') {
    ctx.beginPath(); ctx.ellipse(x, y + 14, 30, 7, 0, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#a9805a';
    ctx.beginPath(); ctx.ellipse(x, y, 29, 16, 0, 0, 6.29); ctx.fill();
    ctx.beginPath(); ctx.arc(x + 25, y - 16, 11, 0, 6.29); ctx.fill();
    ctx.strokeStyle = '#7a5a34'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(x + 22, y - 24); ctx.lineTo(x + 16, y - 38); ctx.moveTo(x + 28, y - 24); ctx.lineTo(x + 34, y - 38); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x + 4, y - 3, 4, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#2a1a05'; ctx.beginPath(); ctx.arc(x + 29, y - 18, 2, 0, 6.29); ctx.fill();
    drawWorldLabel('🦌 Deer', x, y - 46, 14, '#ffffff');
  } else {
    ctx.beginPath(); ctx.ellipse(x, y + 10, 18, 5, 0, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#cbb59a';
    ctx.beginPath(); ctx.ellipse(x, y, 16, 11, 0, 0, 6.29); ctx.fill();
    ctx.beginPath(); ctx.arc(x + 13, y - 7, 8, 0, 6.29); ctx.fill();
    ctx.fillRect(x + 7, y - 24, 4, 13); ctx.fillRect(x + 13, y - 24, 4, 13);
    ctx.fillStyle = '#2a1a05'; ctx.beginPath(); ctx.arc(x + 16, y - 9, 1.8, 0, 6.29); ctx.fill();
    drawWorldLabel('🐇 Rabbit', x, y - 32, 14, '#ffffff');
  }
}

// ---------- wolf: bigger, glowing eyes at night ----------
function drawWolfWithGlowingEyes(w, camX, camY) {
  var x = w.x - camX, y = w.y - camY;
  if (x < -70 || x > W + 70 || y < -70 || y > H + 70) return;
  var dir = S.px > w.x ? 1 : -1;
  ctx.fillStyle = 'rgba(0,0,0,.32)';
  ctx.beginPath(); ctx.ellipse(x, y + 16, 26, 7, 0, 0, 6.29); ctx.fill();
  ctx.fillStyle = w.flash > 0 ? '#ff9a9a' : '#5a5f6b';
  ctx.beginPath(); ctx.ellipse(x, y, 31, 17, 0, 0, 6.29); ctx.fill();
  ctx.beginPath(); ctx.arc(x + 28 * dir, y - 11, 12, 0, 6.29); ctx.fill();
  ctx.beginPath(); ctx.moveTo(x + 20 * dir, y - 20); ctx.lineTo(x + 24 * dir, y - 32); ctx.lineTo(x + 29 * dir, y - 20); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#5a5f6b'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(x - 28, y - 2); ctx.quadraticCurveTo(x - 44, y - 14, x - 42, y - 28); ctx.stroke();
  // Eyes: glowing yellow at night, red by day — visible across the screen.
  var eyeY = y - 13, eyeX = x + 31 * dir;
  if (isNight()) {
    var eg = ctx.createRadialGradient(eyeX, eyeY, 1, eyeX, eyeY, 12);
    eg.addColorStop(0, 'rgba(255,224,102,.95)'); eg.addColorStop(1, 'rgba(255,224,102,0)');
    ctx.fillStyle = eg; ctx.beginPath(); ctx.arc(eyeX, eyeY, 12, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#ffe066';
    ctx.beginPath(); ctx.arc(eyeX - 3, eyeY, 3.2, 0, 6.29); ctx.arc(eyeX + 4, eyeY, 3.2, 0, 6.29); ctx.fill();
  } else {
    ctx.fillStyle = '#ff3b30';
    ctx.beginPath(); ctx.arc(eyeX - 3, eyeY, 3, 0, 6.29); ctx.arc(eyeX + 4, eyeY, 3, 0, 6.29); ctx.fill();
  }
  drawWorldLabel('🐺 WOLF', x, y - 40, 14, '#ffb3b3');
  ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(x - 26, y - 54, 52, 6);
  ctx.fillStyle = '#e5484d'; ctx.fillRect(x - 26, y - 54, 52 * (w.hp / w.maxHp), 6);
}
