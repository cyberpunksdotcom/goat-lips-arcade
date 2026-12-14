/*
 * Goat Lips: Back Deck Rush — procedural music + sound effects.
 *
 * Pure Web Audio API. No network, no libraries, no files. Load with a classic
 * <script src="src/sound.js"></script>; it defines one global: GoatSound.
 *
 *   const sound = new GoatSound();      // silent, creates nothing yet
 *   sound.unlock();                     // call from a user gesture (tap/click/key)
 *   sound.play(1);                      // shift 1..4 music loop
 *   sound.setRush(true);                // ~8 s musical rush (more energy)
 *   sound.fx('serve', streak);          // one-shot SFX
 *
 * All original music: a small Gulf Coast blues/funk "band" generated in real
 * time from hand-written hooks, licks, grooves and chord forms.
 *
 *   Shift 1 "Open Mic"  — E, lazy brushed shuffle, walking bass, electric piano
 *   Shift 2 "Pub Jam"   — A, barroom shuffle, boogie bass, organ stabs
 *   Shift 3 "Headliner" — G, swung 16th funk, popping bass, clav + horns
 *   Shift 4 "Encore"    — C, driving funk-boogie, everything on
 *
 * Every public method is safe to call at any time, in any order, and never
 * throws — including when Web Audio is missing or blocked.
 */
(function (root) {
  'use strict';

  // ---------------------------------------------------------------- constants
  var LOOKAHEAD = 0.14; // seconds of music scheduled ahead of the clock
  var TICK_MS = 30; // scheduler wake-up interval
  var MUSIC_LEVEL = 0.5; // music bus level (gentle bed under SFX)
  var SFX_LEVEL = 0.8; // sfx bus level
  var MAX_SFX_VOICES = 48;
  var PENT = [0, 2, 4, 7, 9]; // major pentatonic: sunny + twangy

  function mtof(m) {
    return 440 * Math.pow(2, (m - 69) / 12);
  }
  // pentatonic degree -> semitones (0=root, 5=octave, negative = below)
  function pent(d) {
    var o = Math.floor(d / 5);
    return PENT[d - o * 5] + 12 * o;
  }
  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }
  function mulberry32(a) {
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  // drum pattern string: '.' rest, '1'..'9' velocity
  function P(s) {
    var out = [];
    for (var i = 0; i < s.length; i++) {
      var ch = s.charAt(i);
      out.push(ch === '.' ? 0 : Number(ch) / 9);
    }
    return out;
  }
  function fold(n, lo, hi) {
    while (n < lo) n += 12;
    while (n > hi) n -= 12;
    return n;
  }
  // chord root offset -> nearest transposition for melody (-6..+6)
  function near(off) {
    off = ((off % 12) + 12) % 12;
    return off > 6 ? off - 12 : off;
  }

  // ------------------------------------------------------------------ harmony
  var QUAL = {
    '7': [0, 4, 7, 10],
    '9': [4, 7, 10, 14],
    m7: [0, 3, 7, 10],
    '6': [0, 4, 7, 9],
  };

  // Each bar: [root offset from key, quality]
  var FORMS = {
    blues12: {
      kind: 'blues',
      bars: [[0, '7'], [0, '7'], [0, '7'], [0, '7'], [5, '7'], [5, '7'], [0, '7'], [0, '7'], [7, '7'], [5, '7'], [0, '7'], [7, '7']],
    },
    quick12: {
      kind: 'blues',
      bars: [[0, '7'], [5, '9'], [0, '7'], [0, '7'], [5, '9'], [5, '9'], [0, '7'], [9, '7'], [2, 'm7'], [7, '9'], [0, '6'], [7, '7']],
    },
    vamp8: {
      kind: 'vamp',
      bars: [[0, '9'], [0, '9'], [5, '9'], [5, '9'], [0, '9'], [0, '9'], [10, '9'], [7, '9']],
    },
    bridge8: {
      kind: 'bridge',
      bars: [[5, '9'], [5, '9'], [0, '7'], [9, 'm7'], [2, 'm7'], [2, 'm7'], [7, '9'], [7, '9']],
    },
    stop4: {
      kind: 'stop',
      bars: [[0, '7'], [0, '7'], [0, '7'], [0, '7']],
    },
  };

  // ------------------------------------------------------------------ melody
  // Motif note: [step (0..31 across two bars), pentatonic degree, length in
  // 16ths, ornament]. Ornaments: 'b' bend up a whole step, 's' slide up,
  // 'h' hammer-on from a half step below (blue third), 'v' vibrato,
  // 'd' twangy double-stop (adds the pentatonic note two above).
  var HOOKS = {
    1: [[0, 3, 2, 's'], [2, 4, 2], [4, 5, 4, 'b'], [10, 4, 2], [12, 3, 3], [16, 2, 2, 'h'], [18, 0, 8, 'v']],
    2: [[2, 0, 1], [3, 2, 1, 'h'], [4, 3, 2], [6, 4, 1], [8, 3, 2, 'd'], [11, 2, 1, 'h'], [12, 0, 3], [20, -1, 2], [22, 0, 8, 'v']],
    3: [[0, 5, 1], [2, 5, 1], [3, 4, 1], [4, 3, 2], [7, 2, 1, 'h'], [8, 3, 2], [12, 5, 1], [14, 6, 2, 'b'], [18, 5, 1], [19, 4, 1], [20, 3, 6, 'v']],
    4: [[0, 3, 2, 's'], [2, 5, 2], [4, 6, 2, 'b'], [6, 5, 2], [8, 7, 4, 'b'], [14, 6, 1], [15, 5, 1], [16, 3, 2, 'd'], [18, 4, 2], [20, 5, 8, 'v']],
  };
  var ANSWERS = [
    [[0, 7, 1], [1, 6, 1], [2, 5, 2], [4, 4, 1], [5, 3, 1], [6, 2, 1, 'h'], [7, 0, 4, 'v']],
    [[0, 3, 3, 'b'], [4, 3, 1], [6, 2, 1, 'h'], [8, 0, 2], [10, -1, 2], [12, 0, 6, 'v']],
    [[0, 3, 2, 'd'], [2, 3, 2, 'd'], [4, 4, 2, 'd'], [8, 3, 4, 'd'], [14, 2, 2, 'h'], [16, 0, 4]],
  ];
  var FILLS = [
    [[0, 0, 1], [1, 1, 1], [2, 2, 1, 'h'], [3, 3, 1], [4, 4, 2], [6, 3, 2], [8, 5, 4, 'b']],
    [[0, 5, 1], [2, 4, 1], [3, 5, 1], [4, 7, 2, 's'], [8, 5, 1], [10, 3, 1], [12, 4, 4]],
    [[0, 3, 1], [1, 3, 1], [2, 4, 2, 'b'], [4, 3, 1], [6, 2, 2, 'h']],
    [[2, 5, 1, 'd'], [4, 5, 1, 'd'], [6, 4, 2], [10, 3, 1], [12, 2, 1, 'h'], [14, 0, 2]],
    [[0, 8, 2, 'b'], [2, 7, 1], [3, 5, 1], [4, 6, 1], [5, 5, 1], [6, 3, 2], [10, 4, 1], [12, 3, 4, 'v']],
    [[4, 2, 1, 'h'], [6, 3, 1], [7, 4, 1], [8, 5, 2], [11, 4, 1], [12, 3, 1], [14, 2, 1, 'h'], [16, 0, 4, 'v']],
  ];
  var TURNS = [
    [[0, 5, 2], [2, 4, 2], [4, 3, 2], [6, 2, 1, 'h'], [7, 1, 1], [8, 0, 4], [14, -2, 2, 's']],
    [[0, 0, 1], [2, 2, 1, 'h'], [4, 3, 1], [6, 4, 1], [8, 5, 2, 'b'], [12, 3, 2], [14, -2, 2]],
  ];

  // ------------------------------------------------------------------- drums
  var DRUMS = {
    brush: {
      kick: P('5.......4.......'),
      snare: P('....5.......5...'),
      ride: P('6...4.5.6...4.5.'),
      hat: P('....3.......3...'),
      open: null,
      brush: true,
      tamb: P('5...4...5...4...'),
    },
    shuffle: {
      kick: P('7.......6.....4.'),
      snare: P('....7.......7.2.'),
      ride: null,
      hat: P('5.3.5.3.5.3.5.3.'),
      open: null,
      tamb: P('6.4.6.4.6.4.6.4.'),
    },
    funk: {
      kick: P('8..5..6...7..4..'),
      snare: P('....8..2.2..8..2'),
      ride: null,
      hat: P('6252625262526.52'),
      open: P('.............5..'),
      tamb: P('5343534353435343'),
    },
    drive: {
      kick: P('8.4...6.8.4...5.'),
      snare: P('....8.......8.3.'),
      ride: null,
      hat: P('6.4.6...6.4.6...'),
      open: P('......4.......4.'),
      tamb: P('5343534353435343'),
    },
  };

  // ------------------------------------------------------------------ shifts
  var SHIFTS = {
    1: { name: 'Open Mic', bpm: 86, key: 40, s8: 0.64, s16: 0.5, drums: 'brush', bass: 'walk', keys: 'ep', horns: false, density: 0.4, order: ['blues12', 'quick12', 'blues12', 'bridge8'] },
    2: { name: 'Pub Jam', bpm: 98, key: 45, s8: 0.62, s16: 0.5, drums: 'shuffle', bass: 'boogie', keys: 'organ', horns: false, density: 0.5, order: ['blues12', 'stop4', 'blues12', 'bridge8', 'quick12'] },
    3: { name: 'Headliner', bpm: 104, key: 43, s8: 0.5, s16: 0.57, drums: 'funk', bass: 'funk', keys: 'clav', horns: true, density: 0.55, order: ['vamp8', 'vamp8', 'blues12', 'bridge8', 'vamp8', 'stop4'] },
    4: { name: 'Encore', bpm: 116, key: 36, s8: 0.5, s16: 0.55, drums: 'drive', bass: 'funk', keys: 'drive', horns: true, density: 0.62, order: ['vamp8', 'blues12', 'stop4', 'bridge8', 'quick12', 'vamp8'] },
  };

  var WALKS = [[0, 4, 7, 9], [0, 2, 4, 7], [0, 7, 10, 9], [12, 10, 9, 7], [0, 4, 5, 6], [0, 12, 10, 7]];
  var BOOGIES = [[0, 4, 7, 9, 10, 9, 7, 4], [0, 0, 4, 4, 7, 7, 9, 7], [0, 7, 9, 7, 10, 9, 7, 5]];
  // [step, semitone, length, velocity, pop]
  var FUNKS = [
    [[0, 0, 2, 1], [3, 0, 1, 0.55], [6, 12, 1, 0.8, 1], [7, 10, 1, 0.65], [10, 0, 2, 0.9], [13, 7, 1, 0.7], [14, 10, 1, 0.6], [15, 12, 1, 0.75, 1]],
    [[0, 0, 3, 1], [4, 0, 1, 0.5], [6, 7, 2, 0.8], [8, 10, 1, 0.7], [10, 12, 1, 0.85, 1], [11, 10, 1, 0.6], [12, 7, 2, 0.8], [14, 5, 1, 0.6], [15, 4, 1, 0.7]],
    [[0, 0, 1, 1], [2, 0, 1, 0.6], [3, 12, 1, 0.8, 1], [5, 0, 1, 0.7], [8, 7, 2, 0.9], [11, 10, 1, 0.7], [12, 0, 2, 0.9], [14, 3, 1, 0.6], [15, 4, 1, 0.8]],
  ];
  var CLAVS = ['..x..x.x..x..x.x', 'x..x..x...x.x...', '..x.x..x..x...x.'];

  // ================================================================== class
  function GoatSoundImpl() {
    this._ctx = null;
    this._unavailable = false;
    this._unlocked = false;
    this._musicOn = true;
    this._sfxOn = true;
    this._volume = 1;
    this._shift = 1;
    this._want = false;
    this._paused = false;
    this._rush = false;
    this._running = false;
    this._timer = null;
    this._needsReset = true;
    this._pending = 0;
    this._lastFx = {};
    this._sfxVoices = 0;
    this._pickIx = 0;
    this._rand = mulberry32((Math.random() * 1e9) | 0);
    this._tempoMul = 1;
    this._style = SHIFTS[1];
  }

  var G = GoatSoundImpl.prototype;

  // ------------------------------------------------------------- public API
  G.unlock = function () {
    var self = this;
    try {
      if (this._unavailable) return Promise.resolve(false);
      if (!this._ctx) {
        var AC = root.AudioContext || root.webkitAudioContext;
        if (!AC) {
          this._unavailable = true;
          return Promise.resolve(false);
        }
        try {
          this._ctx = new AC({ latencyHint: 'interactive' });
        } catch (e) {
          this._ctx = new AC();
        }
        this._build();
      }
      var ctx = this._ctx;
      if (ctx.state === 'closed') return Promise.resolve(false);
      this._unlocked = true;
      // iOS: a silent buffer played inside the gesture unblocks output.
      try {
        var b = ctx.createBufferSource();
        b.buffer = ctx.createBuffer(1, 1, ctx.sampleRate);
        b.connect(ctx.destination);
        b.start(0);
      } catch (e) { /* ignore */ }
      var p = null;
      if (ctx.state !== 'running' && ctx.resume) p = ctx.resume();
      this._sync();
      return Promise.resolve(p).then(
        function () {
          self._sync();
          return !!self._ctx && self._ctx.state === 'running';
        },
        function () {
          return false;
        }
      );
    } catch (e) {
      this._safeFail(e);
      return Promise.resolve(false);
    }
  };

  G.setMusic = function (on) {
    try {
      this._musicOn = !!on;
      this._sync();
    } catch (e) {
      this._safeFail(e);
    }
  };

  G.setSfx = function (on) {
    this._sfxOn = !!on;
  };

  /** Optional master volume 0..1 (music + sfx). */
  G.setVolume = function (v) {
    try {
      this._volume = clamp(Number(v) || 0, 0, 1);
      if (this._out) this._ramp(this._out.gain, this._volume * 0.9, 0.05);
    } catch (e) {
      this._safeFail(e);
    }
  };

  G.play = function (shift) {
    try {
      var n = clamp(Math.round(Number(shift)) || 1, 1, 4);
      var wasOn = this._running;
      this._want = true;
      this._paused = false;
      if (wasOn) {
        if (n !== this._shift) {
          this._shift = n;
          this._pending = n; // switch at the next bar line, in time
        }
      } else {
        if (n !== this._shift) this._needsReset = true;
        this._shift = n;
        this._pending = 0;
      }
      this._sync();
    } catch (e) {
      this._safeFail(e);
    }
  };

  G.setRush = function (on) {
    try {
      on = !!on;
      if (on === this._rush) return;
      this._rush = on;
      if (this._ctx && this._tone) {
        this._ramp(this._tone.frequency, on ? 11000 : 7200, 0.3);
        this._ramp(this._mBoost.gain, on ? 1.12 : 1, 0.3);
      }
    } catch (e) {
      this._safeFail(e);
    }
  };

  G.pause = function () {
    try {
      this._paused = true;
      this._sync();
    } catch (e) {
      this._safeFail(e);
    }
  };

  G.resume = function () {
    try {
      this._paused = false;
      if (this._ctx && this._unlocked && this._ctx.state === 'suspended' && this._ctx.resume) {
        this._ctx.resume().catch(function () {});
      }
      this._sync();
    } catch (e) {
      this._safeFail(e);
    }
  };

  G.stop = function () {
    try {
      this._want = false;
      this._paused = false;
      this._needsReset = true;
      this._pending = 0;
      this._sync();
    } catch (e) {
      this._safeFail(e);
    }
  };

  G.fx = function (name, num) {
    try {
      if (!this._sfxOn || !this._ctx || !this._unlocked) return;
      var ctx = this._ctx;
      if (ctx.state === 'closed') return;
      if (ctx.state === 'suspended' && ctx.resume) ctx.resume().catch(function () {});
      var fn = FX[name];
      if (!fn) return;
      var now = ctx.currentTime;
      var last = this._lastFx[name];
      if (last !== undefined && now - last < 0.035 && now >= last) return; // de-dupe
      this._lastFx[name] = now;
      if (this._sfxVoices > MAX_SFX_VOICES) return;
      fn.call(this, now + 0.01, num);
    } catch (e) {
      this._safeFail(e);
    }
  };

  // Read-only conveniences (no UI).
  Object.defineProperty(G, 'ready', {
    get: function () {
      return !!(this._ctx && this._ctx.state === 'running');
    },
  });
  Object.defineProperty(G, 'musicOn', { get: function () { return this._musicOn; } });
  Object.defineProperty(G, 'sfxOn', { get: function () { return this._sfxOn; } });
  Object.defineProperty(G, 'shift', { get: function () { return this._shift; } });
  Object.defineProperty(G, 'rush', { get: function () { return this._rush; } });

  // ------------------------------------------------------------ audio graph
  G._build = function () {
    var c = this._ctx;
    var comp = c.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 10;
    comp.ratio.value = 4;
    comp.attack.value = 0.004;
    comp.release.value = 0.22;
    var out = c.createGain();
    out.gain.value = 0.9 * this._volume;
    comp.connect(out);
    out.connect(c.destination);
    this._comp = comp;
    this._out = out;

    // music: buses -> mIn -> duck -> boost -> tone -> vol -> comp
    this._mVol = this._g(0);
    this._tone = c.createBiquadFilter();
    this._tone.type = 'lowpass';
    this._tone.frequency.value = 7200;
    this._tone.Q.value = 0.5;
    this._mBoost = this._g(1);
    this._mDuck = this._g(1);
    this._mIn = this._g(1);
    this._mIn.connect(this._mDuck);
    this._mDuck.connect(this._mBoost);
    this._mBoost.connect(this._tone);
    this._tone.connect(this._mVol);
    this._mVol.connect(comp);

    // room reverb (generated impulse) — sunset deck ambience
    this._rev = this._g(1);
    try {
      var conv = c.createConvolver();
      conv.buffer = this._impulse(1.8, 2.6);
      var revOut = this._g(0.2);
      this._rev.connect(conv);
      conv.connect(revOut);
      revOut.connect(this._mDuck);
    } catch (e) { /* reverb optional */ }

    // slapback echo — twangy guitar
    this._echo = this._g(1);
    var dl = c.createDelay(1);
    dl.delayTime.value = 0.112;
    var fb = this._g(0.22);
    var fbf = c.createBiquadFilter();
    fbf.type = 'lowpass';
    fbf.frequency.value = 2600;
    var eOut = this._g(0.26);
    this._echo.connect(dl);
    dl.connect(fbf);
    fbf.connect(fb);
    fb.connect(dl);
    fbf.connect(eOut);
    eOut.connect(this._mDuck);

    this._drumBus = this._g(0.8);
    this._drumBus.connect(this._pan(this._mIn, 0.05));
    this._bassBus = this._g(1);
    this._bassBus.connect(this._mIn);
    this._keysBus = this._g(1);
    this._keysBus.connect(this._pan(this._mIn, -0.25));
    this._gtrBus = this._g(1);
    this._gtrBus.connect(this._pan(this._mIn, 0.22));
    this._hornBus = this._g(1);
    this._hornBus.connect(this._pan(this._mIn, -0.08));
    this._hatBus = this._g(1);
    this._hatBus.connect(this._pan(this._drumBus, 0.3));

    // sfx: straight to the compressor, with a tiny sparkle echo
    this._sIn = this._g(SFX_LEVEL);
    this._sIn.connect(comp);
    var sd = c.createDelay(1);
    sd.delayTime.value = 0.09;
    var sdg = this._g(0.18);
    this._sEcho = this._g(1);
    this._sEcho.connect(sd);
    sd.connect(sdg);
    sdg.connect(this._sIn);

    // shared noise
    var len = Math.floor(c.sampleRate * 1);
    var nb = c.createBuffer(1, len, c.sampleRate);
    var d = nb.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this._noiseBuf = nb;

    this._waves = {};
    try {
      this._waves.organ = this._wave([1, 0.75, 0.5, 0.28, 0.12, 0.22, 0, 0.1]);
      this._waves.ep = this._wave([1, 0.2, 0.05, 0.03]);
      this._waves.clav = this._wave([1, 0.25, 0.75, 0.12, 0.5, 0.06, 0.35, 0.03, 0.25, 0, 0.15]);
    } catch (e) { /* fall back to basic waves */ }
  };

  G._g = function (v) {
    var g = this._ctx.createGain();
    g.gain.value = v;
    return g;
  };
  G._pan = function (dest, p) {
    var c = this._ctx;
    if (!c.createStereoPanner) return dest;
    var pn = c.createStereoPanner();
    pn.pan.value = p;
    pn.connect(dest);
    return pn;
  };
  G._wave = function (harm) {
    var n = harm.length + 1;
    var re = new Float32Array(n);
    var im = new Float32Array(n);
    for (var i = 0; i < harm.length; i++) im[i + 1] = harm[i];
    return this._ctx.createPeriodicWave(re, im);
  };
  G._impulse = function (seconds, decay) {
    var c = this._ctx;
    var len = Math.floor(c.sampleRate * seconds);
    var buf = c.createBuffer(2, len, c.sampleRate);
    for (var ch = 0; ch < 2; ch++) {
      var d = buf.getChannelData(ch);
      for (var i = 0; i < len; i++) {
        var x = i / len;
        d[i] = (Math.random() * 2 - 1) * Math.pow(1 - x, decay) * (i < 200 ? i / 200 : 1);
      }
    }
    return buf;
  };
  G._ramp = function (param, to, tau) {
    var t = this._ctx.currentTime;
    param.cancelScheduledValues(t);
    param.setValueAtTime(param.value, t);
    param.setTargetAtTime(to, t, tau);
  };
  G._safeFail = function () {
    // Audio must never break the game. Swallow, and stop the scheduler if the
    // context itself is gone.
    try {
      if (this._ctx && this._ctx.state === 'closed') this._halt();
    } catch (e) { /* ignore */ }
  };
  G._done = function (src, nodes, sfx) {
    var self = this;
    if (sfx) this._sfxVoices++;
    src.onended = function () {
      if (sfx) self._sfxVoices = Math.max(0, self._sfxVoices - 1);
      for (var i = 0; i < nodes.length; i++) {
        try {
          nodes[i].disconnect();
        } catch (e) { /* ignore */ }
      }
    };
  };

  // -------------------------------------------------------------- scheduler
  G._sync = function () {
    var should = !!(this._ctx && this._unlocked && this._musicOn && this._want && !this._paused && this._ctx.state !== 'closed');
    if (should && !this._running) this._start();
    else if (!should && this._running) this._halt();
  };

  G._start = function () {
    var c = this._ctx;
    if (this._needsReset) this._resetSong();
    this._running = true;
    this._grid = c.currentTime + 0.08;
    this._ramp(this._mVol.gain, MUSIC_LEVEL, 0.12);
    var self = this;
    this._timer = setInterval(function () {
      self._tick();
    }, TICK_MS);
    this._tick();
  };

  G._halt = function () {
    this._running = false;
    if (this._timer !== null) clearInterval(this._timer);
    this._timer = null;
    if (this._ctx && this._mVol) {
      try {
        this._ramp(this._mVol.gain, 0, 0.03);
      } catch (e) { /* ignore */ }
    }
  };

  G._resetSong = function () {
    this._needsReset = false;
    this._pending = 0;
    this._style = SHIFTS[this._shift];
    this._rand = mulberry32((Math.random() * 1e9) | 0);
    this._section = 0;
    this._bar = 0;
    this._step = 0;
    this._newSection = true;
    this._tempoMul = 1;
    this._funkPat = FUNKS[0];
  };

  G._tick = function () {
    try {
      if (!this._running) return;
      this._scheduleUntil(this._ctx.currentTime + LOOKAHEAD);
    } catch (e) {
      this._safeFail(e);
    }
  };

  /** Schedules every step whose grid time is before `until`. */
  G._scheduleUntil = function (until) {
    var now = this._ctx.currentTime;
    // Background tabs throttle timers: never "catch up" with a burst.
    if (this._grid < now - 0.06) this._grid = now + 0.04;
    var guard = 0;
    while (this._grid < until && guard++ < 96) {
      var target = this._rush ? 1.06 : 1;
      this._tempoMul += (target - this._tempoMul) * 0.06;
      var s = 60 / (this._style.bpm * this._tempoMul) / 4;
      this._doStep(this._grid, this._step, s);
      this._grid += s;
      this._step++;
      if (this._step >= 16) {
        this._step = 0;
        this._bar++;
      }
    }
  };

  G._swing = function (p, s) {
    var st = this._style;
    var r = st.s8;
    var w;
    if (p <= 2) w = p * 2 * r;
    else w = 4 * r + (p - 2) * (4 - 4 * r) / 2;
    if (p % 2 === 1) w += (2 * st.s16 - 1);
    return (w - p) * s;
  };

  G._doStep = function (grid, step, s) {
    if (step === 0) this._barStart();
    var t = grid + this._swing(step % 4, s);
    var R = this._rand;
    var hum = function () {
      return t + (R() - 0.5) * 0.007;
    };

    // drums
    var d = this._dBar;
    if (d.crash && step === 0) this._crash(t, 0.35);
    if (d.kick[step]) this._kick(t, d.kick[step]);
    if (d.snare[step]) this._snare(hum(), d.snare[step], d.brush);
    if (d.clap[step]) this._clap(hum(), d.clap[step]);
    if (d.hat[step]) this._hat(hum(), d.hat[step] * (0.85 + R() * 0.3), false);
    if (d.open && d.open[step]) this._hat(hum(), d.open[step], true);
    if (d.ride && d.ride[step]) this._ride(hum(), d.ride[step]);
    if (d.tamb[step]) this._tamb(hum(), d.tamb[step]);
    if (d.tom[step]) this._tom(t, d.tom[step][0], d.tom[step][1]);

    // bass
    var b = this._bBar[step];
    if (b) this._bass(t, b[0], b[1] * s, b[2], b[3]);

    // keys + horns
    var k = this._kBar[step];
    if (k) this._keys(hum(), k.type, k.notes, k.dur * s, k.v);
    var h = this._hBar[step];
    if (h) this._horn(t, h.notes, h.dur * s, h.v);

    // guitar
    var slotStep = (this._bar % 2) * 16 + step;
    var lick = this._lick;
    for (var i = 0; i < lick.length; i++) {
      var n = lick[i];
      if (n.step === slotStep) {
        var tt = hum();
        this._twang(tt, n.midi, n.dur * s, n.v, n.orn, this._gtrBus, true);
        if (n.orn === 'd') this._twang(tt + 0.004, n.midi2, n.dur * s, n.v * 0.7, '', this._gtrBus, true);
      }
    }
  };

  G._barStart = function () {
    if (this._pending) {
      this._style = SHIFTS[this._pending];
      this._pending = 0;
      this._section = 0;
      this._newSection = true;
    }
    var st = this._style;
    var crash = false;
    if (this._newSection || this._bar >= this._form.bars.length) {
      if (!this._newSection) this._section++;
      this._newSection = false;
      this._bar = 0;
      this._form = FORMS[st.order[this._section % st.order.length]];
      crash = this._section > 0 || this._rush;
    }
    var form = this._form;
    var bars = form.bars;
    var bar = this._bar;
    var chord = bars[bar];
    var last = bar === bars.length - 1;
    var next = last ? FORMS[st.order[(this._section + 1) % st.order.length]].bars[0] : bars[bar + 1];
    var kind = form.kind;
    var rush = this._rush;

    this._dBar = this._drumBar(kind, bar, last, crash, rush);
    this._bBar = this._bassBar(chord, next, kind, bar, last, rush);
    this._kBar = this._keysBar(chord, kind, bar, rush);
    this._hBar = this._hornBar(chord, next, kind, bar, rush);
    if (bar % 2 === 0) this._lick = this._planLick(kind, bar, rush);
  };

  // ------------------------------------------------------------ arrangement
  G._drumBar = function (kind, bar, last, crash, rush) {
    var st = this._style;
    var base = DRUMS[st.drums];
    var R = this._rand;
    var empty = function () {
      return [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    };
    var d = {
      kick: base.kick.slice(),
      snare: base.snare.slice(),
      hat: base.hat.slice(),
      open: base.open ? base.open.slice() : null,
      ride: base.ride ? base.ride.slice() : null,
      tamb: rush ? base.tamb.slice() : empty(),
      clap: empty(),
      tom: empty(),
      brush: !!base.brush,
      crash: crash && !base.brush,
    };
    if (kind === 'stop') {
      // stop-time: band hits on beat one, hats keep time quietly
      d.kick = empty();
      d.kick[0] = 0.85;
      d.snare = empty();
      d.snare[0] = base.brush ? 0.4 : 0.55;
      d.hat = empty();
      d.hat[4] = d.hat[8] = d.hat[12] = 0.4;
      d.hat[2] = d.hat[6] = d.hat[10] = d.hat[14] = 0.2;
      d.open = null;
      d.ride = null;
      d.crash = !base.brush && bar === 0;
      d.tamb = empty();
      return d;
    }
    if (kind === 'bridge' && bar < 4 && !rush && st.drums !== 'brush') {
      // breakdown: thin the groove for contrast
      for (var i = 0; i < 16; i++) if (d.snare[i] < 0.5) d.snare[i] = 0;
      if (d.open) d.open = null;
    }
    // small human variations
    if (R() < 0.3) d.kick[14] = d.kick[14] || 0.35;
    if (!d.brush && R() < 0.35) d.snare[R() < 0.5 ? 7 : 15] = 0.2;
    if (rush) {
      if (st.drums === 'funk' || st.drums === 'drive') {
        for (var j = 0; j < 16; j++) if (!d.hat[j]) d.hat[j] = 0.22;
        d.clap[4] = d.clap[12] = 0.55;
      } else {
        d.kick[10] = d.kick[10] || 0.4;
      }
    }
    if (last) {
      // fill into the next section
      var f = Math.floor(R() * 3);
      for (var k = 8; k < 16; k++) {
        d.snare[k] = 0;
        d.kick[k] = 0;
      }
      if (d.brush) {
        d.snare[10] = 0.35;
        d.snare[12] = 0.45;
        d.snare[14] = 0.5;
        d.kick[8] = 0.4;
      } else if (f === 0) {
        d.snare[8] = 0.5;
        d.snare[10] = 0.55;
        d.snare[12] = 0.7;
        d.snare[13] = 0.55;
        d.snare[14] = 0.8;
        d.snare[15] = 0.65;
        d.kick[8] = 0.7;
      } else if (f === 1) {
        d.tom[8] = [1.0, 0.7];
        d.tom[9] = [1.0, 0.5];
        d.tom[10] = [0.75, 0.7];
        d.tom[11] = [0.75, 0.5];
        d.tom[12] = [0.55, 0.75];
        d.tom[13] = [0.55, 0.6];
        d.snare[14] = 0.8;
        d.kick[8] = 0.7;
        d.kick[14] = 0.6;
      } else {
        d.snare[12] = 0.75;
        d.snare[14] = 0.6;
        d.snare[15] = 0.75;
        d.kick[8] = 0.7;
        d.kick[10] = 0.5;
      }
      if (d.open) d.open = null;
    }
    return d;
  };

  G._bassBar = function (chord, next, kind, bar, last, rush) {
    var st = this._style;
    var R = this._rand;
    var key = st.key;
    var rootOff = chord[0] > 6 ? chord[0] - 12 : chord[0];
    var nextOff = next[0] > 6 ? next[0] - 12 : next[0];
    var root = key + rootOff;
    var nextRoot = key + nextOff;
    var minor = chord[1] === 'm7';
    var m3 = function (x) {
      return minor && (x === 4 || x === 16) ? x - 1 : x;
    };
    var ev = [];
    var approach = function () {
      var rel = nextRoot - root;
      return root + rel + (R() < 0.5 ? -1 : 1);
    };
    if (kind === 'stop') {
      ev[0] = [root, 3, 1, 0];
      if (bar === 3 || R() < 0.4) ev[14] = [approach(), 1.6, 0.7, 0];
      return ev;
    }
    var style = st.bass;
    if (style === 'boogie' && (kind === 'bridge' || (last && kind === 'blues'))) style = 'walk';
    if (style === 'funk' && kind === 'blues' && R() < 0.25) style = 'boogie';
    if (style === 'walk') {
      var line = WALKS[Math.floor(R() * WALKS.length)];
      for (var i = 0; i < 4; i++) {
        var n = root + m3(line[i]);
        if (i === 3 && nextRoot !== root) n = approach();
        ev[i * 4] = [n, 3.4, i === 0 ? 1 : 0.8, 0];
      }
      if (R() < 0.45) ev[14] = [ev[12][0], 1, 0.35, 0]; // shuffle skip note
      if (rush) ev[10] = [root + 7, 1, 0.45, 0];
    } else if (style === 'boogie') {
      var bg = BOOGIES[Math.floor(R() * BOOGIES.length)];
      for (var j = 0; j < 8; j++) ev[j * 2] = [root + m3(bg[j]), 1.7, j % 2 ? 0.7 : 0.92, 0];
      if (last && nextRoot !== root) ev[14] = [approach(), 1.7, 0.8, 0];
      if (rush) ev[6] = [root + 12, 1.5, 0.85, 1];
    } else {
      if (bar % 2 === 0 && R() < 0.4) this._funkPat = FUNKS[Math.floor(R() * FUNKS.length)];
      var fp = this._funkPat;
      for (var k = 0; k < fp.length; k++) {
        var e = fp[k];
        ev[e[0]] = [root + m3(e[1]), e[2], e[3], e[4] || (rush && e[1] === 12) ? 1 : 0];
      }
      if (last && nextRoot !== root) ev[15] = [approach(), 1, 0.75, 0];
    }
    return ev;
  };

  G._voicing = function (chord, lo, hi) {
    var root = this._style.key + chord[0] + 12;
    var q = QUAL[chord[1]] || QUAL['7'];
    var out = [];
    for (var i = 0; i < q.length; i++) out.push(fold(root + q[i], lo, hi));
    return out;
  };

  G._keysBar = function (chord, kind, bar, rush) {
    var st = this._style;
    var R = this._rand;
    var ev = [];
    var notes = this._voicing(chord, 52, 71);
    var type = st.keys;
    if (kind === 'stop') {
      ev[0] = { type: type === 'ep' ? 'ep' : 'organ', notes: notes, dur: 3, v: 0.75 };
      return ev;
    }
    if (type === 'ep') {
      if (R() < 0.5) {
        ev[0] = { type: 'ep', notes: notes, dur: 6, v: 0.6 };
        ev[10] = { type: 'ep', notes: notes, dur: 4, v: 0.42 };
      } else {
        ev[0] = { type: 'ep', notes: notes, dur: 3, v: 0.55 };
        ev[6] = { type: 'ep', notes: notes, dur: 2, v: 0.38 };
        ev[10] = { type: 'ep', notes: notes, dur: 5, v: 0.45 };
      }
      if (rush) ev[14] = { type: 'ep', notes: notes, dur: 2, v: 0.4 };
    } else if (type === 'organ') {
      ev[4] = { type: 'organ', notes: notes, dur: 1.6, v: 0.6 };
      ev[12] = { type: 'organ', notes: notes, dur: 1.6, v: 0.6 };
      if (R() < 0.4) ev[14] = { type: 'organ', notes: notes, dur: 1, v: 0.38 };
      if (rush) {
        ev[6] = { type: 'organ', notes: notes, dur: 1, v: 0.4 };
        ev[0] = { type: 'organ', notes: notes, dur: 1.2, v: 0.4 };
      }
    } else if (type === 'clav') {
      var pat = CLAVS[(bar >> 1) % CLAVS.length];
      var top = notes.slice(1);
      for (var i = 0; i < 16; i++) if (pat.charAt(i) === 'x') ev[i] = { type: 'clav', notes: top, dur: 0.8, v: 0.5 + R() * 0.15 };
      if (rush) ev[0] = { type: 'organ', notes: notes, dur: 3, v: 0.4 };
    } else {
      // drive (encore): organ push + clav chatter
      ev[0] = { type: 'organ', notes: notes, dur: 2.5, v: 0.5 };
      ev[6] = { type: 'organ', notes: notes, dur: 1.6, v: 0.45 };
      var top2 = notes.slice(1);
      ev[10] = { type: 'clav', notes: top2, dur: 0.8, v: 0.55 };
      ev[13] = { type: 'clav', notes: top2, dur: 0.8, v: 0.45 };
      if (rush) {
        ev[3] = { type: 'clav', notes: top2, dur: 0.8, v: 0.45 };
        ev[14] = { type: 'organ', notes: notes, dur: 1.4, v: 0.45 };
      }
    }
    return ev;
  };

  G._hornBar = function (chord, next, kind, bar, rush) {
    var st = this._style;
    var ev = [];
    var horns = st.horns || (rush && this._shift >= 2);
    if (!horns) return ev;
    if (bar === 0 && kind !== 'bridge') ev[0] = { notes: this._voicing(chord, 60, 76).slice(1), dur: kind === 'stop' ? 3 : 5, v: 0.75 };
    if (rush && bar % 2 === 1) ev[14] = { notes: this._voicing(next, 60, 76).slice(1), dur: 2, v: 0.6 };
    if (rush && bar % 4 === 2) ev[0] = { notes: this._voicing(chord, 60, 76).slice(1), dur: 1.5, v: 0.55 };
    return ev;
  };

  G._planLick = function (kind, bar, rush) {
    var st = this._style;
    var R = this._rand;
    var form = this._form;
    var chord = form.bars[bar];
    var motif = null;
    var density = st.density + (rush ? 0.3 : 0);
    var hook = HOOKS[this._shift] || HOOKS[1];
    var pick = function (arr) {
      return arr[Math.floor(R() * arr.length)];
    };
    if ((kind === 'blues' || kind === 'vamp') && bar === 0) motif = hook;
    else if (kind === 'blues' && bar === 4) motif = R() < 0.85 ? hook : pick(FILLS);
    else if (kind === 'vamp' && bar === 4) motif = R() < 0.6 ? hook : pick(ANSWERS);
    else if (kind === 'blues' && bar === 8) motif = pick(ANSWERS);
    else if (kind === 'blues' && bar === 10) motif = R() < density + 0.2 ? pick(TURNS) : null;
    else if (kind === 'stop') motif = pick(FILLS);
    else if (kind === 'bridge' && bar % 4 === 0) motif = R() < density + 0.25 ? pick(ANSWERS.concat(FILLS)) : null;
    else motif = R() < density * 0.7 ? pick(FILLS) : null;
    if (kind === 'stop') {
      // stop-time: guitar answers the band hit in BOTH bars of the slot
      var a = pick(FILLS);
      var b2 = pick(FILLS.concat(ANSWERS));
      motif = [];
      for (var x = 0; x < a.length; x++) if (a[x][0] + 4 < 16) motif.push([a[x][0] + 4].concat(a[x].slice(1)));
      for (var y = 0; y < b2.length; y++) if (b2[y][0] + 20 < 32) motif.push([b2[y][0] + 20].concat(b2[y].slice(1)));
    }
    if (!motif) return [];
    var off = chord[1] === 'm7' ? 0 : near(chord[0]);
    var up = rush && R() < 0.4 ? 5 : 0;
    var base = st.key + 24 + off;
    var out = [];
    for (var i = 0; i < motif.length; i++) {
      var m = motif[i];
      var deg = m[1] + up;
      out.push({
        step: m[0],
        midi: base + pent(deg),
        midi2: base + pent(deg + 2),
        dur: m[2],
        orn: m[3] || '',
        v: 0.72 + R() * 0.22,
      });
    }
    return out;
  };

  // ------------------------------------------------------------ instruments
  G._noise = function (t, dur) {
    var s = this._ctx.createBufferSource();
    s.buffer = this._noiseBuf;
    s.loop = true;
    s.start(t, Math.random() * 0.8);
    s.stop(t + dur);
    return s;
  };
  G._filter = function (type, f, q) {
    var b = this._ctx.createBiquadFilter();
    b.type = type;
    b.frequency.value = f;
    b.Q.value = q === undefined ? 0.7 : q;
    return b;
  };
  // percussive envelope helper on a fresh gain node
  G._envGain = function (t, peak, attack, tau) {
    var g = this._ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    g.gain.setTargetAtTime(0, t + attack, tau);
    return g;
  };

  G._kick = function (t, v) {
    var c = this._ctx;
    var o = c.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(125, t);
    o.frequency.exponentialRampToValueAtTime(46, t + 0.12);
    var g = this._envGain(t, v * 0.85, 0.004, 0.11);
    o.connect(g);
    g.connect(this._drumBus);
    o.start(t);
    o.stop(t + 0.7);
    this._done(o, [o, g]);
  };

  G._snare = function (t, v, brush) {
    var n = this._noise(t, brush ? 0.45 : 0.3);
    var f = this._filter(brush ? 'bandpass' : 'highpass', brush ? 3200 : 1400, brush ? 0.6 : 0.7);
    var g = this._envGain(t, v * (brush ? 0.22 : 0.36), brush ? 0.012 : 0.002, brush ? 0.1 : 0.06);
    n.connect(f);
    f.connect(g);
    g.connect(this._drumBus);
    g.connect(this._rev);
    var nodes = [n, f, g];
    if (!brush) {
      var o = this._ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.setValueAtTime(210, t);
      o.frequency.exponentialRampToValueAtTime(160, t + 0.05);
      var og = this._envGain(t, v * 0.3, 0.002, 0.04);
      o.connect(og);
      og.connect(this._drumBus);
      o.start(t);
      o.stop(t + 0.3);
      this._done(o, [o, og]);
    }
    this._done(n, nodes);
  };

  G._clap = function (t, v) {
    var n = this._noise(t, 0.3);
    var f = this._filter('bandpass', 1500, 1.2);
    var g = this._ctx.createGain();
    g.gain.setValueAtTime(0, t);
    for (var i = 0; i < 3; i++) {
      var tt = t + i * 0.011;
      g.gain.setValueAtTime(v * 0.3, tt);
      g.gain.setTargetAtTime(0, tt + 0.001, 0.004);
    }
    g.gain.setValueAtTime(v * 0.26, t + 0.034);
    g.gain.setTargetAtTime(0, t + 0.035, 0.05);
    n.connect(f);
    f.connect(g);
    g.connect(this._drumBus);
    g.connect(this._rev);
    this._done(n, [n, f, g]);
  };

  G._hat = function (t, v, open) {
    var n = this._noise(t, open ? 0.5 : 0.12);
    var f = this._filter('highpass', 7200, 0.8);
    var g = this._envGain(t, v * (open ? 0.12 : 0.14), 0.001, open ? 0.11 : 0.018);
    n.connect(f);
    f.connect(g);
    g.connect(this._hatBus);
    this._done(n, [n, f, g]);
  };

  G._ride = function (t, v) {
    var n = this._noise(t, 0.6);
    var f = this._filter('bandpass', 6000, 1.4);
    var g = this._envGain(t, v * 0.13, 0.001, 0.2);
    n.connect(f);
    f.connect(g);
    g.connect(this._hatBus);
    var o = this._ctx.createOscillator();
    o.type = 'sine';
    o.frequency.value = 3950;
    var og = this._envGain(t, v * 0.025, 0.001, 0.3);
    o.connect(og);
    og.connect(this._hatBus);
    o.start(t);
    o.stop(t + 0.9);
    this._done(n, [n, f, g]);
    this._done(o, [o, og]);
  };

  G._tamb = function (t, v) {
    var n = this._noise(t, 0.15);
    var f = this._filter('highpass', 8500, 1);
    var g = this._ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(v * 0.08, t + 0.002);
    g.gain.setTargetAtTime(v * 0.03, t + 0.004, 0.008);
    g.gain.setValueAtTime(v * 0.07, t + 0.018);
    g.gain.setTargetAtTime(0, t + 0.019, 0.025);
    n.connect(f);
    f.connect(g);
    g.connect(this._hatBus);
    this._done(n, [n, f, g]);
  };

  G._tom = function (t, pitch, v) {
    var o = this._ctx.createOscillator();
    o.type = 'sine';
    var f = 90 + pitch * 110;
    o.frequency.setValueAtTime(f * 1.5, t);
    o.frequency.exponentialRampToValueAtTime(f, t + 0.08);
    var g = this._envGain(t, v * 0.5, 0.003, 0.13);
    o.connect(g);
    g.connect(this._drumBus);
    g.connect(this._rev);
    o.start(t);
    o.stop(t + 0.8);
    this._done(o, [o, g]);
  };

  G._crash = function (t, v, dest) {
    var n = this._noise(t, 2.2);
    var f = this._filter('highpass', 4200, 0.6);
    var g = this._envGain(t, v * 0.2, 0.002, 0.55);
    n.connect(f);
    f.connect(g);
    g.connect(dest || this._hatBus);
    if (!dest) g.connect(this._rev);
    this._done(n, [n, f, g], !!dest);
  };

  G._bass = function (t, midi, dur, v, pop) {
    var c = this._ctx;
    var f = mtof(midi);
    var o = c.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = f;
    var sub = c.createOscillator();
    sub.type = 'sine';
    sub.frequency.value = f;
    var lp = this._filter('lowpass', 0, pop ? 3 : 2);
    lp.frequency.setValueAtTime(pop ? 2400 : 950, t);
    lp.frequency.setTargetAtTime(pop ? 700 : 340, t + 0.005, 0.09);
    var g = c.createGain();
    var peak = v * 0.24;
    var end = t + Math.max(0.05, dur);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.006);
    g.gain.setTargetAtTime(peak * 0.55, t + 0.01, 0.22);
    g.gain.setTargetAtTime(0, end, 0.03);
    var sg = c.createGain();
    sg.gain.value = 0.7;
    o.connect(lp);
    lp.connect(g);
    sub.connect(sg);
    sg.connect(g);
    g.connect(this._bassBus);
    o.start(t);
    sub.start(t);
    o.stop(end + 0.25);
    sub.stop(end + 0.25);
    this._done(o, [o, lp, g]);
    this._done(sub, [sub, sg]);
  };

  // Twangy single-coil style guitar: square + saw through a resonant,
  // fast-closing lowpass, with slides/bends/vibrato and slapback echo.
  G._twang = function (t, midi, dur, v, orn, dest, sends) {
    var c = this._ctx;
    var f = mtof(midi);
    var o1 = c.createOscillator();
    o1.type = 'square';
    var o2 = c.createOscillator();
    o2.type = 'sawtooth';
    o2.detune.value = 7;
    var oscs = [o1, o2];
    for (var i = 0; i < 2; i++) {
      var fr = oscs[i].frequency;
      if (orn === 'b') {
        fr.setValueAtTime(f * 0.8909, t); // whole step below
        fr.setValueAtTime(f * 0.8909, t + 0.03);
        fr.linearRampToValueAtTime(f, t + 0.12);
      } else if (orn === 's') {
        fr.setValueAtTime(f * 0.8409, t); // slide from a minor third below
        fr.exponentialRampToValueAtTime(f, t + 0.07);
      } else if (orn === 'h') {
        fr.setValueAtTime(f * 0.9439, t); // blue third -> major third
        fr.setValueAtTime(f, t + 0.055);
      } else {
        fr.setValueAtTime(f, t);
      }
    }
    var lp = this._filter('lowpass', 0, 6);
    lp.frequency.setValueAtTime(Math.min(9000, f * 9), t);
    lp.frequency.setTargetAtTime(Math.min(5000, f * 2.4), t + 0.004, 0.08);
    var g = c.createGain();
    var peak = v * 0.075;
    var end = t + Math.max(0.07, dur);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.003);
    g.gain.setTargetAtTime(peak * 0.42, t + 0.006, 0.12);
    g.gain.setTargetAtTime(0, end, 0.045);
    var nodes = [o1, o2, lp, g];
    if (orn === 'v' && dur > 0.22) {
      var lfo = c.createOscillator();
      lfo.frequency.value = 5.4;
      var lg = c.createGain();
      lg.gain.setValueAtTime(0, t);
      lg.gain.linearRampToValueAtTime(0, t + 0.14);
      lg.gain.linearRampToValueAtTime(f * 0.014, t + 0.34);
      lfo.connect(lg);
      lg.connect(o1.frequency);
      lg.connect(o2.frequency);
      lfo.start(t);
      lfo.stop(end + 0.35);
      this._done(lfo, [lfo, lg]);
    }
    o1.connect(lp);
    o2.connect(lp);
    lp.connect(g);
    g.connect(dest);
    if (sends) {
      g.connect(this._echo);
      g.connect(this._rev);
    }
    o1.start(t);
    o2.start(t);
    o1.stop(end + 0.35);
    o2.stop(end + 0.35);
    this._done(o1, nodes, dest === this._sIn || dest === this._sEcho);
  };

  G._keys = function (t, type, notes, dur, v) {
    var c = this._ctx;
    var end = t + Math.max(0.05, dur);
    var g = c.createGain();
    var per = v / Math.max(1, notes.length);
    var f;
    var bus = this._keysBus;
    var lp = null;
    if (type === 'ep') {
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(per * 0.34, t + 0.005);
      g.gain.setTargetAtTime(per * 0.12, t + 0.01, 0.35);
      g.gain.setTargetAtTime(0, end, 0.08);
    } else if (type === 'organ') {
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(per * 0.2, t + 0.012);
      g.gain.setValueAtTime(per * 0.2, end);
      g.gain.setTargetAtTime(0, end, 0.035);
    } else {
      // clav
      lp = this._filter('bandpass', 1400, 0.9);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(per * 0.5, t + 0.002);
      g.gain.setTargetAtTime(0, t + 0.004, Math.min(0.07, dur * 0.5 + 0.02));
    }
    var oscs = [];
    for (var i = 0; i < notes.length; i++) {
      var o = c.createOscillator();
      var wave = this._waves[type];
      if (wave) o.setPeriodicWave(wave);
      else o.type = type === 'organ' ? 'triangle' : type === 'clav' ? 'square' : 'sine';
      f = mtof(notes[i]);
      o.frequency.value = f;
      o.detune.value = (i % 2 ? 1 : -1) * 3;
      o.connect(lp || g);
      o.start(t);
      o.stop(end + 0.5);
      oscs.push(o);
    }
    if (lp) lp.connect(g);
    g.connect(bus);
    g.connect(this._rev);
    var all = oscs.concat([g]);
    if (lp) all.push(lp);
    this._done(oscs[0], all);
  };

  G._horn = function (t, notes, dur, v, dest) {
    var c = this._ctx;
    var end = t + Math.max(0.08, dur);
    var lp = this._filter('lowpass', 0, 1.5);
    lp.frequency.setValueAtTime(450, t);
    lp.frequency.linearRampToValueAtTime(2600, t + 0.07);
    lp.frequency.setTargetAtTime(1500, t + 0.08, 0.15);
    lp.frequency.setTargetAtTime(400, end, 0.06);
    var g = c.createGain();
    var per = (v * 0.16) / Math.max(1, notes.length);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(per, t + 0.035);
    g.gain.setTargetAtTime(per * 0.75, t + 0.04, 0.2);
    g.gain.setTargetAtTime(0, end, 0.06);
    var oscs = [];
    for (var i = 0; i < notes.length; i++) {
      for (var k = 0; k < 2; k++) {
        var o = c.createOscillator();
        o.type = 'sawtooth';
        o.frequency.setValueAtTime(mtof(notes[i]) * 0.985, t);
        o.frequency.exponentialRampToValueAtTime(mtof(notes[i]), t + 0.05);
        o.detune.value = k ? 9 : -9;
        o.connect(lp);
        o.start(t);
        o.stop(end + 0.4);
        oscs.push(o);
      }
    }
    lp.connect(g);
    g.connect(dest || this._hornBus);
    if (!dest) g.connect(this._rev);
    this._done(oscs[0], oscs.concat([lp, g]), !!dest);
  };

  // ------------------------------------------------------------------- SFX
  // SFX are tuned to the current shift's key so they sit inside the music.
  G._sfxRoot = function () {
    var pc = (SHIFTS[this._shift].key % 12 + 12) % 12;
    return 72 + (pc > 7 ? pc - 12 : pc);
  };
  G._sfxNote = function (deg) {
    return this._sfxRoot() + pent(deg);
  };

  G._blip = function (t, freq, dur, o) {
    o = o || {};
    var c = this._ctx;
    // High bell overtones can exceed the output device's Nyquist frequency.
    if (freq >= c.sampleRate * 0.5) return;
    var osc = c.createOscillator();
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(freq, t);
    if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t + (o.glide || dur));
    var g = c.createGain();
    var v = o.v === undefined ? 0.2 : o.v;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(v, t + (o.a || 0.003));
    g.gain.setTargetAtTime(0, t + (o.a || 0.003) + (o.hold || 0), o.tau || dur / 3);
    var last = g;
    var nodes = [osc, g];
    if (o.lp) {
      var f = this._filter('lowpass', o.lp, o.q || 1);
      if (o.lpTo) f.frequency.setTargetAtTime(o.lpTo, t + 0.01, o.lpTau || 0.08);
      osc.connect(f);
      f.connect(g);
      nodes.push(f);
    } else {
      osc.connect(g);
    }
    last.connect(this._sIn);
    if (o.echo) last.connect(this._sEcho);
    osc.start(t);
    osc.stop(t + dur + 0.4);
    this._done(osc, nodes, true);
  };

  G._bell = function (t, midi, v, dur) {
    var f = mtof(midi);
    dur = dur || 0.6;
    this._blip(t, f, dur, { v: v, tau: dur * 0.35, echo: true });
    this._blip(t, f * 2.756, dur * 0.5, { v: v * 0.22, tau: dur * 0.12 });
    this._blip(t, f * 5.404, dur * 0.3, { v: v * 0.08, tau: dur * 0.05 });
  };

  G._nz = function (t, dur, v, type, freq, q, tau) {
    var n = this._noise(t, dur + 0.1);
    var f = this._filter(type, freq, q);
    var g = this._envGain(t, v, 0.002, tau || dur / 3);
    n.connect(f);
    f.connect(g);
    g.connect(this._sIn);
    this._done(n, [n, f, g], true);
  };

  G._duck = function (level, hold) {
    var p = this._mDuck.gain;
    var t = this._ctx.currentTime;
    p.cancelScheduledValues(t);
    p.setValueAtTime(p.value, t);
    p.setTargetAtTime(level, t, 0.04);
    p.setTargetAtTime(1, t + hold, 0.35);
  };

  var FX = {
    // UI tap: soft wooden tick
    click: function (t) {
      this._blip(t, 1650, 0.05, { type: 'triangle', v: 0.32, tau: 0.014 });
      this._nz(t, 0.02, 0.08, 'highpass', 5000, 0.7, 0.006);
    },

    // choose a menu item: marimba "plink", cycles through 3 notes
    pick: function (t) {
      var degs = [5, 6, 7];
      var m = this._sfxNote(degs[this._pickIx++ % 3]);
      var f = mtof(m);
      this._blip(t, f * 1.02, 0.14, { v: 0.4, tau: 0.05, to: f, glide: 0.02 });
      this._blip(t, f * 4, 0.06, { v: 0.09, tau: 0.01 });
    },

    // shift start / transition: stick count + rising twang + cymbal
    start: function (t) {
      var r = this._sfxRoot() - 12;
      for (var i = 0; i < 2; i++) this._blip(t + i * 0.16, 2100, 0.04, { type: 'triangle', v: 0.12, tau: 0.01 });
      var degs = [0, 2, 3, 5, 7];
      for (var k = 0; k < degs.length; k++) {
        this._twang(t + 0.32 + k * 0.075, r + pent(degs[k]), k === 4 ? 0.55 : 0.09, 0.9, k === 4 ? 'v' : '', this._sIn, false);
      }
      this._twang(t + 0.32 + 4 * 0.075, r + pent(9), 0.55, 0.6, 'v', this._sIn, false);
      this._crash(t + 0.62, 0.55, this._sIn);
    },
    shift: function (t) {
      FX.start.call(this, t);
    },

    // successful serve: two-note register "ding"; climbs with streak,
    // adds a combo sparkle from streak 3 and a bonus horn hit every 5
    serve: function (t, streak) {
      var n = Math.max(1, Math.floor(Number(streak) || 1));
      var d = Math.min(n - 1, 7);
      this._bell(t, this._sfxNote(d), 0.2, 0.5);
      this._bell(t + 0.075, this._sfxNote(d + 2), 0.2, 0.7);
      this._nz(t, 0.03, 0.05, 'bandpass', 3500, 2, 0.01);
      if (n >= 3) {
        for (var i = 0; i < 3; i++) this._bell(t + 0.16 + i * 0.055, this._sfxNote(d + 4 + i), 0.09, 0.35);
      }
      if (n >= 5 && n % 5 === 0) FX.bonus.call(this, t + 0.2);
    },
    combo: function (t, n) {
      FX.serve.call(this, t, Math.max(3, Number(n) || 3));
    },
    bonus: function (t) {
      var r = this._sfxRoot() - 12;
      this._horn(t, [r + 4, r + 7, r + 10, r + 14], 0.32, 1.2, this._sIn);
      for (var i = 0; i < 5; i++) this._bell(t + 0.08 + i * 0.05, this._sfxNote(5 + i), 0.08, 0.3);
    },

    // customer gave up / order expired: gentle "wah-wah" trombone fall
    miss: function (t) {
      var r = this._sfxRoot() - 24;
      this._blip(t, mtof(r + 3), 0.2, { type: 'sawtooth', v: 0.14, hold: 0.1, tau: 0.05, lp: 500, lpTo: 1300, q: 3, lpTau: 0.05 });
      this._blip(t + 0.24, mtof(r + 2), 0.45, { type: 'sawtooth', v: 0.14, hold: 0.25, tau: 0.08, to: mtof(r - 2), glide: 0.45, lp: 1300, lpTo: 380, q: 3, lpTau: 0.15 });
    },

    // wrong item: soft double "bonk"
    wrong: function (t) {
      for (var i = 0; i < 2; i++) {
        var tt = t + i * 0.1;
        this._blip(tt, 196, 0.12, { type: 'square', v: 0.09, tau: 0.035, lp: 900, to: 150, glide: 0.1 });
        this._blip(tt, 185, 0.12, { type: 'square', v: 0.07, tau: 0.035, lp: 700 });
      }
    },

    // rush begins: horn swell, guitar glissando, crash
    rush: function (t) {
      var r = this._sfxRoot() - 12;
      this._horn(t + 0.05, [r + 4, r + 7, r + 10, r + 14], 0.55, 1.3, this._sIn);
      var g0 = r - 12;
      for (var i = 0; i < 6; i++) this._twang(t + i * 0.045, g0 + pent(i * 2), 0.07, 0.75, '', this._sIn, false);
      this._crash(t + 0.05, 0.6, this._sIn);
      this._duck(0.55, 0.5);
    },

    // countdown tick; optional number = seconds remaining (<=3 => urgent)
    tick: function (t, n) {
      var urgent = n !== undefined && n !== null && Number(n) <= 3;
      var f = urgent ? 1320 : 990;
      this._blip(t, f, 0.06, { type: 'sine', v: urgent ? 0.3 : 0.2, tau: 0.02 });
      this._blip(t, f * 2.4, 0.03, { type: 'triangle', v: 0.06, tau: 0.006 });
    },

    // shift cleared: band fanfare
    win: function (t) {
      var r = this._sfxRoot() - 12;
      var lick = [[0, 0], [0.09, 2], [0.18, 3], [0.27, 4]];
      for (var i = 0; i < lick.length; i++) this._twang(t + lick[i][0], r + pent(lick[i][1]), 0.08, 0.85, '', this._sIn, false);
      this._horn(t + 0.4, [r + 4, r + 7, r + 9], 0.14, 1.1, this._sIn);
      this._horn(t + 0.58, [r + 5, r + 9, r + 12], 0.14, 1.1, this._sIn);
      this._horn(t + 0.78, [r + 4, r + 10, r + 14, r + 19], 0.9, 1.3, this._sIn);
      this._twang(t + 0.78, r + 12 + pent(3), 0.9, 0.8, 'b', this._sIn, false);
      this._crash(t + 0.78, 0.6, this._sIn);
      for (var k = 0; k < 4; k++) this._bell(t + 1.05 + k * 0.07, this._sfxNote(5 + k), 0.07, 0.4);
      this._duck(0.3, 1.9);
    },

    // shift failed: slow, sympathetic blues descent
    lose: function (t) {
      var r = this._sfxRoot() - 24;
      var line = [10, 9, 8, 7];
      for (var i = 0; i < line.length; i++) {
        this._blip(t + i * 0.24, mtof(r + line[i]), 0.22, { type: 'sawtooth', v: 0.11, hold: 0.13, tau: 0.05, lp: 600, lpTo: 1100, q: 2.5, lpTau: 0.06 });
      }
      this._blip(t + 1.0, mtof(r), 0.8, { type: 'sawtooth', v: 0.12, hold: 0.5, tau: 0.15, to: mtof(r - 3), glide: 0.8, lp: 1100, lpTo: 300, q: 3, lpTau: 0.3 });
      this._blip(t + 1.0, mtof(r - 12), 0.8, { type: 'sine', v: 0.1, hold: 0.4, tau: 0.2 });
      this._duck(0.3, 1.8);
    },

    // star / rating: bell sparkle; optional number = which star (1..3+)
    star: function (t, n) {
      var k = clamp(Math.floor(Number(n) || 1), 1, 5) - 1;
      var base = 3 + k * 2;
      this._bell(t, this._sfxNote(base), 0.17, 0.6);
      this._bell(t + 0.06, this._sfxNote(base + 2), 0.15, 0.6);
      this._bell(t + 0.12, this._sfxNote(base + 4), 0.15, 0.9);
      this._nz(t + 0.1, 0.3, 0.025, 'highpass', 9000, 0.7, 0.1);
    },
  };

  GoatSoundImpl.FX_NAMES = Object.keys(FX);
  GoatSoundImpl.SHIFT_NAMES = { 1: SHIFTS[1].name, 2: SHIFTS[2].name, 3: SHIFTS[3].name, 4: SHIFTS[4].name };

  // Expose as `class` per the game contract.
  root.GoatSound = class GoatSound extends GoatSoundImpl {};
})(typeof globalThis !== 'undefined' ? globalThis : typeof window !== 'undefined' ? window : this);
