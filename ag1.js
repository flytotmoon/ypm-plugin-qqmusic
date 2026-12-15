// QQ 音乐网页写请求使用的 ag-1 加密。
// - 请求体：AES-128-GCM（12 字节随机 IV，密文与 16 字节认证标签按顺序拼接，再整体 Base64）
// - 响应：按固定 21 字节密钥循环异或后得到 JSON 文本
//
// 协议来自 jixunmoe/qmweb-sign（MIT，见 LICENSE-UPSTREAM-QMWEB-SIGN）。
// 这里的 AES / GCM 是按 NIST SP 800-38D 写的最小实现，不依赖 WebCrypto，
// 因为 YesPlayMusic 的 QuickJS 环境只提供 host.crypto.md5 / aesEcbEncrypt。

const REQUEST_KEY = new Uint8Array([189, 48, 95, 16, 208, 255, 116, 182, 239, 84, 218, 184, 53, 181, 225, 207]);
const RESPONSE_KEY = new Uint8Array([122, 63, 140, 29, 94, 155, 47, 10, 108, 77, 126, 139, 31, 58, 92, 157, 14, 43, 111, 74, 129]);
const RCON = new Uint8Array([0x01, 0x02, 0x04, 0x08, 0x10, 0x20, 0x40, 0x80, 0x1b, 0x36]);

function gf8Mul(a, b) {
  let product = 0;
  for (let i = 0; i < 8; i++) {
    if (b & 1) product ^= a;
    const high = a & 0x80;
    a = (a << 1) & 0xff;
    if (high) a ^= 0x1b;
    b >>= 1;
  }
  return product;
}

function gf8Inverse(value) {
  if (value === 0) return 0;
  let result = 1;
  let base = value;
  let exponent = 254;
  while (exponent > 0) {
    if (exponent & 1) result = gf8Mul(result, base);
    base = gf8Mul(base, base);
    exponent >>= 1;
  }
  return result;
}

const rotl8 = (value, shift) => ((value << shift) | (value >>> (8 - shift))) & 0xff;

// 直接按定义生成 S 盒，避免手抄 256 个值抄错。
const SBOX = new Uint8Array(256);
for (let i = 0; i < 256; i++) {
  const inverse = gf8Inverse(i);
  SBOX[i] = (inverse ^ rotl8(inverse, 1) ^ rotl8(inverse, 2) ^ rotl8(inverse, 3) ^
    rotl8(inverse, 4) ^ 0x63) & 0xff;
}

function expandKey(key) {
  if (!key || key.length !== 16) throw new Error('AES-128 key must be 16 bytes');
  const words = new Uint8Array(176);
  words.set(key);
  let generated = 16;
  let round = 0;
  while (generated < 176) {
    let t0 = words[generated - 4];
    let t1 = words[generated - 3];
    let t2 = words[generated - 2];
    let t3 = words[generated - 1];
    if (generated % 16 === 0) {
      const first = t0;
      t0 = SBOX[t1] ^ RCON[round++];
      t1 = SBOX[t2];
      t2 = SBOX[t3];
      t3 = SBOX[first];
    }
    const base = generated;
    words[base] = words[base - 16] ^ t0;
    words[base + 1] = words[base - 15] ^ t1;
    words[base + 2] = words[base - 14] ^ t2;
    words[base + 3] = words[base - 13] ^ t3;
    generated += 4;
  }
  return words;
}

const xtime = (value) => ((value << 1) & 0xff) ^ (value & 0x80 ? 0x1b : 0);

function encryptBlock(roundKeys, input) {
  const state = new Uint8Array(16);
  for (let i = 0; i < 16; i++) state[i] = input[i] ^ roundKeys[i];
  for (let round = 1; round <= 10; round++) {
    for (let i = 0; i < 16; i++) state[i] = SBOX[state[i]];
    const shifted = new Uint8Array(16);
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 4; c++) shifted[r + 4 * c] = state[r + 4 * ((c + r) & 3)];
    }
    if (round !== 10) {
      for (let c = 0; c < 4; c++) {
        const at = 4 * c;
        const a0 = shifted[at], a1 = shifted[at + 1], a2 = shifted[at + 2], a3 = shifted[at + 3];
        shifted[at] = xtime(a0) ^ xtime(a1) ^ a1 ^ a2 ^ a3;
        shifted[at + 1] = a0 ^ xtime(a1) ^ xtime(a2) ^ a2 ^ a3;
        shifted[at + 2] = a0 ^ a1 ^ xtime(a2) ^ xtime(a3) ^ a3;
        shifted[at + 3] = xtime(a0) ^ a0 ^ a1 ^ a2 ^ xtime(a3);
      }
    }
    const offset = round * 16;
    for (let i = 0; i < 16; i++) state[i] = shifted[i] ^ roundKeys[offset + i];
  }
  return state;
}

const blockToBigInt = (block) => {
  let value = 0n;
  for (let i = 0; i < block.length; i++) value = (value << 8n) | BigInt(block[i]);
  return value;
};

const bigIntToBlock = (value) => {
  const block = new Uint8Array(16);
  for (let i = 15; i >= 0; i--) {
    block[i] = Number(value & 0xffn);
    value >>= 8n;
  }
  return block;
};

// GF(2^128) 乘法（GCM 的比特顺序：每字节高位在前）。
const GCM_REDUCTION = 0xe1000000000000000000000000000000n;
function gcmMultiply(x, y) {
  let z = 0n;
  let v = y;
  for (let i = 127; i >= 0; i--) {
    if ((x >> BigInt(i)) & 1n) z ^= v;
    if (v & 1n) v = (v >> 1n) ^ GCM_REDUCTION;
    else v >>= 1n;
  }
  return z;
}

function ghash(hashKey, ciphertext) {
  let sum = 0n;
  for (let offset = 0; offset < ciphertext.length; offset += 16) {
    const block = new Uint8Array(16);
    block.set(ciphertext.subarray(offset, Math.min(offset + 16, ciphertext.length)));
    sum = gcmMultiply(sum ^ blockToBigInt(block), hashKey);
  }
  const lengths = new Uint8Array(16);
  let bits = BigInt(ciphertext.length) * 8n;
  for (let i = 0; i < 8; i++) {
    lengths[15 - i] = Number(bits & 0xffn);
    bits >>= 8n;
  }
  return gcmMultiply(sum ^ blockToBigInt(lengths), hashKey);
}

function incrementCounter(counter) {
  for (let i = 15; i >= 12; i--) {
    counter[i] = (counter[i] + 1) & 0xff;
    if (counter[i] !== 0) break;
  }
}

export function aesGcmEncrypt(key, iv, plaintext) {
  if (!key || key.length !== 16) throw new Error('AES-128 key must be 16 bytes');
  if (!iv || iv.length !== 12) throw new Error('GCM IV must be 12 bytes');
  const roundKeys = expandKey(key);
  const zero = new Uint8Array(16);
  const hashKey = blockToBigInt(encryptBlock(roundKeys, zero));
  const j0 = new Uint8Array(16);
  j0.set(iv);
  j0[15] = 1;
  const tagMask = encryptBlock(roundKeys, j0);
  const ciphertext = new Uint8Array(plaintext.length);
  const counter = new Uint8Array(j0);
  for (let offset = 0; offset < plaintext.length; offset += 16) {
    incrementCounter(counter);
    const stream = encryptBlock(roundKeys, counter);
    const end = Math.min(offset + 16, plaintext.length);
    for (let i = 0; i < end - offset; i++) ciphertext[offset + i] = plaintext[offset + i] ^ stream[i];
  }
  const tagSum = ghash(hashKey, ciphertext);
  const tagBytes = bigIntToBlock(tagSum);
  const result = new Uint8Array(ciphertext.length + 16);
  result.set(ciphertext);
  for (let i = 0; i < 16; i++) result[ciphertext.length + i] = tagMask[i] ^ tagBytes[i];
  return result;
}

function bytesToBase64(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  return btoa(binary);
}

function randomBytes(length) {
  const bytes = new Uint8Array(length);
  if (typeof crypto !== 'undefined' && crypto && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
    return bytes;
  }
  let offset = 0;
  let counter = 0;
  while (offset < length) {
    const seed = `${Date.now()}:${Math.random()}:${Math.random()}:${counter++}:${typeof host !== 'undefined' ? `${host.platform}:${host.arch}` : ''}`;
    const hex = host.crypto.md5(seed);
    for (let i = 0; i < hex.length && offset < length; i += 2) {
      bytes[offset++] = parseInt(hex.slice(i, i + 2), 16);
    }
  }
  return bytes;
}

// 返回 Base64(IV || 密文 || 16 字节认证标签)。请求体直接使用这个字符串。
export function encodeAG1(text, iv) {
  const nonce = iv || randomBytes(12);
  const plaintext = new TextEncoder().encode(text);
  const encrypted = aesGcmEncrypt(REQUEST_KEY, nonce, plaintext);
  const data = new Uint8Array(12 + encrypted.length);
  data.set(nonce);
  data.set(encrypted, 12);
  return bytesToBase64(data);
}

// 响应是密文按 21 字节密钥异或后的 UTF-8 JSON。
export function decodeAG1Response(data) {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  const decoded = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) decoded[i] = bytes[i] ^ RESPONSE_KEY[i % RESPONSE_KEY.length];
  return new TextDecoder().decode(decoded);
}
