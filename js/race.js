// Race engine — "Coffee Grand Prix".
// 1) planRace() draws the final finishing order FIRST (fair, crypto random),
//    then scripts a dramatic race that is guaranteed to end in that order:
//    - many overtakes: the running order is reshuffled at 11 checkpoints and slowly converges to the result
//    - a prankster (the boss) stands at the finish line and throws banana peels at racers who are about to lose places
//    - "comeback hero": the eventual winner is dead last at 64–80%, then rockets ahead
//    - "fallen leader": the eventual last place leads mid-race until a banana peel hits them
//    - turbo boosts, a live danger zone and a slow-motion photo finish
// 2) runRace() animates it in wall-clock time that matches the chosen length (28 s / 13 s), slow-mo included.

export function randFloat() {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0] / 2 ** 32;
}

export function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(randFloat() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/* ---- race lengths (ms, wall clock, slow motion included) ---- */
export const RACE_LONG = 28000; // 🎬 dramatic
export const RACE_SHORT = 13000; // ⚡ quick
/** F1 start lights before the race (ms): 5 red lights, a random hold, then lights out = race starts. */
export const LIGHTS = { first: 200, step: 350, holdMin: 300, holdMax: 800 };
export const LIGHTS_MAX_MS = LIGHTS.first + 4 * LIGHTS.step + LIGHTS.holdMax; // 2 400 ms

export const CPS = [0, 0.08, 0.16, 0.24, 0.32, 0.4, 0.48, 0.56, 0.64, 0.72, 0.8, 0.9]; // checkpoint times
const FALLEN_LEADS = [6, 7, 8, 9, 10]; // checkpoint indexes where the future loser is in front
const HERO_LAST = [8, 9, 10]; // checkpoint indexes where the future winner is dead last
const LAST_CP = CPS.length - 1;
const BASE = 0.94; // average progress per unit of race time before the final sprint
const SPREAD = 0.14; // gap between first and last at a checkpoint
export const END_TAU = 1.045;
export const SLOW_FACTOR = 0.22; // photo-finish slow motion speed
export const PEEL_LEADER_TAU = 0.8; // the big banana peel on the leader
const THROWER_LEAVES = 0.9; // the prankster runs off before the first car crosses the line

/** Monotone cubic (Fritsch–Carlson) interpolation: smooth and never goes backwards. */
export function makeInterp(points) {
  const n = points.length;
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const d = [];
  const m = new Array(n);
  for (let i = 0; i < n - 1; i++) d[i] = (ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]);
  m[0] = d[0];
  m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) {
      m[i] = m[i + 1] = 0;
      continue;
    }
    const a = m[i] / d[i];
    const b = m[i + 1] / d[i];
    const s = a * a + b * b;
    if (s > 9) {
      const k = 3 / Math.sqrt(s);
      m[i] = k * a * d[i];
      m[i + 1] = k * b * d[i];
    }
  }
  return (x) => {
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    let i = 0;
    while (x > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i];
    const t = (x - xs[i]) / h;
    const t2 = t * t;
    const t3 = t2 * t;
    return (
      (2 * t3 - 3 * t2 + 1) * ys[i] +
      (t3 - 2 * t2 + t) * h * m[i] +
      (-2 * t3 + 3 * t2) * ys[i + 1] +
      (t3 - t2) * h * m[i + 1]
    );
  };
}

export function planRace(ids) {
  const n = ids.length;
  if (n < 3) throw new Error('Need at least 3 racers');

  // The result — decided before anything moves.
  const finishOrder = shuffle(ids); // [0] = winner, [n-1] = dead last
  const losers = [finishOrder[n - 1], finishOrder[n - 2]];
  const fr = {};
  finishOrder.forEach((id, i) => (fr[id] = i));
  const hero = finishOrder[0];
  const fallen = finishOrder[n - 1];

  // Running order at each checkpoint: chaotic early, converging to the final order.
  const ranksAt = CPS.map((tau, k) => {
    if (k === 0) return shuffle(ids);
    const w = Math.pow(tau, 2.2);
    let order = ids
      .map((id) => ({ id, s: (1 - w) * randFloat() + w * (1 - fr[id] / (n - 1)) }))
      .sort((a, b) => b.s - a.s)
      .map((x) => x.id);
    const put = (id, idx) => {
      order = order.filter((x) => x !== id);
      order.splice(Math.max(0, Math.min(idx, order.length)), 0, id);
    };
    if (FALLEN_LEADS.includes(k)) put(fallen, 0);
    if (HERO_LAST.includes(k)) put(hero, n - 1);
    if (k === LAST_CP) {
      put(fallen, n - 2);
      put(hero, Math.floor(n / 2));
    }
    return order;
  });

  // Running order → progress values (0..1), never decreasing.
  const tracks = {};
  ids.forEach((id) => (tracks[id] = [[0, 0]]));
  for (let k = 1; k < CPS.length; k++) {
    ranksAt[k].forEach((id, q) => {
      const pts = tracks[id];
      const prev = pts[pts.length - 1][1];
      const v = Math.max(CPS[k] * BASE + SPREAD * (0.5 - q / (n - 1)), prev + 0.004);
      pts.push([CPS[k], v]);
    });
  }

  // Finish-line crossing times follow the drawn order. The fight for the last safe spot is a near tie.
  const ft = finishOrder.map((_, r) => 0.94 + (0.06 * r) / (n - 1));
  ft[n - 3] = ft[n - 2] - 0.006;
  finishOrder.forEach((id, r) => {
    tracks[id].push([ft[r], 1]);
    tracks[id].push([1.06, 1.035]);
  });
  const slow = [ft[n - 3] - 0.018, ft[n - 2] + 0.004];

  // Story events, one stretch at a time: the prankster at the finish line throws a banana peel
  // at the racer who is about to lose the most places, and the biggest gainer gets a turbo.
  // The last stretch (80–90%) belongs to the scripted peel on the leader and the comeback.
  const events = [{ tau: 0.002, type: 'start' }];
  const minMove = n >= 6 ? 2 : 1;
  // actual running order at checkpoint k (tracks[id][k] is the point at CPS[k])
  const rankAt = (k) => {
    const r = {};
    ids
      .slice()
      .sort((a, b) => tracks[b][k][1] - tracks[a][k][1])
      .forEach((id, i) => (r[id] = i));
    return r;
  };
  for (let k = 1; k < LAST_CP - 1; k++) {
    const late = CPS[k] >= 0.6; // hero & fallen get their own scripted moments late in the race
    const now = rankAt(k);
    const next = rankAt(k + 1);
    const moves = shuffle(ids)
      .filter((id) => !(late && (id === hero || id === fallen)))
      .map((id) => ({ id, d: now[id] - next[id] }));
    const drop = moves.reduce((a, b) => (b.d < a.d ? b : a), { d: 0 });
    const gain = moves.reduce((a, b) => (b.d > a.d ? b : a), { d: 0 });
    if (drop.id && -drop.d >= minMove) events.push({ tau: CPS[k] + 0.012, type: 'peel', id: drop.id });
    if (gain.id && gain.d >= minMove) events.push({ tau: CPS[k] + 0.045, type: 'boost', id: gain.id });
  }
  events.push({ tau: 0.5, type: 'danger' }, { tau: 0.75, type: 'danger' });
  events.push({ tau: PEEL_LEADER_TAU, type: 'peel', id: fallen, big: true });
  events.push({ tau: 0.83, type: 'comeback', id: hero });
  events.push({ tau: THROWER_LEAVES, type: 'leave' });
  events.push({ tau: slow[0], type: 'photo' });
  events.sort((a, b) => a.tau - b.tau);

  return { finishOrder, losers, hero, fallen, tracks, ft, slow, events };
}

/** Wall-clock milliseconds a race lasts for a given base duration (slow motion stretches time). */
export function realTimeMs(plan, baseMs) {
  const w = plan.slow[1] - plan.slow[0];
  return baseMs * (END_TAU - w + w / SLOW_FACTOR);
}

/** Base duration that makes the whole race last exactly `totalMs` on the clock. */
export function baseDurationFor(plan, totalMs) {
  return totalMs / realTimeMs(plan, 1);
}

/* ===================== rendering ===================== */

const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const RUN = 60; // runner (kart) width in px
const PAST = 34; // room after the finish line
const ROW_H = 26; // timing tower row height

/** A tiny F1 car in the racer's colour, with spinning wheels and a race number. */
function kartSVG(color, num) {
  const wheel = (cx) => `<g class="wheel"><circle cx="${cx}" cy="23" r="6.2" fill="#111"/>
    <circle cx="${cx}" cy="23" r="2.4" fill="#9aa0a6"/><rect x="${cx - 0.6}" y="17.3" width="1.2" height="11.4" fill="#555"/></g>`;
  return `<svg class="kart" viewBox="0 0 64 30" width="${RUN}" height="28" aria-hidden="true">
    <rect x="1" y="3" width="12" height="4" rx="1.5" fill="#1c1c1c"/>
    <rect x="4" y="6" width="4" height="11" fill="${color}"/>
    <path d="M6 14 L40 12.5 Q56 13 63 19.5 L63 22.5 L6 22.5 Z" fill="${color}" stroke="rgba(0,0,0,.4)" stroke-width="1"/>
    <path d="M22 13.6 L40 12.6 Q48 13 52 16 L22 16 Z" fill="rgba(255,255,255,.35)"/>
    <rect x="50" y="21.5" width="13.5" height="3" rx="1" fill="#1c1c1c"/>
    <circle cx="33" cy="18.8" r="3.7" fill="#fff"/>
    <text x="33" y="20.6" text-anchor="middle" font-size="5" font-weight="800" fill="#111" font-family="system-ui,sans-serif">${num}</text>
    ${wheel(14)}${wheel(51)}
  </svg>`;
}

/** Put the prankster on the finish line, level with the given lane. */
function placeThrower(arena, lane) {
  const th = arena.querySelector('.thrower');
  const line = lane?.querySelector('.finish-line');
  if (!th || !line) return;
  const a = arena.getBoundingClientRect();
  const l = line.getBoundingClientRect();
  const r = lane.getBoundingClientRect();
  th.style.left = l.right - a.left + 1 + 'px';
  th.style.top = r.top - a.top + r.height / 2 + 'px';
  th._lane = lane;
}

/**
 * Draw the track. `racers[i].cup` is ready-made SVG markup.
 * `thrower` = the prankster at the finish line: { name, cup (SVG markup), crown }.
 * @param {{live?:string, tower?:string, leader?:string}} labels
 */
export function buildTrack(arena, racers, labels = {}, thrower = null) {
  const crowd = ['🙌', '🎉', '📣', '👏', '🥳', '🙌', '📣']
    .map((e, i) => `<span style="--i:${i}">${e}</span>`)
    .join('');
  arena.innerHTML = `
    <div class="race-hud">
      <span class="live-tag">● ${esc(labels.live || 'LIVE')}</span>
      <span class="gp">☕ COFFEE GRAND PRIX</span>
      <div class="progress" role="progressbar" aria-label="race progress"><i></i></div>
      <span class="seal"></span>
      <span class="crowd" aria-hidden="true">${crowd}</span>
    </div>
    <div class="stage">
      <div class="track">${racers
        .map(
          (r, i) => `<div class="lane" data-id="${r.id}" style="--c:${r.color}">
          <div class="lane-name" title="${esc(r.name)}"><b>${i + 1}</b><span>${esc(r.name)}</span></div>
          <div class="road">
            <span class="start-line"></span><i class="mk" style="--m:.25"></i><i class="mk" style="--m:.5"></i><i class="mk" style="--m:.75"></i>
            <div class="finish-line"></div>
            <div class="runner"><span class="trail"></span><span class="car"><span class="cup">${r.cup}</span>${kartSVG(r.color, i + 1)}</span></div>
          </div>
          <div class="lane-rank"></div>
        </div>`
        )
        .join('')}</div>
      <aside class="tower" aria-label="${esc(labels.tower || 'Live timing')}">
        <div class="tower-head">⏱ ${esc(labels.tower || 'LIVE TIMING')}</div>
        <div class="tower-rows" style="height:${racers.length * ROW_H}px">${racers
          .map(
            (r, i) => `<div class="t-row" data-id="${r.id}" style="--c:${r.color};transform:translateY(${i * ROW_H}px)">
            <span class="t-pos">${i + 1}</span><span class="t-bar"></span><span class="t-name">${esc(r.name)}</span><span class="t-gap"></span></div>`
          )
          .join('')}</div>
      </aside>
    </div>
    ${
      thrower
        ? `<div class="thrower" title="${esc(thrower.name)}" aria-label="${esc(thrower.name)}">
             ${thrower.crown ? '<span class="th-crown">👑</span>' : ''}<span class="th-cup">${thrower.cup}</span><span class="th-hand">🍌</span>
           </div>`
        : ''
    }
    <div class="flash"></div>`;
  const track = arena.querySelector('.track');
  track.style.setProperty('--lanes', racers.length); // CSS sizes the lanes so the whole grid fits the screen
  fitTrack(track);
  const lanes = track.querySelectorAll('.lane');
  placeThrower(arena, lanes[Math.floor((lanes.length - 1) / 2)]);
}

/** Size the track to its lanes: road length for the cars, and a car scale that matches the lane height. */
function fitTrack(track) {
  const road = track.querySelector('.road');
  const usable = Math.max(60, (road?.clientWidth || 0) - RUN - PAST);
  track.style.setProperty('--usable', usable + 'px');
  track.style.setProperty('--finish-x', usable + RUN + 'px');
  const laneH = track.querySelector('.lane')?.clientHeight || 56;
  track.style.setProperty('--k', Math.max(0.65, Math.min(1.25, (laneH - 4) / 52)).toFixed(3));
  return usable;
}

function medal(place, n) {
  if (place > n - 2) return '💸';
  return place === 1 ? '🥇' : place === 2 ? '🥈' : place === 3 ? '🥉' : '#' + place;
}

const FX_MS = { boost: 1500, comeback: 2600 };
const STEP_MS = 260; // prankster runs along the finish line to the target lane
const FLIGHT_MS = 620; // banana peel flight time
const PACE_REF_MS = 20000; // races shorter than this throw faster, so every peel still flies on time

/** How long the prankster needs per banana peel (run to the lane + flight) in a race of `totalMs`. */
export function throwTiming(totalMs) {
  const pace = Math.min(1, totalMs / PACE_REF_MS);
  return { step: STEP_MS * pace, flight: FLIGHT_MS * pace };
}

function centerIn(arena, el) {
  const a = arena.getBoundingClientRect();
  const r = el.getBoundingClientRect();
  return { x: r.left - a.left + r.width / 2, y: r.top - a.top + r.height / 2 };
}

function spawn(arena, cls, text, at) {
  const el = document.createElement('div');
  el.className = cls;
  el.textContent = text;
  el.style.left = at.x + 'px';
  el.style.top = at.y + 'px';
  arena.appendChild(el);
  return el;
}

/** Throw an emoji in an arc from one point to another; resolves on impact. */
function throwProjectile(arena, from, to, emoji, ms = FLIGHT_MS) {
  const el = spawn(arena, 'proj', emoji, { x: 0, y: 0 });
  const mid = { x: (from.x + to.x) / 2, y: Math.min(from.y, to.y) - 60 };
  const anim = el.animate(
    [
      { transform: `translate(${from.x}px, ${from.y}px) rotate(0deg) scale(.7)` },
      { transform: `translate(${mid.x}px, ${mid.y}px) rotate(-360deg) scale(1.3)` },
      { transform: `translate(${to.x}px, ${to.y}px) rotate(-720deg) scale(.9)` },
    ],
    { duration: ms, easing: 'cubic-bezier(.3,.1,.6,1)' }
  );
  return anim.finished.then(() => el.remove());
}

export function runRace({
  arena,
  racers,
  plan,
  labels = {},
  thrower = null,
  totalMs = 35000,
  onEvent = () => {},
  onFrame = () => {},
  onOvertake = () => {},
  onFinish = () => {},
}) {
  buildTrack(arena, racers, labels, thrower);
  const duration = baseDurationFor(plan, totalMs);
  const { step: stepMs, flight: flightMs } = throwTiming(totalMs);
  const n = racers.length;
  const track = arena.querySelector('.track');
  const bar = arena.querySelector('.progress i');
  const throwerEl = arena.querySelector('.thrower');
  throwerEl?.style.setProperty('--step', stepMs + 'ms');
  const els = {};
  for (const r of racers) {
    const lane = track.querySelector(`.lane[data-id="${r.id}"]`);
    const row = arena.querySelector(`.t-row[data-id="${r.id}"]`);
    els[r.id] = {
      lane,
      runner: lane.querySelector('.runner'),
      rank: lane.querySelector('.lane-rank'),
      row,
      pos: row.querySelector('.t-pos'),
      gap: row.querySelector('.t-gap'),
    };
  }
  const interps = {};
  racers.forEach((r) => (interps[r.id] = makeInterp(plan.tracks[r.id])));

  let usable = 100;
  const measure = () => {
    usable = fitTrack(track);
    if (throwerEl?._lane) placeThrower(arena, throwerEl._lane);
  };
  measure();
  const ro = new ResizeObserver(measure);
  ro.observe(track);

  let tau = 0;
  let last = 0;
  let evIdx = 0;
  let leader = null;
  let leaderAt = 0;
  let place = 0;
  let raf = 0;
  let liveOrder = [];
  let prevKey = '';
  let lastPass = 0;
  let lastGap = 0;
  const done = new Map();

  function flashFx(id, cls, ms) {
    const e = els[id];
    e.runner.classList.remove(cls);
    void e.runner.offsetWidth; // restart the animation if it is already running
    e.runner.classList.add(cls);
    clearTimeout(e['_' + cls]);
    e['_' + cls] = setTimeout(() => e.runner.classList.remove(cls), ms);
  }

  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  /** The prankster runs to the lane, throws a banana peel that lands on the car → the car spins out. */
  async function throwPeel(ev) {
    if (!throwerEl || !throwerEl.isConnected || tau >= THROWER_LEAVES) return;
    const e = els[ev.id];
    placeThrower(arena, e.lane);
    await wait(stepMs);
    if (!throwerEl.isConnected) return;
    throwerEl.classList.remove('throwing');
    void throwerEl.offsetWidth;
    throwerEl.classList.add('throwing');
    onEvent({ type: 'toss', id: ev.id, n });
    // aim where the car will be when the peel lands
    const later = tau + flightMs / duration;
    const dx = (Math.min(interps[ev.id](later), 1.045) - Math.min(interps[ev.id](tau), 1.045)) * usable;
    const car = centerIn(arena, e.runner);
    const to = { x: car.x + dx + 10, y: car.y + 8 };
    const hand = centerIn(arena, throwerEl);
    await throwProjectile(arena, { x: hand.x - 6, y: hand.y - 14 }, to, '🍌', flightMs);
    if (!throwerEl.isConnected) return;
    const peel = spawn(arena, 'peel', '🍌', to);
    setTimeout(() => peel.remove(), 1500);
    flashFx(ev.id, 'fx-banana', 1500);
    onEvent({ type: 'slip', id: ev.id, big: !!ev.big, n });
  }
  let throws = Promise.resolve();

  function fire(ev) {
    if (ev.type === 'danger') ev = { ...ev, ids: liveOrder.slice(-2).map((x) => x.id) };
    if (ev.type === 'peel') throws = throws.then(() => throwPeel(ev)).catch((err) => console.warn(err)); // one at a time
    else if (ev.type === 'leave') throwerEl?.classList.add('gone');
    else if (ev.id && FX_MS[ev.type]) flashFx(ev.id, 'fx-' + ev.type, FX_MS[ev.type]);
    onEvent({ ...ev, n });
  }

  function frame(now) {
    if (!last) last = now;
    const dt = Math.min(100, now - last); // cap so a frozen tab doesn't teleport everyone
    last = now;
    const slow = tau > plan.slow[0] && tau < plan.slow[1];
    arena.classList.toggle('slowmo', slow);
    tau += (dt / duration) * (slow ? SLOW_FACTOR : 1);
    if (bar) bar.style.width = Math.min(100, tau * 100) + '%';
    onFrame(tau, slow);

    const ps = racers.map((r) => ({ id: r.id, p: interps[r.id](tau) }));
    for (const { id, p } of ps) {
      els[id].runner.style.transform = `translateX(${Math.min(p, 1.045) * usable}px)`;
      if (p >= 1 && !done.has(id)) {
        done.set(id, ++place);
        els[id].lane.classList.add('done');
        els[id].rank.textContent = medal(place, n);
        fire({ type: 'cross', id, place });
      }
    }
    liveOrder = ps.slice().sort((a, b) => {
      const da = done.get(a.id);
      const db = done.get(b.id);
      if (da && db) return da - db;
      if (da) return -1;
      if (db) return 1;
      return b.p - a.p;
    });

    const showGap = now - lastGap > 180;
    if (showGap) lastGap = now;
    const lead = liveOrder[0].p;
    liveOrder.forEach((x, i) => {
      const e = els[x.id];
      if (!done.has(x.id)) e.rank.textContent = i + 1;
      const danger = tau > 0.15 && i >= n - 2;
      e.lane.classList.toggle('danger', danger);
      e.lane.classList.toggle('leading', i === 0 && done.size === 0);
      e.row.style.transform = `translateY(${i * ROW_H}px)`;
      e.row.classList.toggle('danger', danger);
      e.pos.textContent = i + 1;
      if (showGap) {
        e.gap.textContent = done.has(x.id)
          ? '🏁'
          : i === 0
            ? labels.leader || 'Leader'
            : '+' + (((lead - x.p) / BASE) * (duration / 1000)).toFixed(3);
      }
    });

    // overtakes → whoosh (throttled)
    const key = liveOrder.map((x) => x.id).join();
    if (tau > 0.03 && key !== prevKey && now - lastPass > 650) {
      lastPass = now;
      onOvertake();
    }
    prevKey = key;

    if (tau > 0.06 && tau < 0.88 && liveOrder[0].id !== leader && now - leaderAt > 1800) {
      leader = liveOrder[0].id;
      leaderAt = now;
      fire({ type: 'lead', id: leader });
    }
    while (evIdx < plan.events.length && plan.events[evIdx].tau <= tau) fire(plan.events[evIdx++]);

    if (tau >= END_TAU) {
      ro.disconnect();
      arena.classList.remove('slowmo', 'running');
      track.classList.remove('running');
      plan.losers.forEach((id) => els[id].lane.classList.add('loser'));
      onFinish();
      return;
    }
    raf = requestAnimationFrame(frame);
  }

  return {
    start() {
      track.classList.add('running');
      arena.classList.add('running');
      raf = requestAnimationFrame(frame);
    },
    stop() {
      cancelAnimationFrame(raf);
      ro.disconnect();
    },
  };
}
