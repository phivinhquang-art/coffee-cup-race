// Hand-drawn SVG coffee cups: every player gets a cup in their colour, with their initial on the sleeve.
// The cup shape follows their drink: hot paper cup, iced clear cup with straw, or a Frappuccino dome.
const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const BODY = 'M9 19 L31 19 L28.2 46 Q28 48 26 48 L14 48 Q12 48 11.8 46 Z';
const SLEEVE = 'M10 28 L30 28 L29.1 37.5 L10.9 37.5 Z';

export function cupSVG({ color = '#e76f51', kind = 'hot', liq = '#9a6a45', label = '', size = 40 } = {}) {
  const L = esc(String(label).trim().slice(0, 1).toUpperCase());
  let back = '';
  let bodyFill = '#fffaf3';
  let lid = '';

  if (kind === 'hot') {
    back = `<g class="steam" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" opacity=".35">
      <path d="M16 9 q-2 -2 0 -4 q2 -2 0 -4"/><path d="M24 9 q-2 -2 0 -4 q2 -2 0 -4"/></g>`;
    lid = `<rect x="7" y="14" width="26" height="6" rx="2.5" fill="#efe7dc" stroke="rgba(0,0,0,.18)"/>
      <rect x="10.5" y="11" width="19" height="4" rx="2" fill="#e2d8ca" stroke="rgba(0,0,0,.12)"/>`;
  } else if (kind === 'iced' || kind === 'frap') {
    back = `<rect x="21" y="1" width="3.6" height="22" rx="1.6" fill="#2a9d8f" transform="rotate(14 23 12)"/>`;
    bodyFill = liq;
    lid =
      kind === 'frap'
        ? `<path d="M10 19.5 Q20 6 30 19.5 Z" fill="#fff6ea"/><path d="M7.5 19.5 Q20 1.5 32.5 19.5 Z" fill="rgba(255,255,255,.55)" stroke="rgba(0,0,0,.15)"/>
           <rect x="7" y="18" width="26" height="3" rx="1.5" fill="rgba(255,255,255,.9)" stroke="rgba(0,0,0,.12)"/>`
        : `<rect x="7" y="16.5" width="26" height="4" rx="2" fill="rgba(255,255,255,.85)" stroke="rgba(0,0,0,.15)"/>`;
  } else {
    // not drinking: a glass of water
    bodyFill = '#cfeaf7';
    back = `<circle cx="15" cy="26" r="1.4" fill="#fff" opacity=".8"/>`;
  }

  return `<svg class="cup-svg" viewBox="0 0 40 50" width="${size}" height="${Math.round(size * 1.25)}" aria-hidden="true">
    ${back}
    <path d="${BODY}" fill="${bodyFill}" stroke="rgba(0,0,0,.22)" stroke-width="1"/>
    <path d="M12.6 21 L15.2 21 L14.4 45 L13.3 45 Z" fill="#fff" opacity=".35"/>
    <path d="${SLEEVE}" fill="${color}"/>
    <text x="20" y="35.6" text-anchor="middle" font-size="8.5" font-weight="800" fill="#fff"
      font-family="Be Vietnam Pro, system-ui, sans-serif">${L}</text>
    ${lid}
  </svg>`;
}
