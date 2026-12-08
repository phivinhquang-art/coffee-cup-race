// Browser test runner — open tests.html. No build tools needed.
import { settle, orderTotal, toK, fmt } from './calc.js';
import { priceK, allDrinkIds } from './menu.js';
import { planRace, makeInterp, END_TAU, CPS, realTimeMs, baseDurationFor, throwTiming, RACE_LONG, RACE_SHORT, LIGHTS, LIGHTS_MAX_MS } from './race.js';
import { sha256Hex, sealResult, verifySeal } from './seal.js';
import { plain } from './voice.js';
import { tIn } from './i18n.js';

const out = document.getElementById('out');
let pass = 0;
let fail = 0;
function test(name, fn) {
  const li = document.createElement('li');
  try {
    fn();
    pass++;
    li.className = 'pass';
    li.textContent = '✔ ' + name;
  } catch (e) {
    fail++;
    li.className = 'fail';
    li.textContent = '✘ ' + name + ' — ' + e.message;
  }
  out.appendChild(li);
}
function eq(a, b, msg = '') {
  if (a !== b) throw new Error(`${msg} expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`);
}
function ok(c, msg) {
  if (!c) throw new Error(msg || 'assertion failed');
}

/* ---- settle ---- */
test('735k bill: boss 500k, losers 118k + 117k', () => {
  const r = settle({ total: 735000, bossCap: 500000 });
  eq(r.bossPays, 500000);
  eq(r.payer1, 118000);
  eq(r.payer2, 117000);
  ok(r.check);
});
test('1.000.000 bill: 500k + 250k + 250k', () => {
  const r = settle({ total: 1000000 });
  eq(r.bossPays, 500000);
  eq(r.payer1, 250000);
  eq(r.payer2, 250000);
});
test('Bill under boss budget: losers pay 0, surplus reported', () => {
  const r = settle({ total: 400000, bossCap: 500000 });
  eq(r.bossPays, 400000);
  eq(r.payer1, 0);
  eq(r.payer2, 0);
  eq(r.surplus, 100000);
});
test('Bill exactly 500k', () => {
  const r = settle({ total: 500000 });
  eq(r.payer1 + r.payer2, 0);
  eq(r.surplus, 0);
});
test('501k: last place pays the single 1.000 ₫', () => {
  const r = settle({ total: 501000 });
  eq(r.payer1, 1000);
  eq(r.payer2, 0);
});
test('Zero / negative / garbage totals are safe', () => {
  eq(settle({ total: 0 }).payer1, 0);
  eq(settle({ total: -5000 }).total, 0);
  eq(settle({ total: 'abc' }).total, 0);
});
test('Custom boss budget 300k', () => {
  const r = settle({ total: 900000, bossCap: 300000 });
  eq(r.bossPays, 300000);
  eq(r.payer1 + r.payer2, 600000);
});
test('Fuzz 5.000 bills: sum always exact, shares differ by ≤ 1.000 ₫', () => {
  for (let i = 0; i < 5000; i++) {
    const total = Math.floor(Math.random() * 3000) * 1000;
    const cap = Math.floor(Math.random() * 1000) * 1000;
    const r = settle({ total, bossCap: cap });
    ok(r.check, `sum mismatch for ${total}/${cap}`);
    ok(r.payer1 >= r.payer2 && r.payer1 - r.payer2 <= 1000, `unfair split ${total}/${cap}`);
    ok(r.payer1 % 1000 === 0 && r.payer2 % 1000 === 0, 'not rounded to 1.000');
    ok(r.bossPays <= cap, 'boss pays over budget');
  }
});

/* ---- orders & menu ---- */
test('orderTotal skips undecided and non-drinkers, adds extras', () => {
  const orders = [
    { drink: 'latte', priceK: 95 },
    { drink: 'none', priceK: 95 },
    { drink: '', priceK: 0 },
    { drink: 'americano', priceK: 75 },
  ];
  eq(orderTotal(orders, 50), 95000 + 75000 + 50000);
});
test('toK sanitises input', () => {
  eq(toK('85'), 85);
  eq(toK(''), 0);
  eq(toK('-3'), 0);
  eq(toK('12.6'), 13);
});
test('priceK follows the Starbucks VN 2026 list (Tall/Grande/Venti)', () => {
  eq(priceK('americano', 'T'), 65);
  eq(priceK('americano', 'G'), 77);
  eq(priceK('latte', 'V'), 99);
  eq(priceK('javachip', 'G'), 112);
  eq(priceK('unknown', 'G'), 0);
});
test('Every menu item steps up exactly 12k per size', () => {
  for (const id of allDrinkIds()) {
    eq(priceK(id, 'G') - priceK(id, 'T'), 12, id);
    eq(priceK(id, 'V') - priceK(id, 'G'), 12, id);
  }
});
test('Every menu item has 3 increasing prices', () => {
  for (const id of allDrinkIds()) ok(priceK(id, 'T') < priceK(id, 'G') && priceK(id, 'G') < priceK(id, 'V'), id);
});
test('fmt formats Vietnamese style', () => {
  eq(fmt(735000).replace(/\s/g, ' '), '735.000 ₫');
});

/* ---- race engine ---- */
function crossTime(f) {
  let lo = 0;
  let hi = END_TAU;
  for (let i = 0; i < 50; i++) {
    const mid = (lo + hi) / 2;
    if (f(mid) >= 1) hi = mid;
    else lo = mid;
  }
  return hi;
}
test('Race: 300 random races finish exactly in the drawn order; losers = last 2', () => {
  for (let run = 0; run < 300; run++) {
    const n = 3 + (run % 13);
    const ids = Array.from({ length: n }, (_, i) => 'p' + i);
    const plan = planRace(ids);
    eq(new Set(plan.finishOrder).size, n, 'finish order not a permutation');
    eq(plan.losers[0], plan.finishOrder[n - 1]);
    eq(plan.losers[1], plan.finishOrder[n - 2]);
    const times = plan.finishOrder.map((id) => crossTime(makeInterp(plan.tracks[id])));
    for (let i = 1; i < n; i++) ok(times[i] > times[i - 1], `run ${run}: crossing order broken at ${i}`);
  }
});
test('Race: runners never move backwards', () => {
  for (let run = 0; run < 100; run++) {
    const ids = Array.from({ length: 3 + (run % 13) }, (_, i) => 'p' + i);
    const plan = planRace(ids);
    for (const id of ids) {
      const f = makeInterp(plan.tracks[id]);
      let prev = -1;
      for (let x = 0; x <= END_TAU; x += 0.002) {
        const v = f(x);
        ok(v >= prev - 1e-9, `moved backwards at ${x}`);
        prev = v;
      }
    }
  }
});
test('Race: comeback hero is last at 80% and still wins', () => {
  const ids = Array.from({ length: 8 }, (_, i) => 'p' + i);
  const plan = planRace(ids);
  const at80 = ids.map((id) => ({ id, p: makeInterp(plan.tracks[id])(0.8) })).sort((a, b) => a.p - b.p);
  eq(at80[0].id, plan.hero, 'hero not last at 80%');
  eq(plan.finishOrder[0], plan.hero);
});
test('Race: lasts exactly 28 s or 13 s on the clock (slow-mo included)', () => {
  eq(RACE_LONG, 28000);
  eq(RACE_SHORT, 13000);
  for (let run = 0; run < 50; run++) {
    const plan = planRace(Array.from({ length: 3 + (run % 13) }, (_, i) => 'p' + i));
    for (const ms of [RACE_LONG, RACE_SHORT]) {
      const real = realTimeMs(plan, baseDurationFor(plan, ms));
      ok(Math.abs(real - ms) < 1, `${ms} ms race took ${real} ms`);
    }
  }
});
test('Start lights are short: lights out at most 2.4 s after pressing START, after a random hold', () => {
  ok(LIGHTS_MAX_MS <= 2400, `lights take up to ${LIGHTS_MAX_MS} ms`);
  ok(LIGHTS.holdMax > LIGHTS.holdMin && LIGHTS.holdMin > 0, 'the hold before lights out must be random');
});
test('Race: banana throws never pile up, even in the 13 s race (the big one flies on time)', () => {
  for (let run = 0; run < 300; run++) {
    const plan = planRace(Array.from({ length: 3 + (run % 13) }, (_, i) => 'p' + i));
    for (const ms of [RACE_LONG, RACE_SHORT]) {
      const { step, flight } = throwTiming(ms);
      const cost = (step + flight) / baseDurationFor(plan, ms); // one throw, in race time
      const leave = plan.events.find((e) => e.type === 'leave').tau;
      let free = 0; // when the prankster is free again (throws go one at a time)
      for (const ev of plan.events.filter((e) => e.type === 'peel')) {
        const start = Math.max(ev.tau, free);
        free = start + cost;
        if (ev.big) ok(start - ev.tau < 0.02, `run ${run} (${ms} ms): big peel late by ${(start - ev.tau).toFixed(3)}`);
        ok(free < leave, `run ${run} (${ms} ms): a peel would still be flying when the prankster leaves`);
      }
    }
  }
});
test('Race: banana peels hit racers who then lose places, and the leader at 80%', () => {
  for (let run = 0; run < 300; run++) {
    const ids = Array.from({ length: 3 + (run % 13) }, (_, i) => 'p' + i);
    const plan = planRace(ids);
    const f = Object.fromEntries(ids.map((id) => [id, makeInterp(plan.tracks[id])]));
    const rankAt = (id, x) => ids.filter((o) => f[o](x) > f[id](x)).length;
    const peels = plan.events.filter((e) => e.type === 'peel');
    for (const ev of peels) {
      ok(ids.includes(ev.id), 'peel on unknown racer');
      // regular peels fly 1.2% after a checkpoint; the racer must be further back at the next checkpoint (+8%)
      if (!ev.big) ok(rankAt(ev.id, ev.tau + 0.068) > rankAt(ev.id, ev.tau - 0.012), `run ${run}: peeled racer did not drop`);
    }
    const big = peels.filter((e) => e.big);
    eq(big.length, 1, 'one scripted peel on the leader');
    eq(big[0].id, plan.fallen);
    eq(rankAt(plan.fallen, big[0].tau), 0, 'the big peel must hit the leader');
    const leave = plan.events.find((e) => e.type === 'leave');
    ok(leave && peels.every((e) => e.tau < leave.tau - 0.05), 'prankster must finish throwing before leaving');
    ok(leave.tau < plan.ft[0], 'prankster must leave before the first car crosses');
  }
});
test('Race (11 players): lots of overtakes and action', () => {
  let swaps = 0;
  let actions = 0;
  const N = 200;
  const ids = Array.from({ length: 11 }, (_, i) => 'p' + i);
  for (let run = 0; run < N; run++) {
    const plan = planRace(ids);
    const f = Object.fromEntries(ids.map((id) => [id, makeInterp(plan.tracks[id])]));
    let prev = null;
    for (let x = 0.03; x < CPS[CPS.length - 1]; x += 0.005) {
      const order = ids.slice().sort((a, b) => f[b](x) - f[a](x));
      if (prev) order.forEach((id, i) => (swaps += prev[i] !== id ? 0.5 : 0));
      prev = order;
    }
    actions += plan.events.filter((e) => e.type === 'peel').length;
  }
  ok(swaps / N >= 40, `only ${(swaps / N).toFixed(1)} position changes per race`);
  ok(actions / N >= 7, `only ${(actions / N).toFixed(1)} banana peels per race`);
});
test('Race: winner distribution is roughly uniform (fairness)', () => {
  const counts = [0, 0, 0, 0];
  const N = 4000;
  for (let i = 0; i < N; i++) counts[+planRace(['0', '1', '2', '3']).losers[0]]++;
  for (const c of counts) ok(Math.abs(c / N - 0.25) < 0.04, 'biased: ' + counts.join(','));
});

/* ---- voice commentator ---- */
test('Voice: commentary lines are cleaned (no HTML, no emoji) before being read aloud', () => {
  eq(plain('😱 <b>Kim</b> hits the leader <b>Nam</b> with a banana peel 🍌!'), 'Kim hits the leader Nam with a banana peel!');
  eq(plain('📸 PHOTO FINISH! Fighting for the last safe spot!'), 'PHOTO FINISH! Fighting for the last safe spot!');
  eq(plain('<b>Tom &amp; Jerry</b> — go'), 'Tom & Jerry, go');
});
test('Voice: always speaks English, whatever the screen language', () => {
  for (const key of ['c_start', 'c_lead', 'c_peel', 'c_peel_leader', 'c_comeback', 'c_danger', 'c_photo', 'c_win', 'c_loser', 'payers_msg', 'voice_hello']) {
    const s = plain(tIn('en', key, { n: 3, name: 'Nam', boss: 'Kim', a: 'A', b: 'B' }));
    ok(s && /^[\x20-\x7E’]+$/.test(s), `${key} is not plain English: "${s}"`);
  }
});

/* ---- fairness seal (async) ---- */
async function testAsync(name, fn) {
  try {
    await fn();
    test(name, () => {});
  } catch (e) {
    test(name, () => {
      throw e;
    });
  }
}
await testAsync('SHA-256 matches the standard test vector', async () => {
  eq(await sha256Hex('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
});
await testAsync('Seal verifies the real result and rejects a tampered one', async () => {
  const seal = await sealResult(['An', 'Binh', 'Chi']);
  ok(await verifySeal(seal), 'honest seal should verify');
  ok(!(await verifySeal({ ...seal, msg: seal.msg.replace('An>Binh', 'Binh>An') })), 'tampered order must fail');
});

document.getElementById('summary').textContent = `${fail ? '❌' : '✅'} ${pass} passed, ${fail} failed`;
document.getElementById('summary').className = fail ? 'fail' : 'pass';
