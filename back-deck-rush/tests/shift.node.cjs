'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const GoatShift = require('../src/shift.js');

function makeBotRng(seed) {
  let s = (seed | 0) >>> 0;
  return function next() {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function simulateProfile(level, seed, profile) {
  const shift = new GoatShift(level, seed);
  const rng = makeBotRng(seed * 7919 + level * 101 + (profile.tag || 1) * 17);
  const dt = 0.05;
  let actionTimer = profile.mode === 'mash' ? profile.tapInterval : profile.reaction * 0.7;
  let mashIdx = 0;
  let rushes = 0;
  const maxTime = level === 4 ? 600 : shift.duration + 5;

  while (!shift.done && shift.elapsed < maxTime) {
    const tickEvents = shift.tick(dt);
    for (const e of tickEvents) {
      if (e.type === 'rush') rushes++;
    }
    if (shift.done) break;

    actionTimer -= dt;
    if (actionTimer <= 0) {
      if (profile.mode === 'mash') {
        const ev = shift.pick(mashIdx % shift.menuSize);
        for (const e of ev) if (e.type === 'rush') rushes++;
        mashIdx++;
        actionTimer = profile.tapInterval;
      } else {
        if (shift.cooldown > 0) {
          actionTimer = shift.cooldown + 0.15;
          continue;
        }
        const active = shift.slots.filter(Boolean);
        if (active.length === 0) {
          actionTimer = 0.15;
          continue;
        }
        let item;
        if (rng() < profile.errorRate) {
          const wanted = new Set(active.flatMap((g) => g.items));
          const unwanted = [];
          for (let i = 0; i < shift.menuSize; i++) {
            if (!wanted.has(i)) unwanted.push(i);
          }
          item = unwanted.length > 0
            ? unwanted[Math.floor(rng() * unwanted.length)]
            : Math.floor(rng() * shift.menuSize);
        } else {
          active.sort((a, b) => a.patience - b.patience);
          const chosen = rng() < profile.urgentBias
            ? active[0]
            : active[Math.floor(rng() * active.length)];
          item = chosen.items[Math.floor(rng() * chosen.items.length)];
        }
        const ev = shift.pick(item);
        let served = false;
        for (const e of ev) {
          if (e.type === 'rush') rushes++;
          if (e.type === 'serve') served = true;
        }
        const scan = served ? (profile.shuffleScan || 0) : 0;
        actionTimer = Math.max(0.08, profile.reaction + scan + (rng() * 2 - 1) * profile.jitter);
      }
    }
  }

  return {
    tips: shift.tips,
    stars: shift.stars,
    served: shift.served,
    missed: shift.missed,
    mistakes: shift.mistakes,
    bestStreak: shift.bestStreak,
    rushes,
    elapsed: shift.elapsed,
    done: shift.done
  };
}

test('exposes globalThis.GoatShift and works as a classic browser script', () => {
  assert.equal(globalThis.GoatShift, GoatShift);

  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'shift.js'), 'utf8');
  const sandbox = {};
  sandbox.globalThis = sandbox;
  sandbox.window = sandbox;
  vm.runInNewContext(src, sandbox);

  assert.equal(typeof sandbox.GoatShift, 'function');
  const instance = new sandbox.GoatShift(1, 42);
  assert.equal(instance.level, 1);
  assert.equal(instance.duration, 45);
  assert.equal(instance.slots.length, 3);
  assert.ok(instance.slots.some((s) => s !== null));
});

test('constructor validates level and initializes public properties for all 4 levels', () => {
  for (const bad of [0, -1, 5, 1.5, NaN, undefined, 'x']) {
    assert.throws(() => new GoatShift(bad, 1), RangeError);
  }

  const expected = [
    { level: 1, duration: 45, menuSize: 3 },
    { level: 2, duration: 60, menuSize: 4 },
    { level: 3, duration: 60, menuSize: 5 },
    { level: 4, duration: 0, menuSize: 5 }
  ];

  for (const spec of expected) {
    const s = new GoatShift(spec.level, 123);
    assert.equal(s.level, spec.level);
    assert.equal(s.duration, spec.duration);
    assert.equal(s.remaining, spec.duration);
    assert.equal(s.menuSize, spec.menuSize);
    assert.equal(s.tips, 0);
    assert.equal(s.served, 0);
    assert.equal(s.missed, 0);
    assert.equal(s.mistakes, 0);
    assert.equal(s.streak, 0);
    assert.equal(s.bestStreak, 0);
    assert.equal(s.notes, 0);
    assert.equal(s.rush, 0);
    assert.equal(s.done, false);
    assert.equal(s.stars, 0);
    assert.equal(s.slots.length, 3);
    assert.equal(s.thresholds.length, 3);

    if (spec.level < 4) {
      assert.ok(Number.isInteger(s.target) && s.target > 0);
      assert.equal(s.target, s.thresholds[0]);
      assert.ok(s.thresholds[0] < s.thresholds[1] && s.thresholds[1] < s.thresholds[2]);
      for (const th of s.thresholds) {
        assert.ok(Number.isInteger(th) && th > 0);
      }
    } else {
      assert.equal(s.target, 0);
      assert.deepEqual(s.thresholds, [0, 0, 0]);
    }

    const active = s.slots.filter(Boolean);
    assert.ok(active.length >= 1, `level ${spec.level} must begin with at least one active guest`);
    for (const g of active) {
      assert.ok(Number.isInteger(g.id) && g.id > 0);
      assert.ok(Number.isInteger(g.guest) && GoatShift.guests[g.guest]);
      assert.ok(Array.isArray(g.items) && g.items.length >= 1 && g.items.length <= 3);
      assert.equal(new Set(g.items).size, g.items.length);
      for (const item of g.items) {
        assert.ok(Number.isInteger(item) && item >= 0 && item < spec.menuSize);
      }
      assert.ok(g.maxPatience > 0);
      assert.equal(g.patience, g.maxPatience);
    }
  }
});

test('all 24 regulars rotate without duplicates at the bar or quick returns between cycles', () => {
  const cast = GoatShift.guests;
  assert.equal(cast.length, 24);
  assert.equal(new Set(cast).size, cast.length);
  for (let level = 1; level <= 4; level++) {
    for (let seed = 1; seed <= 12; seed++) {
      const shift = new GoatShift(level, seed);
      const arrivals = shift.slots.filter(Boolean).sort((a, b) => a.id - b.id).map(order => order.guest);
      while (!shift.done && arrivals.length < 3 * cast.length && shift.elapsed < 150) {
        const seat = shift.slots.find(Boolean);
        if (seat) shift.pick(seat.items[0]);
        for (const event of shift.tick(.22)) {
          if (event.type !== 'arrive') continue;
          assert.ok(cast[event.guest]);
          assert.ok(!arrivals.slice(-6).includes(event.guest));
          arrivals.push(event.guest);
        }
        const active = shift.slots.filter(Boolean).map(order => order.guest);
        assert.equal(new Set(active).size, active.length);
      }
      assert.ok(arrivals.length >= cast.length);
      for (let i = 0; i < arrivals.length; i += cast.length) {
        const cycle = arrivals.slice(i, i + cast.length);
        assert.equal(new Set(cycle).size, cycle.length);
      }
    }
  }
});

test('engine is strictly deterministic for identical (level, seed) and inputs', () => {
  for (let level = 1; level <= 4; level++) {
    const a = new GoatShift(level, 98765);
    const b = new GoatShift(level, 98765);

    const logA = [];
    const logB = [];

    for (let step = 0; step < 300 && !a.done; step++) {
      logA.push(a.tick(0.1));
      logB.push(b.tick(0.1));

      if (step % 4 === 0) {
        const guestA = a.slots.find(Boolean);
        const guestB = b.slots.find(Boolean);
        assert.deepEqual(guestA, guestB);
        if (guestA) {
          const item = guestA.items[0];
          logA.push(a.pick(item));
          logB.push(b.pick(item));
        }
      }
    }

    assert.deepEqual(logA, logB);
    assert.equal(a.tips, b.tips);
    assert.equal(a.served, b.served);
    assert.equal(a.missed, b.missed);
    assert.equal(a.streak, b.streak);
    assert.equal(a.bestStreak, b.bestStreak);
    assert.equal(a.remaining, b.remaining);
    assert.deepEqual(a.slots, b.slots);
  }

  // Distinct seeds produce distinct runs (including 0 and negative seeds)
  const s0 = new GoatShift(2, 0);
  const s1 = new GoatShift(2, 1);
  const sNeg = new GoatShift(2, -42);
  const sig = (sh) => {
    const out = [sh.slots.map((g) => (g ? `${g.guest}:${g.items.join(',')}` : '-')).join('|')];
    for (let i = 0; i < 60; i++) {
      const ev = sh.tick(0.2);
      for (const e of ev) {
        if (e.type === 'arrive') out.push(`${e.slot}:${e.guest}:${e.items.join(',')}`);
      }
    }
    return out.join(';');
  };
  const sig0 = sig(s0);
  const sig1 = sig(s1);
  const sigNeg = sig(sNeg);
  assert.notEqual(sig0, sig1);
  assert.notEqual(sig0, sigNeg);
  assert.notEqual(sig1, sigNeg);
});

test('pick automatically targets the most urgent guest requesting that item', () => {
  const shift = new GoatShift(2, 7);

  // Set up two guests both requesting item 0 with different remaining patience
  shift.slots[0] = { id: 101, guest: 1, items: [0, 2], patience: 8.0, maxPatience: 10.0 };
  shift.slots[1] = { id: 102, guest: 2, items: [0, 1], patience: 3.5, maxPatience: 10.0 };
  shift.slots[2] = null;
  shift._slotInitialCounts = [2, 2, 0];

  const ev1 = shift.pick(0);
  assert.equal(ev1.length, 1);
  assert.equal(ev1[0].type, 'pick');
  assert.equal(ev1[0].slot, 1);
  assert.equal(ev1[0].item, 0);
  assert.deepEqual(shift.slots[1].items, [1]);
  assert.deepEqual(shift.slots[0].items, [0, 2]);

  // Now slot 0 is the only one requesting item 0
  const ev2 = shift.pick(0);
  assert.equal(ev2.length, 1);
  assert.equal(ev2[0].type, 'pick');
  assert.equal(ev2[0].slot, 0);
  assert.deepEqual(shift.slots[0].items, [2]);
});

test('multi-item orders can be completed in any order and reward faster service with bigger tips', () => {
  const fast = new GoatShift(2, 11);
  const slow = new GoatShift(2, 11);

  fast.slots = [
    { id: 1, guest: 0, items: [0, 2, 3], patience: 11.5, maxPatience: 12.0 },
    null,
    null
  ];
  fast._slotInitialCounts = [3, 0, 0];

  slow.slots = [
    { id: 1, guest: 0, items: [0, 2, 3], patience: 1.5, maxPatience: 12.0 },
    null,
    null
  ];
  slow._slotInitialCounts = [3, 0, 0];

  // Fulfill in reverse/arbitrary order: 3 -> 0 -> 2
  assert.equal(fast.pick(3)[0].type, 'pick');
  assert.equal(fast.pick(0)[0].type, 'pick');
  const fastFinal = fast.pick(2);

  assert.equal(slow.pick(3)[0].type, 'pick');
  assert.equal(slow.pick(0)[0].type, 'pick');
  const slowFinal = slow.pick(2);

  assert.equal(fastFinal[0].type, 'pick');
  assert.equal(fastFinal[1].type, 'serve');
  assert.equal(fastFinal[1].slot, 0);
  assert.equal(fastFinal[1].streak, 1);
  assert.equal(fast.slots[0], null);
  assert.equal(fast.served, 1);

  assert.ok(Number.isInteger(fastFinal[1].tip) && Number.isInteger(slowFinal[1].tip));
  assert.ok(
    fastFinal[1].tip > slowFinal[1].tip,
    `expected fast tip (${fastFinal[1].tip}) > slow tip (${slowFinal[1].tip})`
  );
});

test('wrong dishes and mashing break streak/notes, apply brief penalty, and never create negative tips', () => {
  const shift = new GoatShift(2, 5);
  shift.slots = [
    { id: 1, guest: 0, items: [0], patience: 10, maxPatience: 10 },
    null,
    null
  ];
  shift._slotInitialCounts = [1, 0, 0];

  // Wrong pick when tips === 0 must keep tips at 0
  const wrong0 = shift.pick(3);
  assert.equal(wrong0.length, 1);
  assert.equal(wrong0[0].type, 'wrong');
  assert.equal(wrong0[0].item, 3);
  assert.equal(shift.tips, 0);
  assert.equal(shift.mistakes, 1);
  assert.ok(shift.cooldown > 0);

  // Mashing immediately during cooldown is rejected as wrong even for item 0
  const mashEv = shift.pick(0);
  assert.equal(mashEv.length, 1);
  assert.equal(mashEv[0].type, 'wrong');
  assert.equal(shift.tips, 0);
  assert.equal(shift.mistakes, 2);
  assert.deepEqual(shift.slots[0].items, [0]);

  // Wait out cooldown, build streak & notes, then verify a wrong pick breaks both
  shift.tick(1.0);
  assert.equal(shift.cooldown, 0);

  // Serve 2 guests cleanly
  shift.slots[0] = { id: 10, guest: 1, items: [0], patience: 10, maxPatience: 10 };
  shift._slotInitialCounts[0] = 1;
  shift.pick(0);
  shift.slots[0] = { id: 11, guest: 2, items: [1], patience: 10, maxPatience: 10 };
  shift._slotInitialCounts[0] = 1;
  shift.pick(1);

  assert.equal(shift.streak, 2);
  assert.equal(shift.bestStreak, 2);
  assert.equal(shift.notes, 2);
  const tipsBefore = shift.tips;
  assert.ok(tipsBefore > 0);

  shift.slots[0] = { id: 12, guest: 3, items: [0], patience: 10, maxPatience: 10 };
  shift._slotInitialCounts[0] = 1;
  const wrongAfter = shift.pick(2);
  assert.equal(wrongAfter[0].type, 'wrong');
  assert.equal(shift.streak, 0);
  assert.equal(shift.bestStreak, 2);
  assert.equal(shift.notes, 0);
  assert.ok(shift.tips < tipsBefore && shift.tips >= 0);

  // Out-of-range menu index is ignored safely
  assert.deepEqual(shift.pick(-1), []);
  assert.deepEqual(shift.pick(shift.menuSize), []);
  assert.deepEqual(shift.pick(1.5), []);
});

test('guest patience expiry emits miss and resets streak and notes', () => {
  const shift = new GoatShift(1, 3);
  shift.slots = [
    { id: 1, guest: 0, items: [0], patience: 10, maxPatience: 10 },
    { id: 2, guest: 1, items: [1], patience: 1.0, maxPatience: 10 },
    null
  ];
  shift._slotInitialCounts = [1, 1, 0];

  shift.pick(0);
  assert.equal(shift.streak, 1);
  assert.equal(shift.notes, 1);

  const ev = shift.tick(1.05);
  const miss = ev.find((e) => e.type === 'miss');
  assert.ok(miss, 'expected miss event');
  assert.equal(miss.slot, 1);
  assert.equal(shift.slots[1], null);
  assert.equal(shift.missed, 1);
  assert.equal(shift.streak, 0);
  assert.equal(shift.notes, 0);
});

test('every 5 successful guests triggers an 8s live music rush with double tips and no rush stacking', () => {
  const shift = new GoatShift(3, 99);
  shift.slots = [null, null, null];
  shift._spawnTimer = 999;

  // Serve 4 guests: notes climb 1..4, no rush yet
  for (let i = 1; i <= 4; i++) {
    shift.slots[0] = { id: i, guest: i % 6, items: [0], patience: 10, maxPatience: 10 };
    shift._slotInitialCounts[0] = 1;
    const ev = shift.pick(0);
    assert.ok(ev.some((e) => e.type === 'serve'));
    assert.ok(!ev.some((e) => e.type === 'rush'));
    assert.equal(shift.notes, i);
    assert.equal(shift.rush, 0);
  }

  // 5th guest triggers Live Music Rush for 8s and resets notes to 0
  shift.slots[0] = { id: 5, guest: 5, items: [0], patience: 10, maxPatience: 10 };
  shift._slotInitialCounts[0] = 1;
  const ev5 = shift.pick(0);
  assert.deepEqual(
    ev5.map((e) => e.type),
    ['pick', 'serve', 'rush']
  );
  assert.equal(shift.notes, 0);
  assert.equal(shift.rush, 8);

  // Measure rush double tip vs an identical non-rush baseline at the same streak
  const baseline = new GoatShift(3, 99);
  baseline.slots = [{ id: 1, guest: 0, items: [0], patience: 10, maxPatience: 10 }, null, null];
  baseline._slotInitialCounts = [1, 0, 0];
  baseline.streak = 5; // so serve makes streak = 6 (same as shift below)
  const normalTip = baseline.pick(0).find((e) => e.type === 'serve').tip;

  shift.slots[0] = { id: 6, guest: 0, items: [0], patience: 10, maxPatience: 10 };
  shift._slotInitialCounts[0] = 1;
  const rushTip = shift.pick(0).find((e) => e.type === 'serve').tip;
  assert.equal(rushTip, normalTip * 2);

  // Advance 2s into rush, then serve 6 more guests: rush must NOT stack or extend
  shift.tick(2.0);
  assert.ok(Math.abs(shift.rush - 6.0) < 1e-6);

  for (let j = 7; j <= 12; j++) {
    shift.slots[0] = { id: j, guest: j % 6, items: [1], patience: 10, maxPatience: 10 };
    shift._slotInitialCounts[0] = 1;
    const ev = shift.pick(1);
    assert.ok(!ev.some((e) => e.type === 'rush'), 'rush must not stack while active');
    assert.equal(shift.notes, 0, 'notes must not accumulate during active rush');
    assert.ok(Math.abs(shift.rush - 6.0) < 1e-6);
  }

  // Remaining 6s expire -> emits calm exactly once
  const calmEvents = shift.tick(6.0);
  assert.equal(calmEvents.filter((e) => e.type === 'calm').length, 1);
  assert.equal(shift.rush, 0);

  // Serving after calm starts charging notes again
  shift.slots = [{ id: 13, guest: 0, items: [2], patience: 10, maxPatience: 10 }, null, null];
  shift._slotInitialCounts = [1, 0, 0];
  const afterCalmEv = shift.pick(2);
  assert.ok(afterCalmEv.some((e) => e.type === 'serve'));
  assert.equal(shift.notes, 1);
});

test('Level 1 Open Mic stays singles early then doubles, never triples, and finishes cleanly at 45s', () => {
  const shift = new GoatShift(1, 2026);
  const spawnedOrders = [];
  for (const s of shift.slots) {
    if (s) spawnedOrders.push({ t: 0, count: s.items.length, items: s.items.slice() });
  }

  let finishedEvents = [];
  while (!shift.done) {
    const ev = shift.tick(0.1);
    for (const e of ev) {
      if (e.type === 'arrive') {
        spawnedOrders.push({ t: shift.elapsed, count: e.items.length, items: e.items.slice() });
      }
      if (e.type === 'finish') finishedEvents.push(e);
    }
    // Serve guests quickly so lots of guests spawn across the 45s shift
    const g = shift.slots.find(Boolean);
    if (g && shift.cooldown === 0) {
      shift.pick(g.items[0]);
    }
  }

  assert.equal(shift.done, true);
  assert.equal(shift.remaining, 0);
  assert.equal(finishedEvents.length, 1);

  // Early guests are singles; later guests include doubles; never triples on Level 1
  assert.equal(spawnedOrders[0].count, 1);
  assert.ok(spawnedOrders.slice(0, 3).every((o) => o.count === 1));
  assert.ok(spawnedOrders.some((o) => o.count === 2), 'Level 1 should introduce doubles');
  assert.ok(spawnedOrders.every((o) => o.count <= 2), 'Level 1 should not spawn triples');

  // Post-finish calls are no-ops
  const tipsFinal = shift.tips;
  assert.deepEqual(shift.tick(5), []);
  assert.deepEqual(shift.pick(0), []);
  assert.equal(shift.tips, tipsFinal);
});

test('large tick increments and invalid dt inputs are handled cleanly', () => {
  const shift = new GoatShift(1, 55);
  assert.deepEqual(shift.tick(0), []);
  assert.deepEqual(shift.tick(-1), []);
  assert.deepEqual(shift.tick(NaN), []);
  assert.deepEqual(shift.tick(Infinity), []);

  // Single large tick beyond duration finishes cleanly at remaining === 0
  const ev = shift.tick(120);
  assert.equal(shift.done, true);
  assert.equal(shift.remaining, 0);
  assert.equal(ev[ev.length - 1].type, 'finish');
  assert.equal(ev.filter((e) => e.type === 'finish').length, 1);
});

test('Level 4 Encore runs endlessly until 3 misses with no stars/target and gently ramping difficulty', () => {
  const shift = new GoatShift(4, 77);
  assert.equal(shift.duration, 0);
  assert.equal(shift.remaining, 0);
  assert.equal(shift.target, 0);
  assert.equal(shift.stars, 0);

  const earlyPatiences = [];
  const latePatiences = [];
  const seenIds = new Set();

  for (const s of shift.slots) {
    if (s) {
      earlyPatiences.push(s.maxPatience);
      seenIds.add(s.id);
    }
  }

  // Play cleanly for 110 seconds (longer than any timed shift) without letting anyone leave
  for (let step = 0; step < 2200; step++) {
    const ev = shift.tick(0.05);
    for (const e of ev) {
      if (e.type === 'arrive') {
        assert.ok(!seenIds.has(e.id), 'guest IDs must be unique');
        seenIds.add(e.id);
        if (shift.elapsed <= 25) earlyPatiences.push(e.maxPatience);
        if (shift.elapsed >= 85) latePatiences.push(e.maxPatience);
      }
    }
    assert.equal(shift.done, false, 'Encore must keep running while missed < 3');
    assert.equal(shift.remaining, 0);
    assert.equal(shift.duration, 0);
    assert.equal(shift.stars, 0);

    const active = shift.slots.filter(Boolean).sort((a, b) => a.patience - b.patience);
    if (active.length > 0 && step % 5 === 0) {
      shift.pick(active[0].items[0]);
    }
  }

  assert.ok(shift.tips > 1000, 'should earn substantial tips during Encore');
  assert.equal(shift.stars, 0, 'Encore has no stars');
  assert.ok(earlyPatiences.length >= 3 && latePatiences.length >= 3);

  const avg = (arr) => arr.reduce((a, v) => a + v, 0) / arr.length;
  assert.ok(
    avg(latePatiences) < avg(earlyPatiences),
    `expected Encore patience to tighten over time (early=${avg(earlyPatiences).toFixed(2)}, late=${avg(latePatiences).toFixed(2)})`
  );

  // Stop serving and verify run finishes on the exact 3rd missed guest
  let finishEvent = null;
  while (!shift.done) {
    const ev = shift.tick(0.1);
    for (const e of ev) {
      if (e.type === 'finish') finishEvent = e;
    }
  }
  assert.equal(shift.missed, 3);
  assert.ok(finishEvent);
  assert.equal(finishEvent.reason, 'missed');
  assert.equal(shift.stars, 0);
});

test('pacing and thresholds separate masher, beginner, casual, skilled, and pro players', () => {
  const masher = { mode: 'mash', tapInterval: 0.12, tag: 1 };
  const beginner = { mode: 'play', reaction: 1.45, shuffleScan: 0.45, jitter: 0.30, errorRate: 0.12, urgentBias: 0.55, tag: 2 };
  const casual = { mode: 'play', reaction: 1.12, shuffleScan: 0.38, jitter: 0.22, errorRate: 0.08, urgentBias: 0.72, tag: 3 };
  const skilled = { mode: 'play', reaction: 0.62, shuffleScan: 0.22, jitter: 0.10, errorRate: 0.02, urgentBias: 0.96, tag: 4 };
  const pro = { mode: 'play', reaction: 0.48, shuffleScan: 0.14, jitter: 0.07, errorRate: 0.005, urgentBias: 0.99, tag: 5 };

  const seeds = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15];

  for (let level = 1; level <= 3; level++) {
    const mashWins = seeds.filter((s) => simulateProfile(level, s, masher).stars >= 1).length;
    const beg1Star = seeds.filter((s) => simulateProfile(level, s, beginner).stars >= 1).length;
    const beg3Star = seeds.filter((s) => simulateProfile(level, s, beginner).stars === 3).length;
    const cas1Star = seeds.filter((s) => simulateProfile(level, s, casual).stars >= 1).length;
    const cas3Star = seeds.filter((s) => simulateProfile(level, s, casual).stars === 3).length;
    const casAvg = seeds.reduce((a, s) => a + simulateProfile(level, s, casual).tips, 0) / seeds.length;
    const skiAvg = seeds.reduce((a, s) => a + simulateProfile(level, s, skilled).tips, 0) / seeds.length;
    const pro3Star = seeds.filter((s) => simulateProfile(level, s, pro).stars === 3).length;

    assert.equal(mashWins, 0, `level ${level}: blind mashing should never earn a star`);
    if (level === 1) {
      assert.ok(beg1Star >= 12, `level 1: beginner should reliably earn 1 star (${beg1Star}/15)`);
    } else if (level === 2) {
      assert.ok(cas1Star >= 13, `level 2: casual should reliably earn 1 star (${cas1Star}/15)`);
    } else {
      assert.ok(cas1Star >= 8, `level 3: casual should have an achievable 1-star clear (${cas1Star}/15)`);
    }
    assert.equal(beg3Star, 0, `level ${level}: beginner should not casually earn 3 stars`);
    assert.equal(cas3Star, 0, `level ${level}: casual should not casually earn 3 stars`);
    assert.ok(skiAvg > casAvg, `level ${level}: skilled tips should exceed casual tips`);
    assert.equal(pro3Star, seeds.length, `level ${level}: pro play should consistently earn 3 stars`);
  }

  // Encore survival time scales monotonically with skill
  const avgSurv = (prof) =>
    seeds.slice(0, 8).reduce((a, s) => a + simulateProfile(4, s, prof).elapsed, 0) / 8;
  const begSurv = avgSurv(beginner);
  const casSurv = avgSurv(casual);
  const skiSurv = avgSurv(skilled);
  assert.ok(begSurv > 25 && begSurv < casSurv && casSurv < skiSurv);
});

test('menu rotates all twelve choices, holds outstanding requests and shuffles only on completion', () => {
  const seen = new Set();
  for (let level = 1; level <= 4; level++) {
    const game = new GoatShift(level, 20711);
    const open = new Map();
    let partial = 0, completed = 0;
    for (let turn = 0; turn < 400 && !game.done; turn++) {
      assert.deepEqual(game.tiles.slice().sort(), [0,1,2,3,4].slice(0, game.menuSize));
      assert.equal(new Set(game.menu).size, game.menuSize);
      for (const guest of game.slots.filter(Boolean)) {
        const request = guest.order.map(id => game.menu[id]);
        if (!open.has(guest.id)) open.set(guest.id, request);
        assert.deepEqual(request, open.get(guest.id), 'a pending item changed on the counter');
        request.forEach(name => seen.add(name));
      }
      const guest = game.slots.find(Boolean);
      if (guest) {
        const normal = [...game.tiles], menu = [...game.menu];
        const item = guest.items[0];
        const events = game.pick(item);
        if (events.some(e => e.type === 'serve')) {
          assert.ok(normal.every((value, index) => game.tiles[index] !== value));
          completed++;
        } else {
          assert.deepEqual(game.tiles, normal);
          assert.deepEqual(game.menu, menu);
          partial++;
        }
      }
      const positions = [...game.tiles];
      game.tick(.62);
      assert.deepEqual(game.tiles, positions);
    }
    assert.ok(partial > 0 && completed > 10);
  }
  assert.deepEqual(seen, new Set(['Muffuletta','Club Sandwich','Cuban Sandwich','Italian Sub',
    'Cream Ale','Coffee Stout','Amber Ale','Domestic Beer','Pretzel','Chips & Queso','House Burger','Pot Roast Plate']));
});

test('two pending beer requests keep their beer until the second is served', () => {
  const game = new GoatShift(3, 74);
  const beer = game.menu[1];
  game.slots = [
    {id:1, guest:0, items:[1], order:[1], patience:4, maxPatience:8},
    {id:2, guest:2, items:[1], order:[1], patience:6, maxPatience:8},
    null
  ];
  game.pick(1);
  assert.equal(game.menu[1], beer);
  assert.equal(game.slots[0], null);
  assert.deepEqual(game.slots[1].items, [1]);
  game.pick(1);
  assert.notEqual(game.menu[1], beer);
});

test('errors take $3 and 1.5s from only the most urgent customer, without a shuffle or shift time loss', () => {
  const game = new GoatShift(3, 74);
  game.tips = 9;
  game.slots = [
    {id:1, guest:0, items:[0], patience:4, maxPatience:8},
    {id:2, guest:2, items:[1], patience:2, maxPatience:8},
    null
  ];
  const layout = [...game.tiles];
  const [wrong] = game.pick(2);
  assert.equal(wrong.slot, 1);
  assert.equal(wrong.penalty, 3);
  assert.equal(wrong.timePenalty, 1.5);
  assert.equal(game.tips, 6);
  assert.equal(game.slots[0].patience, 4);
  assert.equal(game.slots[1].patience, .5);
  assert.equal(game.remaining, 60);
  assert.deepEqual(game.tiles, layout);
  game.tick(.46);
  const miss = game.pick(2);
  assert.deepEqual(miss.map(e=>e.type), ['wrong','miss']);
  assert.equal(game.missed, 1);
  assert.equal(game.slots[1], null);
  assert.deepEqual(game.tiles, layout);
  game.tick(.1);
  assert.equal(game.missed, 1);
});

test('a final wrong pick can end Encore immediately and never charges a negative tip', () => {
  const game = new GoatShift(4, 280);
  const guest = game.slots.find(Boolean);
  guest.patience = .35;
  game.tips = 1;
  game.missed = 2;
  const events = game.pick(game.tiles.find(item=>!guest.items.includes(item)));
  assert.deepEqual(events.map(e=>e.type), ['wrong','miss','finish']);
  assert.equal(events[0].penalty, 1);
  assert.equal(events[0].timePenalty, .35);
  assert.equal(game.missed, 3);
  assert.equal(game.done, true);
  assert.equal(game.tips, 0);
  assert.deepEqual(game.tick(1), []);
});
