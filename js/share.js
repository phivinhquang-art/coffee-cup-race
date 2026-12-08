// Result picture: draws the bill split as a receipt-style PNG on a <canvas> (no libraries),
// ready to download or share straight into a group chat (Zalo, Messenger…).
const W = 540; // logical width; exported at 2× → 1080 px wide, a good size for phones
const SCALE = 2;
const PAD = 22; // around the receipt
const IN = 22; // inside the receipt
const FONT = '"Be Vietnam Pro", "Segoe UI", system-ui, sans-serif';
const C = {
  bg: '#f4e9dd',
  card: '#fffdf9',
  ink: '#2b1d16',
  muted: '#8a7465',
  line: '#ecdfd2',
  accent: '#e76f51',
  accent2: '#f4a261',
  good: '#1f8a7d',
  goodBg: '#e2f3ef',
  bad: '#d63c41',
  badBg: '#fde7e7',
  boss: '#fbf1e6',
};

const font = (size, weight = 400) => `${weight} ${size}px ${FONT}`;

/** Cut text with "…" so it fits in `max` px. */
function fit(ctx, text, max) {
  text = String(text);
  if (ctx.measureText(text).width <= max) return text;
  let s = text;
  while (s.length > 1 && ctx.measureText(s + '…').width > max) s = s.slice(0, -1);
  return s + '…';
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Receipt outline: rounded top, torn zig-zag bottom. */
function receiptPath(ctx, x, y, w, h) {
  const r = 18;
  const depth = 7;
  const teeth = Math.floor(w / 12);
  const step = w / teeth;
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.lineTo(x + w, y + h - depth);
  for (let i = teeth; i > 0; i--) {
    ctx.lineTo(x + (i - 0.5) * step, y + h);
    ctx.lineTo(x + (i - 1) * step, y + h - depth);
  }
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Turn a cup SVG string into an image the canvas can draw. */
async function svgImage(svg) {
  if (!svg) return null;
  const src = svg.includes('xmlns=') ? svg : svg.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ');
  const img = new Image();
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(src);
  try {
    await img.decode();
    return img;
  } catch {
    return null;
  }
}

function text(ctx, s, x, y, { size = 14, weight = 400, color = C.ink, align = 'left', max = 9999 } = {}) {
  ctx.font = font(size, weight);
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.fillText(fit(ctx, s, max), x, y);
}

/** Draw everything; returns the y where the content ends (used to size the final picture). */
function paint(ctx, d, img, H) {
  const x0 = PAD;
  const cw = W - 2 * PAD;
  const L = x0 + IN;
  const R = W - PAD - IN;
  const iw = R - L;
  const mid = W / 2;

  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.shadowColor = 'rgba(70, 35, 10, 0.18)';
  ctx.shadowBlur = 26;
  ctx.shadowOffsetY = 8;
  receiptPath(ctx, x0, PAD, cw, H - 2 * PAD);
  ctx.fillStyle = C.card;
  ctx.fill();
  ctx.restore();

  // header band
  ctx.save();
  receiptPath(ctx, x0, PAD, cw, H - 2 * PAD);
  ctx.clip();
  const g = ctx.createLinearGradient(x0, PAD, W - PAD, PAD + 118);
  g.addColorStop(0, C.accent);
  g.addColorStop(1, C.accent2);
  ctx.fillStyle = g;
  ctx.fillRect(x0, PAD, cw, 118);
  ctx.restore();
  let y = PAD + 42;
  text(ctx, '☕ ' + d.title, mid, y, { size: 25, weight: 800, color: '#fff', align: 'center' });
  y += 24;
  text(ctx, d.date, mid, y, { size: 12.5, weight: 500, color: 'rgba(255,255,255,.9)', align: 'center' });
  y += 28;
  text(ctx, d.headline, mid, y, { size: 15, weight: 700, color: '#fff', align: 'center', max: iw });
  y = PAD + 118 + 30;

  // the two payers
  if (d.payers.length === 2) {
    text(ctx, d.labels.payers.toUpperCase(), L, y, { size: 11.5, weight: 800, color: C.muted });
    y += 12;
    const w = (iw - 12) / 2;
    const h = 100;
    d.payers.forEach((p, i) => {
      const x = L + i * (w + 12);
      roundRect(ctx, x, y, w, h, 14);
      ctx.fillStyle = p.color + '1f';
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = p.color + '88';
      ctx.stroke();
      if (img.payers[i]) ctx.drawImage(img.payers[i], x + 10, y + 18, 46, 57.5);
      const tx = x + 66;
      text(ctx, p.name, tx, y + 34, { size: 19, weight: 800, max: w - 74 });
      text(ctx, p.role, tx, y + 53, { size: 12, weight: 500, color: C.muted, max: w - 74 });
      text(ctx, p.amount, tx, y + 82, { size: 21, weight: 800, color: C.bad, max: w - 74 });
    });
    y += h + 14;
  }

  // the boss
  roundRect(ctx, L, y, iw, 56, 12);
  ctx.fillStyle = C.boss;
  ctx.fill();
  if (img.boss) ctx.drawImage(img.boss, L + 12, y + 9, 30, 37.5);
  text(ctx, '👑 ' + d.boss.name, L + 52, y + 25, { size: 16, weight: 800, max: iw - 200 });
  text(ctx, d.boss.role, L + 52, y + 43, { size: 12, weight: 500, color: C.muted, max: iw - 200 });
  text(ctx, d.boss.amount, R - 14, y + 34, { size: 17, weight: 800, align: 'right' });
  y += 56 + 12;

  // proof that the numbers add up
  roundRect(ctx, L, y, iw, 36, 18);
  ctx.fillStyle = d.ok ? C.goodBg : C.badBg;
  ctx.fill();
  text(ctx, (d.ok ? '✅ ' : '❌ ') + d.check, mid, y + 23, {
    size: 13,
    weight: 700,
    color: d.ok ? C.good : C.bad,
    align: 'center',
    max: iw - 24,
  });
  y += 36;
  if (d.note) {
    y += 24;
    text(ctx, d.note, mid, y, { size: 13, weight: 600, color: C.good, align: 'center', max: iw });
  }

  // torn-paper divider
  y += 22;
  ctx.save();
  ctx.setLineDash([5, 5]);
  ctx.strokeStyle = C.line;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(L, y);
  ctx.lineTo(R, y);
  ctx.stroke();
  ctx.restore();
  y += 28;

  // the bill
  text(ctx, '🧾 ' + d.labels.bill.toUpperCase(), L, y, { size: 11.5, weight: 800, color: C.muted });
  text(ctx, d.labels.count, R, y, { size: 11.5, weight: 600, color: C.muted, align: 'right' });
  y += 8;
  const row = (name, sub, amount) => {
    text(ctx, name, L, y + 19, { size: 14, weight: 700, max: iw - 120 });
    if (sub) text(ctx, sub, L, y + 35, { size: 11.5, color: C.muted, max: iw - 120 });
    text(ctx, amount, R, y + 26, { size: 14, weight: 600, align: 'right' });
    y += sub ? 44 : 34;
    ctx.fillStyle = C.line;
    ctx.fillRect(L, y - 1, iw, 1);
  };
  d.lines.forEach((l) => row(l.name, l.drink, l.amount));
  if (d.extra) row('🍰 ' + d.extra.name, '', d.extra.amount);
  y += 6;
  d.totals.forEach((tt) => {
    y += tt.strong ? 30 : 26;
    text(ctx, tt.label, L, y, { size: tt.strong ? 16 : 14, weight: tt.strong ? 800 : 600, color: tt.strong ? C.ink : C.muted });
    text(ctx, tt.value, R, y, { size: tt.strong ? 18 : 14, weight: 800, color: tt.strong ? C.accent : C.ink, align: 'right' });
  });

  // footer
  y += 34;
  if (d.seal) {
    text(ctx, '🔒 SHA-256 ' + d.seal, mid, y, { size: 10.5, color: C.muted, align: 'center', max: iw });
    y += 18;
  }
  text(ctx, d.site, mid, y, { size: 11, weight: 700, color: C.accent, align: 'center', max: iw });
  return y + 26;
}

/**
 * Build the PNG. `d` is plain data prepared by the app (names, formatted amounts, cup SVGs).
 * @returns {Promise<Blob>}
 */
export async function resultImage(d) {
  try {
    await Promise.all([500, 700, 800].map((w) => document.fonts.load(font(16, w), 'Đồng ₫')));
  } catch {
    /* system font fallback is fine */
  }
  const img = {
    payers: await Promise.all(d.payers.map((p) => svgImage(p.cup))),
    boss: await svgImage(d.boss.cup),
  };

  // pass 1: measure the height on a scratch canvas
  const scratch = document.createElement('canvas');
  scratch.width = W;
  scratch.height = 3000;
  const end = paint(scratch.getContext('2d'), d, img, 3000);

  // pass 2: draw for real at 2×
  const H = Math.ceil(end + 10 + PAD);
  const cv = document.createElement('canvas');
  cv.width = W * SCALE;
  cv.height = H * SCALE;
  const ctx = cv.getContext('2d');
  ctx.scale(SCALE, SCALE);
  paint(ctx, d, img, H);
  return new Promise((resolve, reject) => cv.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob failed'))), 'image/png'));
}
