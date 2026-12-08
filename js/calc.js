// Pure money logic. All amounts are integer VND — no floating point money.

/** Parse a "thousands" input (e.g. "85" -> 85) into a safe non-negative integer. */
export function toK(v) {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/** Round up to the next multiple of `step`. */
export function roundUpTo(value, step) {
  return Math.ceil(value / step) * step;
}

/**
 * Sum of the bill in VND.
 * @param {{drink:string, priceK:number}[]} orders  drink '' = not chosen, 'none' = not drinking
 * @param {number} extraK  extra items (cake, ...) in thousands
 */
export function orderTotal(orders, extraK = 0) {
  const drinks = orders.reduce(
    (sum, o) => sum + (o && o.drink && o.drink !== 'none' ? toK(o.priceK) * 1000 : 0),
    0
  );
  return drinks + toK(extraK) * 1000;
}

/**
 * Split the bill.
 * - The boss pays up to `bossCap` (fixed budget, default 500.000 ₫).
 * - The rest is split between the 2 race losers, rounded to `step` (1.000 ₫).
 *   The very last finisher (payer1) carries the odd 1.000 ₫ so the sum is always exact.
 */
export function settle({ total, bossCap = 500000, step = 1000 }) {
  total = Math.max(0, Math.round(Number(total) || 0));
  bossCap = Math.max(0, Math.round(Number(bossCap) || 0));
  const bossPays = Math.min(total, bossCap);
  const surplus = bossCap - bossPays;
  const remaining = total - bossPays;
  const payer1 = Math.min(remaining, roundUpTo(remaining / 2, step));
  const payer2 = remaining - payer1;
  return {
    total,
    bossCap,
    bossPays,
    surplus,
    remaining,
    payer1,
    payer2,
    check: bossPays + payer1 + payer2 === total,
  };
}

const nf = new Intl.NumberFormat('vi-VN');
export function fmt(vnd) {
  return nf.format(Math.round(vnd)) + ' ₫'; // non-breaking space keeps "₫" on the same line
}
