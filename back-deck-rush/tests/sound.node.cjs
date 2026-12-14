/* Standalone tests for src/sound.js — run with: node tests/sound.node.cjs
 * Loads the module as a classic script inside a vm sandbox with a strict mock
 * Web Audio API (rejects NaN/Infinity, non-positive exponential targets,
 * negative times) and fake timers, then drives the scheduler through every
 * shift, rush, pause/resume/stop and every SFX. */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const SRC = fs.readFileSync(path.join(__dirname, '..', 'src', 'sound.js'), 'utf8');

function makeMock(opts = {}) {
  const stats = { contexts: 0, nodes: 0, starts: 0, errors: [], resumes: 0 };
  function check(cond, msg) {
    if (!cond) {
      stats.errors.push(msg);
      throw new TypeError(msg);
    }
  }
  function finite(v, what) {
    check(typeof v === 'number' && Number.isFinite(v), what + ' not finite: ' + v);
  }
  class Param {
    constructor(v) { this._v = v; }
    get value() { return this._v; }
    set value(v) { finite(v, 'param.value'); this._v = v; }
    setValueAtTime(v, t) { finite(v, 'setValueAtTime v'); finite(t, 'setValueAtTime t'); check(t >= 0, 'neg time'); return this; }
    linearRampToValueAtTime(v, t) { finite(v, 'linRamp v'); finite(t, 'linRamp t'); return this; }
    exponentialRampToValueAtTime(v, t) { finite(v, 'expRamp v'); finite(t, 'expRamp t'); check(v > 0, 'expRamp to <= 0'); return this; }
    setTargetAtTime(v, t, tau) { finite(v, 'target v'); finite(t, 'target t'); finite(tau, 'tau'); check(tau > 0, 'tau<=0'); return this; }
    cancelScheduledValues(t) { finite(t, 'cancel t'); return this; }
  }
  class Node {
    constructor(ctx, params = []) {
      stats.nodes++;
      this.context = ctx;
      for (const p of params) this[p] = new Param(p === 'gain' ? 1 : 0);
      this._started = false;
      this._stopped = false;
    }
    connect(dest) { check(dest && (dest instanceof Node || dest instanceof Param), 'bad connect target'); return dest; }
    disconnect() {}
    start(t = 0) { finite(t, 'start t'); check(!this._started, 'double start'); this._started = true; stats.starts++; }
    stop(t = 0) { finite(t, 'stop t'); check(this._started, 'stop before start'); this._stopped = true; }
  }
  class Ctx {
    constructor() {
      if (opts.throwOnCreate) throw new Error('blocked');
      stats.contexts++;
      this.currentTime = 0;
      this.sampleRate = 8000;
      this.state = opts.startState || 'suspended';
      this.destination = new Node(this);
    }
    resume() { stats.resumes++; this.state = 'running'; return Promise.resolve(); }
    createGain() { return new Node(this, ['gain']); }
    createOscillator() { const n = new Node(this, ['frequency', 'detune']); n.type = 'sine'; n.setPeriodicWave = () => {}; return n; }
    createBiquadFilter() { return new Node(this, ['frequency', 'Q', 'gain']); }
    createDelay() { return new Node(this, ['delayTime']); }
    createStereoPanner() { return new Node(this, ['pan']); }
    createDynamicsCompressor() { return new Node(this, ['threshold', 'knee', 'ratio', 'attack', 'release']); }
    createConvolver() { return new Node(this); }
    createBufferSource() { return new Node(this, ['playbackRate']); }
    createPeriodicWave() { return {}; }
    createBuffer(ch, len) {
      check(len > 0, 'empty buffer');
      const data = Array.from({ length: ch }, () => new Float32Array(len));
      return { getChannelData: (i) => data[i], length: len, numberOfChannels: ch };
    }
  }
  const timers = new Map();
  let nextId = 1;
  const sandbox = {
    console,
    Math, Object, Array, Float32Array, Promise, Number, Error, TypeError,
    setInterval: (fn, ms) => { const id = nextId++; timers.set(id, fn); return id; },
    clearInterval: (id) => { timers.delete(id); },
  };
  if (!opts.noAudio) sandbox.AudioContext = Ctx;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(SRC, sandbox, { filename: 'sound.js' });
  return { sandbox, stats, timers, Ctx };
}

function advance(m, snd, seconds, step = 0.03) {
  const ctx = snd._ctx;
  for (let t = 0; t < seconds; t += step) {
    ctx.currentTime += step;
    for (const fn of [...m.timers.values()]) fn();
  }
}

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test('defines a single global class; constructor is silent', () => {
  const m = makeMock();
  assert.strictEqual(typeof m.sandbox.GoatSound, 'function');
  const s = new m.sandbox.GoatSound();
  s.play(1); s.setRush(true); s.fx('click'); s.pause(); s.resume(); s.stop();
  assert.strictEqual(m.stats.contexts, 0, 'no AudioContext before unlock');
  assert.strictEqual(m.timers.size, 0, 'no scheduler before unlock');
});

test('no Web Audio at all: every method is a safe no-op', async () => {
  const m = makeMock({ noAudio: true });
  const s = new m.sandbox.GoatSound();
  assert.strictEqual(await s.unlock(), false);
  s.play(2); s.setMusic(false); s.setMusic(true); s.setSfx(true); s.setRush(true);
  for (const n of m.sandbox.GoatSound.FX_NAMES) s.fx(n, 3);
  s.pause(); s.resume(); s.stop(); s.setVolume(0.5);
  assert.strictEqual(s.ready, false);
});

test('AudioContext constructor throwing is handled', async () => {
  const m = makeMock({ throwOnCreate: true });
  const s = new m.sandbox.GoatSound();
  assert.strictEqual(await s.unlock(), false);
  s.play(1); s.fx('serve', 2);
});

test('play before unlock starts music once unlocked', async () => {
  const m = makeMock();
  const s = new m.sandbox.GoatSound();
  s.play(3);
  assert.strictEqual(await s.unlock(), true);
  assert.strictEqual(m.stats.contexts, 1);
  assert.strictEqual(m.timers.size, 1, 'scheduler running');
  const before = m.stats.starts;
  advance(m, s, 3);
  assert.ok(m.stats.starts - before > 50, 'music notes scheduled');
  await s.unlock(); // idempotent
  assert.strictEqual(m.stats.contexts, 1);
  assert.strictEqual(m.timers.size, 1);
});

test('every shift plays several minutes with and without rush, no invalid automation', async () => {
  for (let shift = 1; shift <= 4; shift++) {
    const m = makeMock();
    const s = new m.sandbox.GoatSound();
    await s.unlock();
    s.play(shift);
    advance(m, s, 60);
    s.setRush(true);
    advance(m, s, 10);
    s.setRush(false);
    advance(m, s, 120);
    assert.deepStrictEqual(m.stats.errors, [], 'shift ' + shift);
    assert.ok(s._section >= 3, 'song form advances through sections (shift ' + shift + ')');
  }
});

test('changing shift while playing switches at a bar line, keeps one scheduler', async () => {
  const m = makeMock();
  const s = new m.sandbox.GoatSound();
  await s.unlock();
  s.play(1);
  advance(m, s, 2);
  s.play(4);
  assert.strictEqual(m.timers.size, 1);
  advance(m, s, 4);
  assert.strictEqual(s._style.name, 'Encore');
  assert.strictEqual(s.shift, 4);
});

test('pause stops scheduling music but SFX still play; resume continues', async () => {
  const m = makeMock();
  const s = new m.sandbox.GoatSound();
  await s.unlock();
  s.play(2);
  advance(m, s, 2);
  s.pause();
  assert.strictEqual(m.timers.size, 0, 'scheduler cleared on pause');
  const bar = s._bar;
  const n0 = m.stats.starts;
  advance(m, s, 3);
  assert.strictEqual(m.stats.starts, n0, 'no music while paused');
  s.fx('click');
  assert.ok(m.stats.starts > n0, 'UI sounds still play while paused');
  s.resume();
  assert.strictEqual(m.timers.size, 1);
  assert.strictEqual(s._bar, bar, 'resumes from same position');
});

test('stop clears the scheduler; play restarts from the top', async () => {
  const m = makeMock();
  const s = new m.sandbox.GoatSound();
  await s.unlock();
  s.play(3);
  advance(m, s, 8);
  s.stop();
  assert.strictEqual(m.timers.size, 0);
  const n0 = m.stats.starts;
  advance(m, s, 2);
  assert.strictEqual(m.stats.starts, n0);
  s.play(3);
  assert.strictEqual(m.timers.size, 1);
  assert.strictEqual(s._section, 0);
});

test('setMusic(false) halts scheduler, setMusic(true) resumes wanted music', async () => {
  const m = makeMock();
  const s = new m.sandbox.GoatSound();
  await s.unlock();
  s.play(1);
  s.setMusic(false);
  assert.strictEqual(m.timers.size, 0);
  s.play(2); // remembered while muted
  assert.strictEqual(m.timers.size, 0);
  s.setMusic(true);
  assert.strictEqual(m.timers.size, 1);
  assert.strictEqual(s.shift, 2);
});

test('setSfx(false) silences fx; all fx names valid incl. streaks', async () => {
  const m = makeMock();
  const s = new m.sandbox.GoatSound();
  await s.unlock();
  s.setSfx(false);
  const n0 = m.stats.nodes;
  s.fx('win');
  assert.strictEqual(m.stats.nodes, n0);
  s.setSfx(true);
  let t = 0;
  for (const name of ['click', 'start', 'pick', 'serve', 'miss', 'wrong', 'rush', 'tick', 'win', 'lose', 'star']) {
    for (const n of [undefined, 0, 1, 2, 3, 5, 10, 99, -4, NaN, 'x']) {
      s._ctx.currentTime = (t += 0.05);
      s.fx(name, n);
    }
  }
  s.fx('not-a-sound');
  assert.deepStrictEqual(m.stats.errors, []);
});

test('rapid duplicate fx are de-duplicated', async () => {
  const m = makeMock();
  const s = new m.sandbox.GoatSound();
  await s.unlock();
  s.fx('pick');
  const n0 = m.stats.nodes;
  s.fx('pick');
  assert.strictEqual(m.stats.nodes, n0);
});

test('throttled background tab does not cause a burst of catch-up notes', async () => {
  const m = makeMock();
  const s = new m.sandbox.GoatSound();
  await s.unlock();
  s.play(4);
  advance(m, s, 1);
  s._ctx.currentTime += 30; // tab hidden for 30 s
  const n0 = m.stats.starts;
  for (const fn of m.timers.values()) fn();
  assert.ok(m.stats.starts - n0 < 60, 'no burst: ' + (m.stats.starts - n0));
});

(async () => {
  let fail = 0;
  for (const [name, fn] of tests) {
    try {
      await fn();
      console.log('ok   - ' + name);
    } catch (e) {
      fail++;
      console.log('FAIL - ' + name + '\n       ' + (e && e.stack || e));
    }
  }
  console.log(`\n${tests.length - fail}/${tests.length} passed`);
  process.exit(fail ? 1 : 0);
})();
