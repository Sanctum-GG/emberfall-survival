// EMBERFALL — Survive the Wilds: util.js
// Shared helpers: seeded random, math, DOM lookup, URL params, sound.
// Loaded first. Classic scripts share one global scope, so the top-level
// names declared here are visible to world.js, actions.js, render.js and
// main.js. No network use anywhere.
'use strict';

// ---------- canvas + world size (main.js fitCanvas rewrites W/H) ----------
var W = 1280, H = 720, WORLD_W = 2400, WORLD_H = 1600;

// ---------- seeded random (deterministic world, stable screenshots) ----------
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
function randomBetween(a, b) { return a + rng() * (b - a); }
function randomInteger(a, b) { return Math.floor(randomBetween(a, b + 1)); }
function pickRandom(list) { return list[Math.floor(rng() * list.length)]; }

// ---------- math ----------
function clampValue(v, a, b) { return v < a ? a : v > b ? b : v; }
function distanceBetween(ax, ay, bx, by) {
  var dx = ax - bx, dy = ay - by;
  return Math.sqrt(dx * dx + dy * dy);
}

// ---------- DOM + URL ----------
function getElement(id) { return document.getElementById(id); }
var urlParams = new URLSearchParams(location.search);
var SHOT = urlParams.get('shot') || '';
var SELFTEST = urlParams.get('selftest') === '1';

// ---------- sound (synthesized WebAudio, offline, toggleable) ----------
var soundOn = true, audioCtx = null;
function playTone(freq, dur, type, vol) {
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
function playSoundEffect(name) {
  if (name === 'chop') playTone(180, 0.09, 'square', 0.06);
  else if (name === 'pickup') { playTone(660, 0.08, 'sine', 0.07); setTimeout(function () { playTone(880, 0.1, 'sine', 0.07); }, 70); }
  else if (name === 'hit') playTone(120, 0.12, 'sawtooth', 0.09);
  else if (name === 'hurt') playTone(90, 0.25, 'sawtooth', 0.1);
  else if (name === 'build') { playTone(440, 0.1, 'triangle', 0.08); setTimeout(function () { playTone(554, 0.12, 'triangle', 0.08); }, 90); }
  else if (name === 'craft') { playTone(523, 0.09, 'triangle', 0.08); setTimeout(function () { playTone(784, 0.14, 'triangle', 0.08); }, 100); }
  else if (name === 'eat') playTone(500, 0.08, 'sine', 0.06);
  else if (name === 'win') { [523, 659, 784, 1046].forEach(function (f, i) { setTimeout(function () { playTone(f, 0.25, 'triangle', 0.09); }, i * 160); }); }
  else if (name === 'lose') { [400, 300, 200, 120].forEach(function (f, i) { setTimeout(function () { playTone(f, 0.3, 'sawtooth', 0.07); }, i * 200); }); }
}
