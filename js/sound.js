// Sound design, synthesised live with the Web Audio API — no audio files.
// - engine: an F1-style engine (2 detuned saws + sub, distortion, filter, rough LFO) that revs on the grid,
//   climbs through 7 gears with shift drops, and drops an octave in slow motion
// - crowd: filtered noise bed that swells on big moments
// - sfx: overtake fly-by (Doppler), banana peel throw + slip (slide whistle, tyre squeal), start lights, fanfare…
let ctx = null;
let master = null;
let noiseBuf = null;
let enabled = true;

export function unlockAudio() {
  try {
    if (!ctx) {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      const comp = ctx.createDynamicsCompressor(); // glue + loudness, avoids clipping when everything plays at once
      comp.threshold.value = -16;
      comp.ratio.value = 4;
      master = ctx.createGain();
      master.gain.value = 0.9;
      master.connect(comp).connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume();
  } catch {
    /* audio not available */
  }
}

/** Pause all sound while the tab is hidden (the animation pauses too). */
export function pauseAudio(paused) {
  if (!ctx) return;
  if (paused) ctx.suspend();
  else if (enabled) ctx.resume();
}

function ready() {
  if (!enabled) return null;
  unlockAudio();
  return ctx;
}

function getNoise() {
  if (!noiseBuf) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return noiseBuf;
}

function tone(freq, dur = 0.15, type = 'sine', vol = 0.12, when = 0, slideTo = null) {
  const c = ready();
  if (!c) return;
  const t0 = c.currentTime + when;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(master);
  o.start(t0);
  o.stop(t0 + dur + 0.05);
}

function noise(dur, { filter = 'bandpass', freq = 1000, q = 1, vol = 0.2, when = 0, sweepTo = null, attack = 0.005 } = {}) {
  const c = ready();
  if (!c) return;
  const t0 = c.currentTime + when;
  const src = c.createBufferSource();
  src.buffer = getNoise();
  src.loop = true;
  const f = c.createBiquadFilter();
  f.type = filter;
  f.frequency.setValueAtTime(freq, t0);
  if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t0 + dur);
  f.Q.value = q;
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(f).connect(g).connect(master);
  src.start(t0, Math.random());
  src.stop(t0 + dur + 0.05);
}

/** Smoothly move an AudioParam from its current value. */
function glide(param, value, seconds, at = ctx.currentTime) {
  param.cancelScheduledValues(at);
  param.setValueAtTime(Math.max(0.0001, param.value), at);
  param.exponentialRampToValueAtTime(Math.max(0.0001, value), at + seconds);
}

/* ---------------- F1 engine ---------------- */
export const engine = (() => {
  let nodes = null;
  let gear = 0;
  let timer = 0;
  let slow = false;
  let cur = 72; // nominal engine pitch (Hz) at the end of the last scheduled sweep
  let lastGain = 0;

  const shaperCurve = (k) => {
    const c = new Float32Array(1024);
    for (let i = 0; i < c.length; i++) {
      const x = (i * 2) / c.length - 1;
      c[i] = ((1 + k) * x) / (1 + k * Math.abs(x));
    }
    return c;
  };

  // every pitch-related param, for a given nominal engine pitch
  const params = (f) => [
    [nodes.o1.frequency, f],
    [nodes.o2.frequency, f * 1.006],
    [nodes.sub.frequency, f / 2],
    [nodes.lp.frequency, Math.min(5200, f * 8)],
  ];
  function cancel(at) {
    for (const [p] of params(1)) p.cancelScheduledValues(at);
  }
  /** Schedule a pitch sweep from → to, starting at `at`. */
  function sweep(from, to, at, seconds) {
    const b = params(to);
    params(from).forEach(([p, v], i) => {
      p.setValueAtTime(v, at);
      p.exponentialRampToValueAtTime(b[i][1], at + seconds);
    });
    cur = to;
  }

  function start() {
    const c = ready();
    if (!c || nodes) return;
    const o1 = c.createOscillator();
    const o2 = c.createOscillator();
    const sub = c.createOscillator();
    o1.type = o2.type = 'sawtooth';
    sub.type = 'square';
    const lfo = c.createOscillator(); // combustion roughness
    const lfoAmt = c.createGain();
    lfo.frequency.value = 31;
    lfoAmt.gain.value = 5;
    lfo.connect(lfoAmt);
    lfoAmt.connect(o1.frequency);
    lfoAmt.connect(o2.frequency);
    const subGain = c.createGain();
    subGain.gain.value = 0.55;
    const shaper = c.createWaveShaper();
    shaper.curve = shaperCurve(9);
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 4;
    const out = c.createGain();
    out.gain.value = 0.0001;
    o1.connect(shaper);
    o2.connect(shaper);
    sub.connect(subGain).connect(shaper);
    shaper.connect(lp).connect(out).connect(master);
    [o1, o2, sub, lfo].forEach((o) => o.start());
    nodes = { o1, o2, sub, lfo, lp, out };
    cur = 72;
    sweep(72, 72, c.currentTime, 0.01);
    glide(out.gain, 0.05, 0.4);
  }

  /** Grid blip: vroom-vroom while the start lights come on. */
  function rev() {
    if (!nodes) return;
    const now = ctx.currentTime;
    cancel(now);
    sweep(cur, 300, now, 0.12);
    sweep(300, 85, now + 0.16, 0.45);
  }

  function shift() {
    if (!nodes) return;
    gear = Math.min(gear + 1, 8);
    const now = ctx.currentTime;
    const low = 190 + gear * 24;
    const high = 400 + gear * 22;
    const climb = gear < 8 ? 1.15 + gear * 0.18 : 2.4;
    // quick drop on the upshift, then climb through the rev range
    cancel(now);
    sweep(cur, low, now, 0.07);
    sweep(low, high, now + 0.08, climb);
    timer = setTimeout(shift, (climb + 0.08) * 1000);
  }

  function go() {
    if (!nodes) start();
    if (!nodes) return;
    gear = 0;
    glide(nodes.out.gain, 0.085, 0.3);
    shift();
  }

  /** Called every frame: louder towards the end, an octave lower in slow motion. */
  function update(tau, isSlow) {
    if (!nodes) return;
    if (isSlow !== slow) {
      slow = isSlow;
      const now = ctx.currentTime;
      for (const o of [nodes.o1, nodes.o2, nodes.sub]) o.detune.setTargetAtTime(slow ? -1000 : 0, now, 0.12);
    }
    const target = 0.07 + 0.05 * Math.min(1, tau);
    if (Math.abs(target - lastGain) > 0.004) {
      lastGain = target;
      nodes.out.gain.setTargetAtTime(target, ctx.currentTime, 0.5);
    }
  }

  function stop(immediate = false) {
    clearTimeout(timer);
    if (!nodes) return;
    const fade = immediate ? 0.05 : 1.6;
    const now = ctx.currentTime;
    cancel(now);
    if (!immediate) sweep(cur, 60, now, fade); // engine winds down after the flag
    const n = nodes;
    nodes = null;
    slow = false;
    lastGain = 0;
    glide(n.out.gain, 0.0001, fade, now);
    setTimeout(() => [n.o1, n.o2, n.sub, n.lfo].forEach((o) => o.stop()), fade * 1000 + 100);
  }

  return { start, rev, go, update, stop };
})();

/* ---------------- crowd ---------------- */
export const crowd = (() => {
  let n = null;
  const BED = 0.03;
  return {
    start() {
      const c = ready();
      if (!c || n) return;
      const src = c.createBufferSource();
      src.buffer = getNoise();
      src.loop = true;
      const bp = c.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 950;
      bp.Q.value = 0.5;
      const g = c.createGain();
      g.gain.value = 0.0001;
      src.connect(bp).connect(g).connect(master);
      src.start();
      glide(g.gain, BED, 1);
      n = { src, g };
    },
    cheer(level = 0.16, hold = 1.2) {
      if (!n) return;
      const now = ctx.currentTime;
      glide(n.g.gain, level, 0.25, now);
      n.g.gain.exponentialRampToValueAtTime(BED, now + 0.25 + hold);
    },
    stop() {
      if (!n) return;
      const { src, g } = n;
      n = null;
      glide(g.gain, 0.0001, 2);
      setTimeout(() => src.stop(), 2100);
    },
  };
})();

/** Turn the engine & crowd down while the voice commentator speaks, like a TV mix. */
export function duck(on) {
  if (!ctx || !master) return;
  glide(master.gain, on ? 0.35 : 0.9, on ? 0.15 : 0.6);
}

export function setSoundOn(v) {
  enabled = v;
  if (!v) {
    engine.stop(true);
    crowd.stop();
  }
}

/* ---------------- one-shot effects ---------------- */
export const sfx = {
  click: () => tone(700, 0.05, 'square', 0.04),
  light: () => tone(620, 0.16, 'square', 0.08),
  lightsOut: () => {
    noise(1.2, { filter: 'lowpass', freq: 600, sweepTo: 3000, vol: 0.18, attack: 0.05 });
    tone(1046, 0.25, 'square', 0.06);
  },
  // F1 fly-by: pitch falls as the car passes (Doppler) + air rush
  whoosh: () => {
    tone(700, 0.55, 'sawtooth', 0.04, 0, 300);
    noise(0.5, { freq: 700, sweepTo: 2400, q: 2.5, vol: 0.12, attack: 0.18 });
  },
  lead: () => tone(880, 0.08, 'triangle', 0.05),
  boost: () => {
    tone(180, 0.5, 'sawtooth', 0.08, 0, 1100);
    noise(0.45, { freq: 1500, sweepTo: 4200, q: 1.5, vol: 0.1, attack: 0.05 });
  },
  throw: () => {
    noise(0.4, { freq: 700, sweepTo: 3200, q: 4, vol: 0.12, attack: 0.08 });
    tone(500, 0.3, 'triangle', 0.05, 0, 1300); // cartoon "fwip" as the peel flies
  },
  // banana peel lands: soft "plop", cartoon slide whistle going down, tyres squealing
  slip: () => {
    tone(330, 0.09, 'sine', 0.12, 0, 170);
    tone(1700, 0.7, 'sine', 0.07, 0.05, 420);
    noise(0.75, { freq: 2900, sweepTo: 2000, q: 14, vol: 0.12, when: 0.05, attack: 0.02 });
  },
  photo: () => {
    noise(0.04, { filter: 'highpass', freq: 3000, vol: 0.3, attack: 0.001 });
    noise(0.05, { filter: 'highpass', freq: 2500, vol: 0.25, when: 0.09, attack: 0.001 });
  },
  drumroll: (secs = 1.5) => {
    for (let t = 0; t < secs; t += 0.06) tone(90 + Math.random() * 20, 0.05, 'triangle', 0.08, t);
  },
  cross: () => tone(988, 0.1, 'triangle', 0.07),
  horn: () => [440, 554, 659].forEach((f) => tone(f, 0.7, 'sawtooth', 0.04)),
  fanfare: () =>
    [523, 659, 784, 1046, 784, 1046].forEach((f, i) => tone(f, i === 5 ? 0.6 : 0.2, 'triangle', 0.11, i * 0.13)),
  sad: () =>
    [392, 370, 349, 330].forEach((f, i) =>
      tone(f, i === 3 ? 1.0 : 0.4, 'sawtooth', 0.06, i * 0.42, i === 3 ? 250 : null)
    ),
};
