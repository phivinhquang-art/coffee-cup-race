// Coffee Cup Race — UI controller.
// State lives in one object `S` (persisted to localStorage). Each step has a render function;
// all user actions go through event delegation on `data-*` attributes.
import { t, tIn, setLang } from './i18n.js';
import { MENU, SIZES, SIZE_NAMES, priceK, drinkLabel, allDrinkIds, cupStyle } from './menu.js';
import { settle, fmt, orderTotal, toK } from './calc.js';
import { planRace, runRace, buildTrack, randFloat, RACE_LONG, RACE_SHORT, LIGHTS } from './race.js';
import { sealResult, verifySeal } from './seal.js';
import { sfx, engine, crowd, setSoundOn, unlockAudio, pauseAudio, duck } from './sound.js';
import { initVoice, setVoiceLang, setVoiceOn, say, hush, hasVoice, voiceSupported } from './voice.js';
import { resultImage } from './share.js';
import { confetti } from './confetti.js';
import { cupSVG } from './cup.js';

const KEY = 'coffee-cup-race-v2';
// Same team as the reference app; Kim is the leader (boss).
const DEFAULT_NAMES = ['Kim', 'Thanh', 'Giang', 'Hieu', 'Quang', 'Nam', 'Thinh', 'Nhung', 'Cuc', 'S Linh', 'B Linh'];
// names used by earlier versions, so a browser that saved them shows the new ones
const RENAMED = { Tlinh: 'S Linh', Mlinh: 'B Linh', 'Small Linh': 'S Linh', 'Big Linh': 'B Linh' };
const COLORS = ['#e76f51', '#2a9d8f', '#e9b949', '#8e7dbe', '#f4a261', '#3a86ff', '#ff4d8d', '#06d6a0', '#a1887f', '#118ab2', '#ef476f', '#7cb518', '#ff9f1c', '#6a4c93', '#00b4d8', '#d4a373'];
const STEP_ICONS = ['👥', '🧾', '🏁', '💰'];
const STEP_KEYS = ['step_players', 'step_order', 'step_race', 'step_settle'];
const VOICE_LANG = 'en'; // the voice commentator always speaks English, whatever the screen language

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const uid = () => Math.random().toString(36).slice(2, 9);
const view = $('#view');
let racing = false;

/* ================= state ================= */
function defaultPlayers() {
  return DEFAULT_NAMES.map((name, i) => ({ id: uid(), name, active: true, boss: i === 0 }));
}
function defaultState() {
  return {
    lang: 'en', // English by default; VI / KO one click away
    theme: 'light',
    sound: true,
    voice: true, // voice commentator (needs a text-to-speech voice for the current language)
    step: 1,
    players: defaultPlayers(),
    orders: {},
    extraK: 0,
    actualK: null,
    bossCapK: 500,
    excludeNonDrinkers: true,
    excludeLastLosers: false,
    raceDur: RACE_LONG,
    lastLosers: [],
    history: [],
    race: null,
  };
}
function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = { ...defaultState(), ...JSON.parse(raw) };
      // only two race lengths exist; a length saved by an older version maps to the nearest one
      s.raceDur = +s.raceDur && s.raceDur <= 20000 ? RACE_SHORT : RACE_LONG;
      s.players.forEach((p) => (p.name = RENAMED[p.name] ?? p.name));
      return s;
    }
  } catch {
    /* corrupted storage → start fresh */
  }
  return defaultState();
}
function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(S));
  } catch {
    /* private mode / quota — the app still works, it just won't remember */
  }
}
let S = load();

/* ================= derived helpers ================= */
const activePlayers = () => S.players.filter((p) => p.active);
const bossPlayer = () => S.players.find((p) => p.boss);
const colorOf = (id) => COLORS[Math.max(0, S.players.findIndex((p) => p.id === id)) % COLORS.length];
const nameOf = (id) => S.players.find((p) => p.id === id)?.name ?? S.race?.names?.[id] ?? '?';
const orderOf = (id) => S.orders[id] || { drink: '', size: 'G', priceK: 0 };
const hasDrink = (o) => !!o.drink && o.drink !== 'none';
const itemsTotal = () => orderTotal(activePlayers().map((p) => orderOf(p.id)), S.extraK);
const billTotal = () => (S.actualK != null ? toK(S.actualK) * 1000 : itemsTotal());
const currentSettle = () => settle({ total: billTotal(), bossCap: toK(S.bossCapK) * 1000 });
const cupFor = (id, size = 40) =>
  cupSVG({ color: colorOf(id), label: nameOf(id), size, ...cupStyle(orderOf(id).drink) });

function eligibleRacers() {
  return activePlayers().filter(
    (p) =>
      !p.boss &&
      !(S.excludeNonDrinkers && orderOf(p.id).drink === 'none') &&
      !(S.excludeLastLosers && S.lastLosers.includes(p.id))
  );
}

/* ================= chrome ================= */
function applyChrome() {
  setLang(S.lang);
  setSoundOn(S.sound);
  setVoiceLang(VOICE_LANG);
  setVoiceOn(S.sound && S.voice);
  document.documentElement.lang = S.lang;
  document.title = `☕ Coffee Cup Race — ${t('subtitle')}`;
  document.documentElement.dataset.theme = S.theme;
  document.querySelectorAll('[data-i18n]').forEach((el) => (el.textContent = t(el.dataset.i18n)));
  document.querySelectorAll('[data-lang]').forEach((b) => {
    b.classList.toggle('on', b.dataset.lang === S.lang);
    b.setAttribute('aria-pressed', b.dataset.lang === S.lang);
  });
  const snd = $('#btnSound');
  snd.textContent = S.sound ? '🔊' : '🔇';
  snd.title = snd.ariaLabel = t('sound');
  const th = $('#btnTheme');
  th.textContent = S.theme === 'dark' ? '☀️' : '🌙';
  th.title = th.ariaLabel = t('theme');
}

function renderSteps() {
  $('#steps').innerHTML = STEP_KEYS.map(
    (k, i) => `<button class="step ${S.step === i + 1 ? 'active' : ''} ${i + 1 < S.step ? 'done' : ''}" data-go="${i + 1}"
        ${S.step === i + 1 ? 'aria-current="step"' : ''}>
        <span class="num">${i + 1 < S.step ? '✓' : i + 1}</span><span class="ic">${STEP_ICONS[i]}</span><span class="lbl">${t(k)}</span></button>`
  ).join('<span class="step-line" aria-hidden="true"></span>');
}

function render() {
  applyChrome();
  renderSteps();
  [renderPlayers, renderOrder, renderRace, renderSettle][S.step - 1]();
  save();
}

let toastTimer;
function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
}

const moneyInput = (field, value, extra = '') =>
  `<span class="money-in"><input type="number" inputmode="numeric" min="0" step="1" data-field="${field}" value="${value ?? ''}" ${extra}><em>.000 ₫</em></span>`;
const backBtn = () => `<button class="btn ghost" data-go="${S.step - 1}">← ${t('back')}</button>`;

/* ================= step 1: players ================= */
function renderPlayers() {
  const act = activePlayers().length;
  const heroCups = activePlayers()
    .filter((p) => !p.boss)
    .slice(0, 5)
    .map((p, i) => `<span class="hero-cup" style="--i:${i}">${cupFor(p.id, 46)}</span>`)
    .join('');
  view.innerHTML = `
  <section class="hero">
    <div class="hero-text">
      <h2>${t('hero_title')}</h2>
      <p>${t('hero_sub')}</p>
      <ol class="how">${STEP_KEYS.map((k, i) => `<li><b>${i + 1}</b>${STEP_ICONS[i]} ${t(k)}</li>`).join('')}</ol>
    </div>
    <div class="hero-cups" aria-hidden="true">${heroCups}</div>
  </section>

  <section class="card">
    <div class="card-head"><h2>👥 ${t('players_title')}</h2><span class="pill">${t('n_playing', { n: act })}</span></div>
    <p class="muted">${t('players_hint')}</p>
    <div class="player-grid">${S.players.map(playerTile).join('')}</div>
    <form class="add-row" id="addForm"><input id="newName" placeholder="${t('add_placeholder')}" maxlength="16" aria-label="${t('add_placeholder')}"><button class="btn">${t('add')}</button></form>
    <div class="row-btns">
      <button class="btn ghost sm" data-act="all">${t('select_all')}</button>
      <button class="btn ghost sm" data-act="none">${t('select_none')}</button>
      <button class="btn ghost sm" data-act="resetPlayers">↺ ${t('reset_default')}</button>
    </div>
  </section>

  <section class="card">
    <h2>📜 ${t('rules_title')}</h2>
    <div class="rule-box">${t('rule_text', { cap: fmt(toK(S.bossCapK) * 1000) })}</div>
    <label class="opt"><span>👑 ${t('boss_budget')}</span>${moneyInput('bossCapK', S.bossCapK)}</label>
    <label class="opt"><input type="checkbox" data-opt="excludeNonDrinkers" ${S.excludeNonDrinkers ? 'checked' : ''}><span>${t('ex_non')}</span></label>
    <label class="opt"><input type="checkbox" data-opt="excludeLastLosers" ${S.excludeLastLosers ? 'checked' : ''}><span>${t('ex_last')}
      ${S.lastLosers.length ? `<b>(${S.lastLosers.map((id) => esc(nameOf(id))).join(', ')})</b>` : `<i class="muted">${t('none_yet')}</i>`}</span></label>
  </section>
  <div class="actions"><button class="btn primary big" data-go="2">${t('next_order')} →</button></div>`;
}

function playerTile(p) {
  return `<div class="player ${p.active ? '' : 'off'} ${p.boss ? 'boss' : ''}" data-id="${p.id}" style="--c:${colorOf(p.id)}">
    <label class="chk"><input type="checkbox" data-act="toggle" ${p.active ? 'checked' : ''} aria-label="${esc(p.name)}"><span class="box"></span></label>
    <span class="mini-cup">${cupFor(p.id, 22)}</span>
    <input class="name" data-act="rename" value="${esc(p.name)}" maxlength="16" aria-label="${esc(p.name)}">
    ${p.boss ? `<span class="tag">${t('leader_tag')}</span>` : ''}
    <button class="crown ${p.boss ? 'on' : ''}" data-act="boss" title="${t('set_boss')}" aria-label="${t('set_boss')}" aria-pressed="${p.boss}">👑</button>
    <button class="del" data-act="del" title="${t('remove')}" aria-label="${t('remove')} ${esc(p.name)}">✕</button>
  </div>`;
}

/* ================= step 2: order ================= */
function orderRow(p) {
  const o = orderOf(p.id);
  const off = !hasDrink(o);
  const opts =
    `<option value="">${t('choose_drink')}</option><option value="none" ${o.drink === 'none' ? 'selected' : ''}>🚫 ${t('no_drink')}</option>` +
    MENU.map(
      (c) =>
        `<optgroup label="${t('cat_' + c.cat)}">${c.items
          .map((d) => `<option value="${d.id}" ${o.drink === d.id ? 'selected' : ''}>${d.name} · ${d.p[1]}k</option>`)
          .join('')}</optgroup>`
    ).join('');
  return `<div class="order ${o.drink ? 'chosen' : ''}" data-id="${p.id}" style="--c:${colorOf(p.id)}">
    <div class="o-name"><span class="o-cup">${cupFor(p.id, 28)}</span><span class="o-txt">${esc(p.name)}${p.boss ? ' 👑' : ''}</span></div>
    <select data-act="drink" aria-label="${t('drink')} — ${esc(p.name)}">${opts}</select>
    <div class="seg" role="group" aria-label="size">${SIZES.map(
      (s) => `<button type="button" data-act="size" data-size="${s}" class="${o.size === s ? 'on' : ''}" title="${SIZE_NAMES[s]}" ${off ? 'disabled' : ''}>${s}</button>`
    ).join('')}</div>
    <span class="money-in sm"><input type="number" inputmode="numeric" min="0" step="1" data-act="price" value="${off ? '' : o.priceK}" ${off ? 'disabled' : ''} aria-label="${t('price')} — ${esc(p.name)}"><em>k</em></span>
  </div>`;
}

function renderOrder() {
  view.innerHTML = `
  <section class="card">
    <div class="card-head"><h2>🧾 ${t('order_title')}</h2><button class="btn ghost sm" data-act="randomDrinks">🎲 ${t('random_drinks')}</button></div>
    <p class="muted small">ℹ️ ${t('price_source')}</p>
    <div class="orders">${activePlayers().map(orderRow).join('')}</div>
    <div class="extra-row"><span>🍰 ${t('extra_items')}</span>${moneyInput('extraK', S.extraK || '', 'placeholder="0"')}</div>
  </section>
  <div class="sticky-total">
    ${backBtn()}
    <div class="st-mid"><span class="muted">${t('total')}</span><b id="orderTotal"></b><small id="orderCount" class="muted"></small></div>
    <button class="btn primary" data-go="3">${t('next_race')} →</button>
  </div>`;
  updateOrderTotals();
}

function updateOrderTotals() {
  const tot = $('#orderTotal');
  if (!tot) return;
  const ps = activePlayers();
  tot.textContent = fmt(itemsTotal());
  $('#orderCount').textContent = t('order_count', { a: ps.filter((p) => orderOf(p.id).drink).length, b: ps.length });
}

function rerenderRow(id) {
  const row = view.querySelector(`.order[data-id="${id}"]`);
  const p = S.players.find((x) => x.id === id);
  if (row && p) row.outerHTML = orderRow(p);
  updateOrderTotals();
  save();
}

function setOrder(id, patch) {
  const o = { ...orderOf(id), ...patch };
  o.priceK = hasDrink(o) ? priceK(o.drink, o.size) : 0;
  S.orders[id] = o;
}

/* ================= step 3: race ================= */
const racerObjs = (rs) => rs.map((p) => ({ id: p.id, name: p.name, color: colorOf(p.id), cup: cupFor(p.id, 24) }));
const raceLabels = () => ({ live: t('live'), tower: t('tower'), leader: t('leader') });
/** The prankster at the finish line: the boss (who doesn't race), or a referee if there is no boss. */
function throwerObj() {
  const b = bossPlayer();
  if (b) return { name: b.name, spoken: b.name, cup: cupFor(b.id, 30), crown: true };
  const cup = cupSVG({ color: '#37474f', label: t('referee'), size: 30 });
  return { name: t('referee'), spoken: tIn(VOICE_LANG, 'referee'), cup, crown: false };
}

/** 🎙️ toggle: on/off, or disabled with an explanation when this device has no voice for the language. */
function voiceButton() {
  const can = voiceSupported() && hasVoice(VOICE_LANG);
  const on = can && S.voice;
  const label = !can ? t('voice_missing') : on ? t('voice_on') : t('voice_off');
  return `<button class="btn ghost sm voice-btn ${on ? 'on' : ''}" data-act="voice" ${can ? '' : 'disabled'}
    aria-pressed="${on}" title="${esc(label)}" aria-label="${esc(label)}">${on ? '🎙️' : '🎙️<s>✕</s>'}</button>`;
}

function renderRace() {
  if (S.race) return renderRaceResult();
  const rs = eligibleRacers();
  const out = activePlayers().filter((p) => !rs.includes(p));
  const noVoice = voiceSupported() && !hasVoice(VOICE_LANG);
  view.innerHTML = `
  <section class="card race-card">
    <div class="card-head"><h2>🏁 ${t('race_title')}</h2>
      <div class="head-tools">
        <select data-opt="raceDur" class="sel-sm" aria-label="race length">
          <option value="${RACE_LONG}" ${S.raceDur === RACE_LONG ? 'selected' : ''}>🎬 ${t('dur_drama')}</option>
          <option value="${RACE_SHORT}" ${S.raceDur === RACE_SHORT ? 'selected' : ''}>⚡ ${t('dur_fast')}</option>
        </select>
        ${voiceButton()}
        <button class="btn ghost sm" data-act="fullscreen" title="${t('fullscreen')}" aria-label="${t('fullscreen')}">⛶</button>
      </div>
    </div>
    <p class="muted">${t('race_hint', { boss: esc(throwerObj().name) })}</p>
    ${noVoice ? `<p class="muted small">🎙️ ${t('voice_missing')}</p>` : ''}
    ${out.length ? `<p class="muted small">🪑 ${t('sitting_out')}: ${out.map((p) => esc(p.name) + (p.boss ? ' 👑' : '')).join(', ')}</p>` : ''}
    ${rs.length < 3 ? `<div class="warn">${t('need3')}</div>` : '<div class="arena" id="arena"></div>'}
    <div class="ticker" id="ticker" aria-live="polite"></div>
    <div class="actions" id="raceActions">${backBtn()}</div>
  </section>`;
  if (rs.length < 3) return;
  const arena = $('#arena');
  buildTrack(arena, racerObjs(rs), raceLabels(), throwerObj());
  // the START button sits right on the grid, so it is always on screen next to the cars
  arena.insertAdjacentHTML(
    'beforeend',
    `<div class="start-ov">
      <button class="btn primary big pulse" data-act="startRace">🏁 ${t('start_race')}</button>
      <small>⌨️ ${t('press_space')}</small>
    </div>`
  );
}

/** F1 start: five red lights come on one by one (engines rev), then lights out → race. */
function startLights(arena) {
  return new Promise((resolve) => {
    const ov = document.createElement('div');
    ov.className = 'lights';
    ov.innerHTML = `<div class="gantry">${'<span class="lamp"><i></i><i></i></span>'.repeat(5)}</div><div class="lights-text"></div>`;
    arena.appendChild(ov);
    const pods = ov.querySelectorAll('.lamp');
    engine.start();
    pods.forEach((p, i) =>
      setTimeout(() => {
        p.classList.add('on');
        sfx.light();
        engine.rev();
      }, LIGHTS.first + i * LIGHTS.step)
    );
    // random hold after the fifth light, like the real thing
    const hold = LIGHTS.holdMin + randFloat() * (LIGHTS.holdMax - LIGHTS.holdMin);
    setTimeout(() => {
      pods.forEach((p) => p.classList.remove('on'));
      ov.classList.add('out');
      ov.querySelector('.lights-text').textContent = t('lights_out');
      sfx.lightsOut();
      resolve(); // the cars launch right away; the banner fades out on its own
      setTimeout(() => ov.remove(), 700);
    }, LIGHTS.first + 4 * LIGHTS.step + hold);
  });
}

/**
 * One line of commentary: shown in the ticker in the screen language and, if `voice` > 0,
 * read out loud in English. voice: 1 = only if idle, 2 = action, 3 = big moment (queues), 0 = text only.
 */
function comment(key, vars = {}, voice = 0, spokenVars = vars) {
  say(tIn(VOICE_LANG, key, spokenVars), voice);
  pushTicker(t(key, vars));
}

function pushTicker(msg) {
  const tk = $('#ticker');
  if (!tk) return;
  const line = document.createElement('div');
  line.className = 'tick';
  line.innerHTML = msg;
  tk.prepend(line);
  while (tk.children.length > 4) tk.lastChild.remove();
}

function handleRaceEvent(ev, names, arena, thrower) {
  const nm = (id) => `<b>${esc(names[id])}</b>`;
  const bossName = `<b>${esc(thrower.name)}</b>`;
  switch (ev.type) {
    case 'start':
      comment('c_start', { n: ev.n }, 2);
      break;
    case 'lead':
      sfx.lead();
      comment('c_lead', { name: nm(ev.id) }, 1);
      break;
    case 'boost':
      sfx.boost();
      comment('c_boost', { name: nm(ev.id) });
      break;
    case 'toss': // the banana peel leaves the prankster's hand
      sfx.throw();
      break;
    case 'peel':
      comment(ev.big ? 'c_peel_leader' : 'c_peel', { boss: bossName, name: nm(ev.id) }, ev.big ? 3 : 2, {
        boss: thrower.spoken,
        name: names[ev.id],
      });
      break;
    case 'slip': // it lands: the car spins out
      sfx.slip();
      if (ev.big) crowd.cheer(0.22, 1.6);
      break;
    case 'comeback':
      sfx.boost();
      sfx.drumroll(1.2);
      crowd.cheer(0.24, 2);
      comment('c_comeback', { name: nm(ev.id) }, 3);
      break;
    case 'danger':
      if (ev.ids?.length === 2) comment('c_danger', { a: nm(ev.ids[0]), b: nm(ev.ids[1]) }, 1);
      break;
    case 'photo': {
      sfx.photo();
      sfx.drumroll(1.8);
      crowd.cheer(0.2, 2.2);
      const fl = arena.querySelector('.flash');
      fl?.classList.remove('go');
      void arena.offsetWidth;
      fl?.classList.add('go');
      comment('c_photo', {}, 2);
      break;
    }
    case 'cross':
      sfx.cross();
      if (ev.place === 1) comment('c_win', { name: nm(ev.id) }, 2);
      else if (ev.place >= ev.n - 1) comment('c_loser', { name: nm(ev.id) }, 1);
      break;
  }
}

async function startRace() {
  const rs = eligibleRacers();
  if (rs.length < 3 || racing) return;
  unlockAudio();
  hush();
  racing = true;
  document.body.classList.add('racing');
  $('#raceActions').classList.add('hidden');
  $('.start-ov')?.remove();

  // 1) Decide the result first, 2) seal it, 3) only then animate.
  const plan = planRace(rs.map((p) => p.id));
  const names = Object.fromEntries(rs.map((p) => [p.id, p.name]));
  const seal = await sealResult(plan.finishOrder.map((id) => names[id]));

  const arena = $('#arena');
  $('#ticker').innerHTML = '';
  arena.scrollIntoView({ behavior: 'smooth', block: 'center' });
  const thrower = throwerObj();
  const ctl = runRace({
    arena,
    racers: racerObjs(rs),
    plan,
    labels: raceLabels(),
    thrower,
    totalMs: S.raceDur,
    onEvent: (ev) => handleRaceEvent(ev, names, arena, thrower),
    onFrame: (tau, slow) => engine.update(tau, slow),
    onOvertake: () => sfx.whoosh(),
    onFinish: () => finishRace(plan, names, seal),
  });
  const sealEl = arena.querySelector('.seal');
  if (seal && sealEl) {
    sealEl.textContent = `🔒 ${t('sealed')}: ${seal.hash.slice(0, 10)}…`;
    sealEl.title = seal.hash;
  }
  await startLights(arena);
  engine.go();
  crowd.start();
  crowd.cheer(0.2, 1.8);
  ctl.start();
}

function finishRace(plan, names, seal) {
  engine.stop();
  sfx.horn();
  crowd.cheer(0.25, 2.5);
  S.race = { finishOrder: plan.finishOrder, losers: plan.losers, names, seal, at: Date.now() };
  save();
  setTimeout(() => crowd.stop(), 3500);
  setTimeout(() => {
    racing = false;
    document.body.classList.remove('racing');
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    sfx.sad();
    // the commentator announces who pays — this one always gets said
    say(tIn(VOICE_LANG, 'payers_msg', { a: names[plan.losers[0]], b: names[plan.losers[1]] }), 4);
    confetti({ emoji: '💸', duration: 3500 });
    setTimeout(() => {
      sfx.fanfare();
      confetti();
    }, 1800);
  }, 1500);
}

function renderRaceResult() {
  const R = S.race;
  const n = R.finishOrder.length;
  const [l1, l2] = R.losers;
  const nm = (id) => esc(R.names?.[id] ?? nameOf(id));
  const safe = R.finishOrder.slice(0, Math.min(3, n - 2));
  const podOrder = [safe[1], safe[0], safe[2]].filter(Boolean); // 2nd, 1st, 3rd
  const podium = podOrder
    .map((id) => {
      const place = R.finishOrder.indexOf(id) + 1;
      return `<div class="pod p${place}">
        ${place === 1 ? '<div class="crown-float">👑</div>' : ''}
        <div class="pod-cup">${cupFor(id, place === 1 ? 54 : 44)}</div>
        <div class="pod-name">${nm(id)}</div>
        <div class="pod-block">${place}</div>
      </div>`;
    })
    .join('');
  // with drinks already ordered, show straight away how much each payer owes
  const bill = currentSettle();
  const owed = bill.total > 0 ? [bill.payer1, bill.payer2] : null;
  const sealBox = R.seal
    ? `<details class="verify"><summary>🔒 ${t('verify_title')}</summary>
        <p class="muted small">${t('verify_text')}</p>
        <code class="code">SHA-256 = ${R.seal.hash}</code>
        <code class="code">${esc(R.seal.msg)}</code>
        <button class="btn sm" data-act="verifySeal">🔍 ${t('verify_btn')}</button> <span id="verifyOut"></span>
      </details>`
    : '';
  view.innerHTML = `
  <section class="card result-card">
    <h2>🏁 ${t('race_done')}</h2>
    <h3>🏆 ${t('podium')}</h3>
    <div class="podium">${podium}</div>

    <h3 class="payers-title">💸 ${t('payers_title')}</h3>
    <div class="payers">
      ${[l1, l2]
        .map(
          (id, i) => `<div class="payer-card shake ${i ? 'delay' : ''}" style="--c:${colorOf(id)}">
            <div class="payer-cup">${cupFor(id, 52)}</div>
            <div><div class="pname">${nm(id)}</div><div class="ptag">${i ? t('place_second') : t('place_last')} · #${n - i}</div>
              ${owed ? `<div class="pamt">${fmt(owed[i])}</div>` : ''}</div>
          </div>`
        )
        .join('')}
    </div>
    <p class="big-msg">${t('payers_msg', { a: `<b>${nm(l1)}</b>`, b: `<b>${nm(l2)}</b>` })}</p>
    ${owed ? `<p class="muted small">🧾 ${t('grand_total')} ${fmt(bill.total)} = 👑 ${fmt(bill.bossPays)} + ${fmt(bill.payer1)} + ${fmt(bill.payer2)}</p>` : ''}

    <details class="all-order"><summary>📋 ${t('all_order')} (${n})</summary>
      <ol class="finish-list">${R.finishOrder
        .map((id, i) => {
          const m = i >= n - 2 ? '💸' : ['🥇', '🥈', '🥉'][i] || `#${i + 1}`;
          return `<li class="${i >= n - 2 ? 'lose' : ''}" style="--c:${colorOf(id)}"><span class="m">${m}</span><span class="dot"></span>${nm(id)}</li>`;
        })
        .join('')}</ol>
    </details>
    ${sealBox}

    <div class="actions">
      <button class="btn ghost" data-act="rerace">🔁 ${t('rerace')}</button>
      <button class="btn primary big" data-go="4">💰 ${t('go_settle')} →</button>
    </div>
  </section>`;
}

/* ================= step 4: settle ================= */
function renderSettle() {
  const ps = activePlayers();
  const nCups = ps.filter((p) => hasDrink(orderOf(p.id))).length;
  const locale = { vi: 'vi-VN', en: 'en-GB', ko: 'ko-KR' }[S.lang];
  view.innerHTML = `
  <div class="settle-grid">
    <section class="receipt" aria-label="${t('bill_title')}">
      <div class="r-head">
        <div class="r-logo">☕</div>
        <b>COFFEE CUP RACE</b>
        <small>${new Date().toLocaleDateString(locale)} · ${t('cups', { n: nCups })}</small>
      </div>
      <div class="r-lines">
        ${ps
          .map((p) => {
            const o = orderOf(p.id);
            const has = hasDrink(o);
            return `<div class="r-line ${has ? '' : 'dim'}">
              <span class="r-who">${esc(p.name)}${p.boss ? ' 👑' : ''}<small>${has ? esc(drinkLabel(o)) : o.drink === 'none' ? t('no_drink') : '—'}</small></span>
              <span class="r-amt">${has ? fmt(toK(o.priceK) * 1000) : '—'}</span></div>`;
          })
          .join('')}
        ${toK(S.extraK) ? `<div class="r-line"><span class="r-who">🍰 ${t('extra_items')}</span><span class="r-amt">${fmt(toK(S.extraK) * 1000)}</span></div>` : ''}
      </div>
      <div class="r-total"><span>${t('items_total')}</span><b>${fmt(itemsTotal())}</b></div>
      <div class="r-barcode" aria-hidden="true"></div>
    </section>

    <div class="settle-side">
      <section class="card">
        <div class="inputs-2">
          <label><span>🧾 ${t('actual_total')}</span>${moneyInput('actualK', S.actualK, `placeholder="${itemsTotal() / 1000}"`)}<small class="muted">${t('actual_hint')}</small></label>
          <label><span>👑 ${t('boss_budget')}</span>${moneyInput('bossCapK', S.bossCapK)}</label>
        </div>
      </section>
      <section class="card settle-card" id="settleResult" aria-live="polite"></section>
    </div>
  </div>
  <section class="card" id="historyCard"></section>
  <div class="actions">${backBtn()}</div>`;
  renderSettleResult();
  renderHistory();
}

function payerIds() {
  return S.race?.losers ?? [null, null];
}
function payerNames() {
  const L = S.race?.losers;
  return L ? [nameOf(L[0]), nameOf(L[1])] : [t('payer') + ' 1', t('payer') + ' 2'];
}

function renderSettleResult() {
  const el = $('#settleResult');
  if (!el) return;
  const r = currentSettle();
  const b = bossPlayer();
  const [id1, id2] = payerIds();
  const [n1, n2] = payerNames().map(esc);
  // people who ordered a drink and neither pay as boss nor as a loser
  const nFree = S.race
    ? activePlayers().filter((p) => !p.boss && !S.race.losers.includes(p.id) && hasDrink(orderOf(p.id))).length
    : 0;
  const payCard = (cls, id, who, role, amt) => `<div class="pay ${cls}">
      <div class="pay-cup">${id ? cupFor(id, 34) : '❔'}</div>
      <div class="pay-info"><div class="who">${who}</div><div class="role">${role}</div></div>
      <div class="amt">${fmt(amt)}</div></div>`;
  el.innerHTML = `
    <h2>💰 ${t('settle_title')}</h2>
    ${!S.race ? `<div class="warn">${t('no_race_yet')} <button class="btn sm" data-go="3">🏁 ${t('step_race')}</button></div>` : ''}
    <div class="grand"><span>${t('grand_total')}</span><b>${fmt(r.total)}</b></div>
    <div class="split">
      ${payCard('boss', b?.id, `👑 ${b ? esc(b.name) : t('boss')}`, t('role_boss'), r.bossPays)}
      ${payCard('loser', id1, `💸 ${n1}`, t('role_last'), r.payer1)}
      ${payCard('loser', id2, `💸 ${n2}`, t('role_second'), r.payer2)}
    </div>
    ${r.remaining === 0 && r.total > 0 ? `<div class="note good">🎉 ${r.surplus > 0 ? t('boss_covers_left', { s: fmt(r.surplus) }) : t('boss_covers')}</div>` : ''}
    ${r.payer1 !== r.payer2 && r.payer2 > 0 ? `<div class="note">ℹ️ ${t('odd_note', { name: n1 })}</div>` : ''}
    ${nFree ? `<div class="note good">${t('free_drinkers', { n: nFree })}</div>` : ''}
    <div class="check ${r.check ? 'ok' : 'bad'}">${r.check ? '✅' : '❌'} ${fmt(r.bossPays)} + ${fmt(r.payer1)} + ${fmt(r.payer2)} = <b>${fmt(r.total)}</b></div>
    <div class="actions">
      <button class="btn" data-act="shareImage" ${S.race ? '' : 'disabled'}>🖼️ ${t('share_image')}</button>
      <button class="btn ghost" data-act="copy">📋 ${t('copy')}</button>
      <button class="btn primary" data-act="saveRound" ${S.race ? '' : 'disabled'}>💾 ${t('save_round')}</button>
    </div>`;
}

function renderHistory() {
  const el = $('#historyCard');
  if (!el) return;
  if (!S.history.length) {
    el.innerHTML = `<h2>📚 ${t('history')}</h2><p class="muted">${t('history_empty')}</p>`;
    return;
  }
  const count = {};
  for (const h of S.history) for (const nm of [h.l1, h.l2]) count[nm] = (count[nm] || 0) + 1;
  const board = Object.entries(count).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const locale = { vi: 'vi-VN', en: 'en-GB', ko: 'ko-KR' }[S.lang];
  el.innerHTML = `
    <div class="card-head"><h2>📚 ${t('history')}</h2><button class="btn ghost sm" data-act="clearHistory">${t('clear')}</button></div>
    <h3>${t('shame_board')}</h3>
    <div class="board">${board.map(([nm, c], i) => `<span class="chip">${['🥇', '🥈', '🥉'][i] || '⭐'} ${esc(nm)} · ${c} ${t('times')}</span>`).join('')}</div>
    <ul class="history">${S.history
      .slice(0, 10)
      .map(
        (h) => `<li><span class="muted">${new Date(h.at).toLocaleDateString(locale)}</span>
          <span>💸 ${esc(h.l1)} <b>${fmt(h.a1)}</b> · ${esc(h.l2)} <b>${fmt(h.a2)}</b></span><span class="r">${fmt(h.total)}</span></li>`
      )
      .join('')}</ul>`;
}

function summaryText() {
  const r = currentSettle();
  const b = bossPlayer();
  const [n1, n2] = payerNames();
  const lines = [
    `☕ Coffee Cup Race — ${new Date().toLocaleDateString({ vi: 'vi-VN', en: 'en-GB', ko: 'ko-KR' }[S.lang])}`,
    `${t('grand_total')}: ${fmt(r.total)}`,
    `👑 ${b ? b.name : t('boss')}: ${fmt(r.bossPays)}`,
    `💸 ${n1}: ${fmt(r.payer1)}`,
    `💸 ${n2}: ${fmt(r.payer2)}`,
    `✅ ${fmt(r.bossPays)} + ${fmt(r.payer1)} + ${fmt(r.payer2)} = ${fmt(r.total)}`,
  ];
  if (S.race?.seal) lines.push(`🔒 SHA-256: ${S.race.seal.hash}`);
  lines.push('', `— ${t('bill_title')} —`);
  for (const p of activePlayers()) {
    const o = orderOf(p.id);
    if (hasDrink(o)) lines.push(`${p.name}: ${drinkLabel(o)} — ${fmt(toK(o.priceK) * 1000)}`);
  }
  if (toK(S.extraK)) lines.push(`${t('extra_items')}: ${fmt(toK(S.extraK) * 1000)}`);
  return lines.join('\n');
}

/** Everything the result picture shows, as plain text (share.js does the drawing). */
function resultData() {
  const r = currentSettle();
  const b = bossPlayer();
  const [id1, id2] = payerIds();
  const [n1, n2] = payerNames();
  const locale = { vi: 'vi-VN', en: 'en-GB', ko: 'ko-KR' }[S.lang];
  const now = new Date();
  const drinkers = activePlayers().filter((p) => hasDrink(orderOf(p.id)));
  const nFree = activePlayers().filter((p) => !p.boss && !S.race.losers.includes(p.id) && hasDrink(orderOf(p.id))).length;
  const totals = [{ label: t('items_total'), value: fmt(itemsTotal()), strong: r.total === itemsTotal() }];
  if (r.total !== itemsTotal()) totals.push({ label: t('actual_total'), value: fmt(r.total), strong: true });
  return {
    title: 'COFFEE CUP RACE',
    date: `${now.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'numeric', year: 'numeric' })} · ${now.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })}`,
    headline: t('payers_msg', { a: n1, b: n2 }),
    labels: { payers: t('payers_title'), bill: t('bill_title'), count: t('cups', { n: drinkers.length }) },
    payers: [
      { name: n1, role: `${t('role_last')} · #${S.race.finishOrder.length}`, amount: fmt(r.payer1), color: colorOf(id1), cup: cupFor(id1, 46) },
      { name: n2, role: `${t('role_second')} · #${S.race.finishOrder.length - 1}`, amount: fmt(r.payer2), color: colorOf(id2), cup: cupFor(id2, 46) },
    ],
    boss: { name: b ? b.name : t('boss'), role: t('role_boss'), amount: fmt(r.bossPays), cup: b ? cupFor(b.id, 30) : null },
    check: `${fmt(r.bossPays)} + ${fmt(r.payer1)} + ${fmt(r.payer2)} = ${fmt(r.total)}`,
    ok: r.check,
    note: nFree ? t('free_drinkers', { n: nFree }) : '',
    lines: drinkers.map((p) => ({ name: p.name + (p.boss ? ' 👑' : ''), drink: drinkLabel(orderOf(p.id)), amount: fmt(toK(orderOf(p.id).priceK) * 1000) })),
    extra: toK(S.extraK) ? { name: t('extra_items'), amount: fmt(toK(S.extraK) * 1000) } : null,
    totals,
    seal: S.race.seal?.hash ? S.race.seal.hash.slice(0, 24) + '…' : '',
    site: location.host,
  };
}

/** Phone: open the share sheet (→ Zalo, Messenger…). Computer: download the PNG. */
async function shareResultImage(btn) {
  if (!S.race) return;
  btn.disabled = true;
  try {
    const blob = await resultImage(resultData());
    const name = `coffee-cup-race-${new Date().toISOString().slice(0, 10)}.png`;
    const file = new File([blob], name, { type: 'image/png' });
    const phone = matchMedia('(pointer: coarse)').matches;
    if (phone && navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title: 'Coffee Cup Race' });
    } else {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      toast('🖼️ ' + t('image_saved'));
    }
  } catch (e) {
    if (e?.name !== 'AbortError') {
      console.warn(e);
      toast('⚠️ ' + t('image_failed'));
    }
  } finally {
    btn.disabled = false;
  }
}

/* ================= events ================= */
function handleClick(act, el) {
  const id = el.closest('[data-id]')?.dataset.id;
  switch (act) {
    case 'boss':
      S.players.forEach((p) => (p.boss = p.id === id ? !p.boss : false));
      sfx.click();
      render();
      break;
    case 'del':
      S.players = S.players.filter((p) => p.id !== id);
      delete S.orders[id];
      render();
      break;
    case 'all':
    case 'none':
      S.players.forEach((p) => (p.active = act === 'all'));
      render();
      break;
    case 'resetPlayers':
      if (confirm(t('confirm_reset'))) {
        S.players = defaultPlayers();
        S.orders = {};
        S.race = null;
        S.lastLosers = [];
        render();
      }
      break;
    case 'size':
      setOrder(id, { size: el.dataset.size });
      sfx.click();
      rerenderRow(id);
      break;
    case 'randomDrinks': {
      const ids = allDrinkIds();
      for (const p of activePlayers()) {
        if (!orderOf(p.id).drink) setOrder(p.id, { drink: ids[Math.floor(randFloat() * ids.length)], size: 'G' });
      }
      sfx.boost();
      renderOrder();
      save();
      break;
    }
    case 'startRace':
      startRace();
      break;
    case 'rerace':
      if (confirm(t('confirm_rerace'))) {
        S.race = null;
        render();
      }
      break;
    case 'verifySeal': {
      const out = $('#verifyOut');
      out.textContent = '…';
      verifySeal(S.race?.seal).then((okk) => {
        out.textContent = globalThis.crypto?.subtle ? (okk ? t('verify_ok') : t('verify_bad')) : t('verify_na');
        out.className = okk ? 'ok-text' : 'bad-text';
      });
      break;
    }
    case 'fullscreen':
      if (document.fullscreenElement) document.exitFullscreen();
      else document.documentElement.requestFullscreen?.();
      break;
    case 'voice':
      S.voice = !S.voice;
      applyChrome();
      if (S.voice) say(tIn(VOICE_LANG, 'voice_hello'), 4);
      render();
      break;
    case 'shareImage':
      shareResultImage(el);
      break;
    case 'copy':
      navigator.clipboard
        .writeText(summaryText())
        .then(() => toast('📋 ' + t('copied')))
        .catch(() => prompt('Copy:', summaryText()));
      break;
    case 'saveRound': {
      if (!S.race) return;
      const r = currentSettle();
      const [n1, n2] = payerNames();
      S.history.unshift({ at: Date.now(), total: r.total, l1: n1, l2: n2, a1: r.payer1, a2: r.payer2 });
      S.history = S.history.slice(0, 50);
      S.lastLosers = [...S.race.losers];
      Object.assign(S, { race: null, orders: {}, extraK: 0, actualK: null, step: 1 });
      toast('💾 ' + t('saved'));
      render();
      window.scrollTo({ top: 0, behavior: 'smooth' });
      break;
    }
    case 'clearHistory':
      if (confirm(t('confirm_clear'))) {
        S.history = [];
        render();
      }
      break;
  }
}

document.addEventListener('click', (e) => {
  const go = e.target.closest('[data-go]');
  if (go) {
    if (racing) return;
    S.step = Math.min(4, Math.max(1, +go.dataset.go));
    sfx.click();
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }
  const lb = e.target.closest('[data-lang]');
  if (lb) {
    if (racing) return;
    S.lang = lb.dataset.lang;
    render();
    return;
  }
  const act = e.target.closest('[data-act]');
  if (!act || act.tagName === 'INPUT' || act.tagName === 'SELECT') return; // inputs are handled on change/input
  handleClick(act.dataset.act, act);
});

view.addEventListener('change', (e) => {
  const el = e.target;
  const id = el.closest('[data-id]')?.dataset.id;
  const act = el.dataset.act;
  if (act === 'toggle') {
    S.players.find((x) => x.id === id).active = el.checked;
    render();
  } else if (act === 'drink') {
    setOrder(id, { drink: el.value });
    sfx.click();
    rerenderRow(id);
  } else if (el.dataset.opt) {
    const k = el.dataset.opt;
    S[k] = el.type === 'checkbox' ? el.checked : +el.value;
    if (k === 'raceDur') save();
    else render();
  } else if (el.dataset.field && S.step === 1) {
    render(); // refresh the rule text once the budget edit is done
  }
});

view.addEventListener('input', (e) => {
  const el = e.target;
  const id = el.closest('[data-id]')?.dataset.id;
  if (el.dataset.act === 'rename') {
    const p = S.players.find((x) => x.id === id);
    p.name = el.value.trim() || p.name;
    save();
  } else if (el.dataset.act === 'price') {
    S.orders[id] = { ...orderOf(id), priceK: toK(el.value) };
    updateOrderTotals();
    save();
  } else if (el.dataset.field) {
    const f = el.dataset.field;
    S[f] = el.value === '' ? (f === 'actualK' ? null : 0) : toK(el.value);
    updateOrderTotals();
    renderSettleResult();
    save();
  }
});

view.addEventListener('submit', (e) => {
  if (e.target.id !== 'addForm') return;
  e.preventDefault();
  const name = $('#newName').value.trim();
  if (!name) return;
  S.players.push({ id: uid(), name: name.slice(0, 16), active: true, boss: false });
  sfx.click();
  render();
  $('#newName')?.focus();
});

document.addEventListener('visibilitychange', () => {
  pauseAudio(document.hidden);
  if (document.hidden) hush();
});

// Voices load asynchronously; refresh the race screen's 🎙️ button once they arrive.
initVoice({
  duck,
  voicesChanged: () => {
    if (S.step === 3 && !S.race && !racing) render();
  },
});

document.addEventListener('keydown', (e) => {
  const typing = /INPUT|SELECT|TEXTAREA/.test(e.target.tagName);
  if (e.code === 'Space' && !typing && S.step === 3 && !S.race && !racing) {
    e.preventDefault();
    startRace();
  }
});

$('#btnSound').addEventListener('click', () => {
  S.sound = !S.sound;
  setSoundOn(S.sound);
  if (S.sound) sfx.click();
  applyChrome();
  save();
});
$('#btnTheme').addEventListener('click', () => {
  S.theme = S.theme === 'dark' ? 'light' : 'dark';
  applyChrome();
  save();
});

render();
