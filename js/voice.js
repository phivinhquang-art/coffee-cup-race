// Voice commentator: reads the race commentary out loud with the browser's built-in
// speech synthesis (Web Speech API). No audio files, no server, no API key.
// The race moves faster than anyone can talk, so lines have a priority:
//   - an idle commentator says anything with priority ≥ 1,
//   - a more important line interrupts a less important one,
//   - two big moments (priority ≥ 3) queue up instead of cutting each other off,
//   - everything else is dropped (it is still shown in the text ticker).
const synth = typeof window !== 'undefined' ? window.speechSynthesis : undefined;
const LOCALES = { vi: 'vi', en: 'en', ko: 'ko' };
const RATE = { vi: 1.1, en: 1.08, ko: 1.1 };

let voices = [];
let lang = 'en';
let enabled = true;
let current = null; // { u, priority }
let queued = 0;
let onDuck = () => {};
let onVoices = () => {};

function loadVoices() {
  voices = synth ? synth.getVoices() : [];
  onVoices();
}
if (synth) {
  loadVoices();
  synth.addEventListener?.('voiceschanged', loadVoices);
}

/** Best voice for a language: natural/online voices first, then Google, then any local one. */
export function pickVoice(code = lang) {
  const want = LOCALES[code] || code;
  const list = voices.filter((v) => v.lang.toLowerCase().replace('_', '-').split('-')[0] === want);
  // a British accent suits an F1 commentator
  const score = (v) =>
    (/natural|neural|online/i.test(v.name) ? 4 : 0) +
    (/google/i.test(v.name) ? 2 : 0) +
    (/^en[-_]gb$/i.test(v.lang) ? 1 : 0) +
    (v.default ? 0.5 : 0);
  return list.sort((a, b) => score(b) - score(a))[0] || null;
}

export const voiceSupported = () => !!synth;
export const hasVoice = (code = lang) => !!pickVoice(code);

export function initVoice({ duck = () => {}, voicesChanged = () => {} } = {}) {
  onDuck = duck;
  onVoices = voicesChanged;
}

export function setVoiceLang(code) {
  lang = code;
}

export function setVoiceOn(v) {
  enabled = v;
  if (!v) hush();
}

/** Stop talking right now (new race, muted, tab hidden…). */
export function hush() {
  if (!synth) return;
  current = null;
  queued = 0;
  synth.cancel();
  onDuck(false);
}

/** Turn a ticker line (HTML + emoji) into something pleasant to read aloud. */
export function plain(html) {
  return String(html)
    .replace(/<[^>]*>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}️‍]/gu, '')
    .replace(/\s*[—–]\s*/g, ', ')
    .replace(/…/g, '... ')
    .replace(/\s+/g, ' ')
    .replace(/\s+([!?.,])/g, '$1')
    .trim();
}

/**
 * Say a line. Returns true if it was spoken or queued.
 * @param {string} text  ticker HTML or plain text
 * @param {number} priority  0 = never speak, 1 = filler, 2 = action, 3 = big moment, 4 = must say (result)
 */
export function say(text, priority = 1) {
  if (!synth || !enabled || priority <= 0) return false;
  const voice = pickVoice(lang);
  const line = plain(text);
  if (!voice || !line) return false;

  // a line that never started or ended (e.g. an online voice with no network) must not block forever
  if (current && performance.now() - current.at > 12000) hush();

  let mode = 'speak';
  if (current && (synth.speaking || synth.pending)) {
    if (priority >= 3 && current.priority >= 3 && priority <= current.priority) {
      if (queued >= 1) return false; // keep at most one big moment waiting
      mode = 'queue';
    } else if (priority > current.priority) mode = 'interrupt';
    else return false;
  }

  const u = new SpeechSynthesisUtterance(line);
  u.voice = voice;
  u.lang = voice.lang;
  u.rate = RATE[lang] || 1.05;
  u.pitch = 1.05;
  u.volume = 1;
  const entry = { u, priority, at: performance.now() };
  u.onstart = () => {
    if (current !== entry) {
      if (queued) queued--; // a queued line just started
      current = entry;
    }
    current.at = performance.now();
    onDuck(true);
  };
  const done = () => {
    if (current !== entry) return; // an interrupted line must not reset the one that replaced it
    current = null;
    if (!synth.pending) onDuck(false);
  };
  u.onend = done;
  u.onerror = done;

  if (mode === 'interrupt') {
    queued = 0;
    synth.cancel();
  }
  if (mode === 'queue') queued++;
  else current = entry; // mark busy now, so lines fired in the same frame respect the priority
  synth.speak(u);
  return true;
}
