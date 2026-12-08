// Commit–reveal fairness seal.
// Before the race starts we show SHA-256(salt | finishing order). After the race anyone can re-hash the revealed
// salt + order and check it matches — proving the result was fixed before the animation and never changed.

export async function sha256Hex(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function randomSalt(bytes = 8) {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return [...a].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function sealMessage(salt, orderedNames) {
  return `${salt}|${orderedNames.join('>')}`;
}

/** @returns {Promise<{salt:string,msg:string,hash:string}|null>} null when Web Crypto is unavailable (non-HTTPS). */
export async function sealResult(orderedNames) {
  if (!globalThis.crypto?.subtle) return null;
  const salt = randomSalt();
  const msg = sealMessage(salt, orderedNames);
  return { salt, msg, hash: await sha256Hex(msg) };
}

export async function verifySeal(seal) {
  if (!seal || !globalThis.crypto?.subtle) return false;
  return (await sha256Hex(seal.msg)) === seal.hash;
}
