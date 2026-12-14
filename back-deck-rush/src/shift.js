(function (root) {
  'use strict';

  var SLOT_COUNT = 3;
  // Each group is one portrait sheet, in column order. The first six
  // keep their original IDs for old recordings.
  var GUESTS = Object.freeze([
    'Pelican', 'Fox', 'Gator', 'Raccoon', 'Black cat', 'Hound',
    'Manatee', 'Blue heron', 'Sea turtle', 'River otter', 'Crawfish', 'Redfish',
    'Opossum', 'Barred owl', 'Black bear', 'Squirrel', 'Armadillo', 'Tree frog',
    'Rabbit', 'Rooster', 'Highland cow', 'Skunk', 'Blue jay', 'Pig'
  ]);
  var GUEST_IDS = GUESTS.map((_, id) => id);
  var RUSH_DURATION = 8;
  var RUSH_GUESTS_REQUIRED = 5;
  var ENCORE_MAX_MISSED = 3;
  var MAX_SUBSTEP = 0.1;

  var WRONG_COOLDOWN = 0.45;
  var WRONG_MASH_EXTEND = 0.2;
  var WRONG_MAX_COOLDOWN = 0.9;
  var WRONG_TIP_PENALTY = 3;
  var WRONG_SECONDS = 1.5;
  var WRONG_HEAT_STEP = 2;
  var WRONG_MAX_PENALTY = 9;
  var WRONG_HEAT_DECAY_SECONDS = 4.0;
  // One tile per category. Orders keep the same menu ID throughout a
  // shift, even when the picture at that position is dealt elsewhere.
  var MENU = [
    ['Muffuletta', 'Club Sandwich', 'Cuban Sandwich', 'Italian Sub'],
    ['Cream Ale', 'Coffee Stout', 'Amber Ale', 'Domestic Beer'],
    ['Pretzel'],
    ['Chips & Queso'],
    ['House Burger', 'Pot Roast Plate']
  ];

  var LEVEL_CONFIGS = {
    1: {
      name: 'Open Mic',
      duration: 45,
      menuSize: 3,
      thresholds: [170, 360, 560],
      initialGuests: 1,
      emptyRefillDelay: 1.15,
      fullHoldDelay: 0.5,
      minEndSpawnRemaining: 1.2
    },
    2: {
      name: 'Pub Jam',
      duration: 60,
      menuSize: 4,
      thresholds: [230, 560, 950],
      initialGuests: 1,
      emptyRefillDelay: 0.9,
      fullHoldDelay: 0.45,
      minEndSpawnRemaining: 1.2
    },
    3: {
      name: 'Headliner',
      duration: 60,
      menuSize: 5,
      thresholds: [260, 600, 1200],
      initialGuests: 2,
      emptyRefillDelay: 0.7,
      fullHoldDelay: 0.35,
      minEndSpawnRemaining: 1.2
    },
    4: {
      name: 'Encore',
      duration: 0,
      menuSize: 5,
      thresholds: [0, 0, 0],
      initialGuests: 1,
      emptyRefillDelay: 0.95,
      fullHoldDelay: 0.35,
      minEndSpawnRemaining: 0
    }
  };

  function createRng(seed) {
    var state = (Number(seed) | 0) >>> 0;
    state = (state + 0x9e3779b9) >>> 0;
    return function nextFloat() {
      state = (state + 0x6d2b79f5) >>> 0;
      var t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function clamp(value, min, max) {
    return value < min ? min : value > max ? max : value;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function pickWeightedCount(r, w1, w2, w3) {
    var total = w1 + w2 + w3;
    var v = r * total;
    if (v < w1) return 1;
    if (v < w1 + w2) return 2;
    return 3;
  }

  class GoatShift {
    static get guests() { return GUESTS; }

    constructor(level, seed, rulesVersion = 2) {
      var lvl = Number(level);
      if (!Number.isInteger(lvl) || !Object.prototype.hasOwnProperty.call(LEVEL_CONFIGS, lvl)) {
        throw new RangeError('GoatShift level must be an integer 1..4');
      }

      var normalizedSeed = seed === undefined ? 1 : (Number(seed) | 0);
      var cfg = LEVEL_CONFIGS[lvl];

      this.level = lvl;
      this.rulesVersion = rulesVersion;
      this.seed = normalizedSeed;
      this.duration = cfg.duration;
      this.remaining = cfg.duration;
      this.elapsed = 0;
      this.thresholds = cfg.thresholds.slice();
      this.target = lvl === 4 ? 0 : cfg.thresholds[0];
      this.tips = 0;
      this.served = 0;
      this.missed = 0;
      this.mistakes = 0;
      this.streak = 0;
      this.bestStreak = 0;
      this.notes = 0;
      this.rush = 0;
      this.cooldown = 0;
      this.done = false;
      this.stars = 0;
      this.menuSize = cfg.menuSize;
      this.slots = [null, null, null];

      this._config = cfg;
      this._rng = createRng(normalizedSeed);
      // The layout and menu rotation must never change the arrival stream.
      // Replays record the selected item, not its changing position on screen.
      this._layoutRng = createRng(normalizedSeed ^ 0x9f743ac1);
      this._menuRng = createRng(normalizedSeed ^ 0x5a2d4783);
      this.tiles = Array.from({ length: cfg.menuSize }, (_, i) => i);
      this.menu = [];
      this._choices = this.tiles.map(() => []);
      this.tiles.forEach(item => this._rotateItem(item));
      this._nextId = 1;
      this._guestBag = [];
      this._recentGuests = [];
      this._spawnedCount = 0;
      this._slotInitialCounts = [0, 0, 0];
      this._mistakeHeat = 0;

      // Seat initial guest(s) immediately so gameplay starts active on frame 0
      this._seedInitialGuests();
      this._spawnTimer = this._computeNextSpawnDelay(true);
    }

    _randInt(maxExclusive) {
      return Math.floor(this._rng() * maxExclusive);
    }

    _randRange(min, max) {
      return min + this._rng() * (max - min);
    }

    _shuffleTiles() {
      // Sattolo's shuffle moves every tile, even with just three choices.
      for (var i = this.tiles.length - 1; i > 0; i--) {
        var j = Math.floor(this._layoutRng() * i);
        [this.tiles[i], this.tiles[j]] = [this.tiles[j], this.tiles[i]];
      }
    }

    _rotateItem(item) {
      // Cycle through every option before repeating, avoiding an immediate
      // repeat when a fresh set of choices becomes available.
      var options = MENU[item];
      if (options.length === 1) {
        this.menu[item] = options[0];
        return;
      }
      var pool = this._choices[item];
      if (!pool.length) pool.push(...options);
      var choices = pool.filter(name => name !== this.menu[item]);
      var name = choices[Math.floor(this._menuRng() * choices.length)];
      this.menu[item] = name;
      pool.splice(pool.indexOf(name), 1);
    }

    _clearSlot(slot) {
      var guest = this.slots[slot];
      this.slots[slot] = null;
      this._slotInitialCounts[slot] = 0;
      // Only rotate items from this guest's original order. Guests sharing
      // a category keep their selection until the last request is filled.
      for (const item of guest.order || []) {
        if (!this.slots.some(g => g && g.order?.includes(item))) this._rotateItem(item);
      }
    }

    _activeGuestCount() {
      var count = 0;
      for (var i = 0; i < SLOT_COUNT; i++) {
        if (this.slots[i] !== null) count++;
      }
      return count;
    }

    _vacantSlots() {
      var open = [];
      for (var i = 0; i < SLOT_COUNT; i++) {
        if (this.slots[i] === null) open.push(i);
      }
      return open;
    }

    _seedInitialGuests() {
      if (this.level === 1) {
        // Open Mic: gentle 1-item guest in center or seeded slot
        var slot1 = this._randInt(SLOT_COUNT);
        this._spawnGuestIntoSlot(slot1, 1);
      } else if (this.level === 2) {
        var slot2 = this._randInt(SLOT_COUNT);
        var count2 = this._rng() < 0.65 ? 1 : 2;
        this._spawnGuestIntoSlot(slot2, count2);
      } else if (this.level === 3) {
        // Headliner: starts hot with 2 guests (a 1-item and a 2-item)
        var first = this._randInt(SLOT_COUNT);
        var second = (first + 1 + this._randInt(SLOT_COUNT - 1)) % SLOT_COUNT;
        this._spawnGuestIntoSlot(first, 1);
        this._spawnGuestIntoSlot(second, 2);
      } else {
        // Encore: approachable opening guest
        var slot4 = this._randInt(SLOT_COUNT);
        var count4 = this._rng() < 0.6 ? 1 : 2;
        this._spawnGuestIntoSlot(slot4, count4);
      }
    }

    _getPacingParams() {
      var t = this.elapsed;
      var rushFactor = this.rush > 0 ? 0.86 : 1.0;

      if (this.level === 1) {
        // Open Mic (45s): singles early, then doubles; no triples
        var p1 = clamp(t / 45, 0, 1);
        // Gentle wave modulation so cadence breathes naturally
        var wave1 = 1 + 0.08 * Math.sin(t * 0.45);
        var w1, w2;
        if (t < 11 && this._spawnedCount < 4) {
          w1 = 1.0;
          w2 = 0.0;
        } else if (t < 26) {
          w1 = 0.58;
          w2 = 0.42;
        } else {
          w1 = 0.32;
          w2 = 0.68;
        }
        return {
          spawnMin: lerp(2.15, 1.45, p1) * rushFactor * wave1,
          spawnMax: lerp(2.85, 2.05, p1) * rushFactor * wave1,
          basePatience: lerp(13.2, 10.6, p1),
          perItemPatience: 1.5,
          weights: [w1, w2, 0]
        };
      }

      if (this.level === 2) {
        // Pub Jam (60s): 4 items; singles & doubles -> triples join mid-shift
        var p2 = clamp(t / 60, 0, 1);
        var wave2 = 1 + 0.1 * Math.sin(t * 0.42);
        var l2w1, l2w2, l2w3;
        if (t < 14) {
          l2w1 = 0.48;
          l2w2 = 0.52;
          l2w3 = 0.0;
        } else if (t < 38) {
          l2w1 = 0.24;
          l2w2 = 0.50;
          l2w3 = 0.26;
        } else {
          l2w1 = 0.14;
          l2w2 = 0.44;
          l2w3 = 0.42;
        }
        return {
          spawnMin: lerp(1.8, 1.1, p2) * rushFactor * wave2,
          spawnMax: lerp(2.4, 1.6, p2) * rushFactor * wave2,
          basePatience: lerp(10.6, 7.8, p2),
          perItemPatience: 1.35,
          weights: [l2w1, l2w2, l2w3]
        };
      }

      if (this.level === 3) {
        // Headliner (60s): full 5-item menu, brisk crowd, lively waves
        var p3 = clamp(t / 60, 0, 1);
        var wave3 = 1 + 0.11 * Math.sin(t * 0.5 + 0.8);
        var l3w1, l3w2, l3w3;
        if (t < 15) {
          l3w1 = 0.22;
          l3w2 = 0.50;
          l3w3 = 0.28;
        } else if (t < 38) {
          l3w1 = 0.12;
          l3w2 = 0.44;
          l3w3 = 0.44;
        } else {
          l3w1 = 0.08;
          l3w2 = 0.34;
          l3w3 = 0.58;
        }
        return {
          spawnMin: lerp(1.35, 0.82, p3) * rushFactor * wave3,
          spawnMax: lerp(1.85, 1.22, p3) * rushFactor * wave3,
          basePatience: lerp(8.8, 6.2, p3),
          perItemPatience: 1.25,
          weights: [l3w1, l3w2, l3w3]
        };
      }

      // Level 4: Encore (endless) — gentle ramp that keeps tightening over minutes
      var ramp = 1 - Math.exp(-t / 95);
      var overtime = Math.max(0, (t - 90) / 140);
      var wave4 = 1 + 0.09 * Math.sin(t * 0.38);
      var basePat4 = Math.max(1.2, lerp(10.4, 3.6, ramp) - overtime * 1.9);
      var perItem4 = Math.max(0.35, lerp(1.35, 0.78, ramp) - overtime * 0.28);
      var spawnMin4 = Math.max(0.22, lerp(1.65, 0.42, ramp) - overtime * 0.16);
      var spawnMax4 = Math.max(0.34, lerp(2.2, 0.68, ramp) - overtime * 0.22);
      return {
        spawnMin: spawnMin4 * rushFactor * wave4,
        spawnMax: spawnMax4 * rushFactor * wave4,
        basePatience: basePat4,
        perItemPatience: perItem4,
        weights: [
          lerp(0.38, 0.04, ramp),
          lerp(0.46, 0.26, ramp),
          lerp(0.16, 0.70, ramp)
        ]
      };
    }

    _computeNextSpawnDelay(isInitial) {
      var params = this._getPacingParams();
      var delay = this._randRange(params.spawnMin, params.spawnMax);
      if (isInitial) {
        // Bring the second guest in a bit quicker so opening feels responsive
        delay *= 0.62;
      }
      return Math.max(0.35, delay);
    }

    _pickGuestType() {
      // Let the whole cast visit before repeating. Even across a refill,
      // hold back the last six arrivals and anyone still at the counter.
      const available = id => !this._recentGuests.includes(id) &&
        !this.slots.some(seat => seat && seat.guest === id);
      let candidates = this._guestBag.filter(available);
      if (!candidates.length) {
        this._guestBag = GUEST_IDS.slice();
        candidates = this._guestBag.filter(available);
      }
      // Still consume exactly one random draw. Changing the cast must
      // never change orders, timing, or the score of a signed replay.
      const chosen = candidates[this._randInt(candidates.length)];
      this._guestBag.splice(this._guestBag.indexOf(chosen), 1);
      this._recentGuests.push(chosen);
      if (this._recentGuests.length > 6) this._recentGuests.shift();
      return chosen;
    }

    _pickOrderItems(count) {
      var pool = [];
      for (var i = 0; i < this.menuSize; i++) {
        pool.push(i);
      }
      // Fisher-Yates partial shuffle for unique dishes
      var items = [];
      for (var k = 0; k < count; k++) {
        var idx = k + this._randInt(pool.length - k);
        var temp = pool[k];
        pool[k] = pool[idx];
        pool[idx] = temp;
        items.push(pool[k]);
      }
      return items;
    }

    _spawnGuestIntoSlot(slotIndex, forcedCount) {
      var params = this._getPacingParams();
      var itemCount = forcedCount !== undefined
        ? clamp(forcedCount, 1, Math.min(3, this.menuSize))
        : pickWeightedCount(this._rng(), params.weights[0], params.weights[1], params.weights[2]);
      itemCount = clamp(itemCount, 1, Math.min(3, this.menuSize));

      var guest = this._pickGuestType();
      var items = this._pickOrderItems(itemCount);
      var jitterScale = this.level === 4 ? clamp(params.basePatience / 10, 0.25, 1) : 1;
      var jitter = this._randRange(-0.55, 0.55) * jitterScale;
      var minPatienceFloor = this.level === 4 ? 1.5 : 4.5;
      var maxPatience = Math.max(minPatienceFloor, params.basePatience + (itemCount - 1) * params.perItemPatience + jitter);
      // Round to 2 decimal places for clean readable numbers
      maxPatience = Math.round(maxPatience * 100) / 100;

      var id = this._nextId++;
      var guestObj = {
        id: id,
        guest: guest,
        order: items.slice(),
        items: items,
        patience: maxPatience,
        maxPatience: maxPatience
      };

      this.slots[slotIndex] = guestObj;
      this._slotInitialCounts[slotIndex] = itemCount;
      this._spawnedCount++;

      return guestObj;
    }

    _updateStars() {
      if (this.level === 4) {
        this.stars = 0;
        return;
      }
      var s = 0;
      for (var i = 0; i < this.thresholds.length; i++) {
        if (this.tips >= this.thresholds[i]) {
          s = i + 1;
        }
      }
      this.stars = s;
    }

    _computeTip(orderSize, patience, maxPatience, streakAfterServe, inRush) {
      var base = orderSize === 1 ? 4 : orderSize === 2 ? 7 : 10;
      var ratio = maxPatience > 0 ? clamp(patience / maxPatience, 0, 1) : 0;
      var speedBonus = Math.round(ratio * (2 + orderSize));
      var streakBonus = Math.min(4, Math.floor(streakAfterServe / 3));
      var subtotal = base + speedBonus + streakBonus;
      return inRush ? subtotal * 2 : subtotal;
    }

    tick(dtSeconds) {
      var events = [];
      if (this.done) return events;
      if (typeof dtSeconds !== 'number' || !Number.isFinite(dtSeconds) || dtSeconds <= 0) {
        return events;
      }

      var remainingDt = dtSeconds;
      while (remainingDt > 1e-9 && !this.done) {
        var step = remainingDt > MAX_SUBSTEP ? MAX_SUBSTEP : remainingDt;
        remainingDt -= step;
        this._step(step, events);
      }

      return events;
    }

    _miss(slot, events) {
      var guest = this.slots[slot];
      guest.patience = 0;
      this._clearSlot(slot);
      this.missed++;
      this.streak = 0;
      this.notes = 0;
      events.push({ type: 'miss', slot, id: guest.id, guest: guest.guest, missed: this.missed });
      if (this.level === 4 && this.missed >= ENCORE_MAX_MISSED) {
        this.done = true;
        events.push({ type: 'finish', reason: 'missed', tips: this.tips,
          stars: 0, served: this.served, missed: this.missed });
      } else if (this._activeGuestCount() === 0) {
        this._spawnTimer = Math.min(this._spawnTimer, this._config.emptyRefillDelay);
      }
    }

    _step(step, events) {
      var dt = this.level < 4 ? Math.min(step, this.remaining) : step;
      if (dt <= 0) {
        if (this.level < 4 && this.remaining <= 0 && !this.done) {
          this.done = true;
          this._updateStars();
          events.push({
            type: 'finish',
            reason: 'time',
            tips: this.tips,
            stars: this.stars,
            served: this.served,
            missed: this.missed
          });
        }
        return;
      }

      this.elapsed += dt;

      if (this.level < 4) {
        this.remaining = Math.max(0, this.remaining - dt);
        if (this.remaining < 1e-9) this.remaining = 0;
      }

      if (this.cooldown > 0) {
        this.cooldown = Math.max(0, this.cooldown - dt);
        if (this.cooldown < 1e-9) this.cooldown = 0;
      }

      if (this._mistakeHeat > 0) {
        this._mistakeHeat = Math.max(0, this._mistakeHeat - dt / WRONG_HEAT_DECAY_SECONDS);
        if (this._mistakeHeat < 1e-9) this._mistakeHeat = 0;
      }

      if (this.rush > 0) {
        this.rush = Math.max(0, this.rush - dt);
        if (this.rush <= 1e-9) {
          this.rush = 0;
          events.push({ type: 'calm' });
        }
      }

      // Tick guest patience
      for (var i = 0; i < SLOT_COUNT; i++) {
        var guestObj = this.slots[i];
        if (guestObj === null) continue;

        guestObj.patience -= dt;
        if (guestObj.patience <= 1e-9) {
          this._miss(i, events);
          if (this.done) return;
        }
      }

      // Check shift timer completion (levels 1..3)
      if (this.level < 4 && this.remaining <= 0) {
        this.remaining = 0;
        this.done = true;
        this._updateStars();
        events.push({
          type: 'finish',
          reason: 'time',
          tips: this.tips,
          stars: this.stars,
          served: this.served,
          missed: this.missed
        });
        return;
      }

      // Handle guest arrivals
      var canSpawn = this.level === 4 || this.remaining >= this._config.minEndSpawnRemaining;
      if (canSpawn) {
        var openSlots = this._vacantSlots();
        if (openSlots.length === 0) {
          // Deck full: hold spawn timer at a brief ready pause so next guest steps in smoothly
          if (this._spawnTimer > this._config.fullHoldDelay) {
            this._spawnTimer = Math.max(this._config.fullHoldDelay, this._spawnTimer - dt);
          } else {
            this._spawnTimer = this._config.fullHoldDelay;
          }
        } else {
          this._spawnTimer -= dt;
          if (this._spawnTimer <= 1e-9) {
            var chosenSlot = openSlots[this._randInt(openSlots.length)];
            var spawned = this._spawnGuestIntoSlot(chosenSlot);
            events.push({
              type: 'arrive',
              slot: chosenSlot,
              id: spawned.id,
              guest: spawned.guest,
              items: spawned.items.slice(),
              maxPatience: spawned.maxPatience
            });
            this._spawnTimer = this._computeNextSpawnDelay(false);
          }
        }
      }
    }

    // A wrong choice affects just the most urgent guest. Use the same
    // tie-breaks as a correct delivery when several guests are waiting.
    _urgentSlot(itemIndex) {
      var bestSlot = -1;
      var bestGuest = null;
      for (var i = 0; i < SLOT_COUNT; i++) {
        var g = this.slots[i];
        if (g === null) continue;
        if (itemIndex !== undefined && !g.items.includes(itemIndex)) continue;

        if (bestGuest === null) {
          bestSlot = i;
          bestGuest = g;
        } else if (g.patience < bestGuest.patience - 1e-9) {
          bestSlot = i;
          bestGuest = g;
        } else if (Math.abs(g.patience - bestGuest.patience) <= 1e-9) {
          if (
            g.items.length < bestGuest.items.length ||
            (g.items.length === bestGuest.items.length && g.id < bestGuest.id)
          ) {
            bestSlot = i;
            bestGuest = g;
          }
        }
      }

      return bestSlot;
    }

    pick(itemIndex) {
      var events = [];
      if (this.done || !Number.isInteger(itemIndex) || itemIndex < 0 || itemIndex >= this.menuSize) {
        return events;
      }

      var locked = this.cooldown > 0;
      var bestSlot = locked ? -1 : this._urgentSlot(itemIndex);
      if (bestSlot === -1) {
        this.mistakes++;
        this.streak = 0;
        this.notes = 0;
        var heatLevel = Math.floor(this._mistakeHeat);
        // Previously signed rounds retain the old $2–$8 penalty and timers.
        var legacy = this.rulesVersion === 1;
        var rawPenalty = Math.min(legacy ? 8 : WRONG_MAX_PENALTY,
          (legacy ? 2 : WRONG_TIP_PENALTY) + heatLevel * WRONG_HEAT_STEP);
        var penalty = Math.min(this.tips, rawPenalty);
        this.tips -= penalty;
        this._updateStars();
        this._mistakeHeat = Math.min(4, this._mistakeHeat + 1);
        this.cooldown = Math.min(WRONG_MAX_COOLDOWN,
          locked ? this.cooldown + WRONG_MASH_EXTEND : WRONG_COOLDOWN + heatLevel * 0.12);
        var slot = this._urgentSlot();
        var waiting = this.slots[slot];
        var timePenalty = waiting && !legacy ? Math.min(WRONG_SECONDS, waiting.patience) : 0;
        events.push({
          type: 'wrong',
          item: itemIndex,
          slot, penalty, timePenalty,
          cooldown: this.cooldown,
          reason: locked ? 'cooldown' : 'mismatch'
        });
        if (timePenalty) {
          waiting.patience -= timePenalty;
          if (waiting.patience <= 1e-9) this._miss(slot, events);
        }
        return events;
      }

      // Deliver dish to the selected guest
      var bestGuest = this.slots[bestSlot];
      var removeIdx = bestGuest.items.indexOf(itemIndex);
      bestGuest.items.splice(removeIdx, 1);

      events.push({
        type: 'pick',
        slot: bestSlot,
        item: itemIndex,
        id: bestGuest.id,
        remaining: bestGuest.items.length
      });

      // Check if order is complete
      if (bestGuest.items.length === 0) {
        var orderSize = this._slotInitialCounts[bestSlot] || 1;
        var inRush = this.rush > 0;
        this.served++;
        this.streak++;
        if (this.streak > this.bestStreak) {
          this.bestStreak = this.streak;
        }

        var tip = this._computeTip(orderSize, bestGuest.patience, bestGuest.maxPatience, this.streak, inRush);
        this.tips += tip;
        this._updateStars();

        this._clearSlot(bestSlot);
        this._shuffleTiles();

        events.push({
          type: 'serve',
          slot: bestSlot,
          tip: tip,
          streak: this.streak,
          id: bestGuest.id,
          guest: bestGuest.guest,
          rush: inRush
        });

        // Live music rush charges only when not already in a rush (no rush stacking)
        if (!inRush) {
          this.notes++;
          if (this.notes >= RUSH_GUESTS_REQUIRED) {
            this.notes = 0;
            this.rush = RUSH_DURATION;
            events.push({
              type: 'rush',
              duration: RUSH_DURATION
            });
          }
        }

        // Keep momentum brisk if the player clears the whole deck
        if (this._activeGuestCount() === 0) {
          var baseRefill = this._config.emptyRefillDelay;
          if (this.level === 4) {
            var r4 = 1 - Math.exp(-this.elapsed / 95);
            baseRefill = lerp(0.95, 0.32, r4);
          }
          var refill = this.rush > 0 ? baseRefill * 0.8 : baseRefill;
          if (this._spawnTimer > refill) {
            this._spawnTimer = refill;
          }
        }
      }

      return events;
    }
  }

  root.GoatShift = GoatShift;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = GoatShift;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
