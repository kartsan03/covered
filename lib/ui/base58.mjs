// Pure base58 and base64 byte helpers (browser- and server-safe, no Node imports).
const ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const INDEX = Object.fromEntries([...ALPHABET].map((ch, i) => [ch, BigInt(i)]));

/** Encode raw bytes (e.g. a 64-byte Solana transaction signature) to base58. */
export function encodeBase58(bytes) {
  if (!(bytes instanceof Uint8Array)) {
    throw new TypeError('Expected Uint8Array');
  }
  if (bytes.length === 0) return '';
  let leadingZeros = 0;
  while (leadingZeros < bytes.length && bytes[leadingZeros] === 0) leadingZeros++;

  let value = 0n;
  for (let i = leadingZeros; i < bytes.length; i++) {
    value = (value << 8n) | BigInt(bytes[i]);
  }

  let encoded = '';
  while (value > 0n) {
    const rem = Number(value % 58n);
    encoded = ALPHABET[rem] + encoded;
    value /= 58n;
  }
  return '1'.repeat(leadingZeros) + encoded;
}

/** Validate a base58 string decodes to exactly `expectedBytes` bytes. */
export function isBase58Bytes(str, expectedBytes, minLen, maxLen) {
  if (typeof str !== 'string' || str.length < minLen || str.length > maxLen) return false;
  if (!/^[1-9A-HJ-NP-Za-km-z]+$/.test(str)) return false;
  let value = 0n;
  for (const ch of str) {
    value = value * 58n + INDEX[ch];
  }
  let leadingZeros = 0;
  while (leadingZeros < str.length && str[leadingZeros] === '1') leadingZeros++;
  const hexLen = value === 0n ? 0 : value.toString(16).length;
  const byteLength = value === 0n ? 0 : Math.ceil(hexLen / 2);
  return byteLength + leadingZeros === expectedBytes;
}

/** Validate a Solana wallet public key (base58, 32 decoded bytes). */
export function isPublicKey(account) {
  return isBase58Bytes(account, 32, 32, 44);
}

/** Validate a Solana transaction signature (base58, 64 decoded bytes). */
export function isSignature(sig) {
  return isBase58Bytes(sig, 64, 64, 88);
}

/** Decode canonical base64 to Uint8Array without relying on Node Buffer. */
export function base64ToBytes(b64) {
  if (typeof b64 !== 'string' || b64.length === 0 || b64.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) {
    throw new Error('Invalid base64 string');
  }
  if (typeof atob === 'function') {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  const table = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const padding = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
  const out = new Uint8Array((b64.length * 3) / 4 - padding);
  let pos = 0;
  for (let i = 0; i < b64.length; i += 4) {
    const a = table.indexOf(b64[i]);
    const b = table.indexOf(b64[i + 1]);
    const c = b64[i + 2] === '=' ? 0 : table.indexOf(b64[i + 2]);
    const d = b64[i + 3] === '=' ? 0 : table.indexOf(b64[i + 3]);
    const n = (a << 18) | (b << 12) | (c << 6) | d;
    out[pos++] = (n >> 16) & 255;
    if (b64[i + 2] !== '=') out[pos++] = (n >> 8) & 255;
    if (b64[i + 3] !== '=') out[pos++] = n & 255;
  }
  return out;
}

/** Shorten an address or signature for display (e.g. 7xK2…9pQw). */
export function shortHash(value, head = 4, tail = 4) {
  if (typeof value !== 'string' || value.length <= head + tail + 1) return value || '';
  return `${value.slice(0, head)}\u2026${value.slice(-tail)}`;
}
