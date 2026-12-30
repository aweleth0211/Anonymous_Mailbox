/**
 * Cloudflare Workers 可用的 Web Crypto 口令 / 会话实现。
 * 本地 Node 默认仍用 scrypt；线上 Worker 用 PBKDF2-SHA256（迭代次数较少，
 * 以适应 Workers 免费计划的 CPU 限制，因此服务端限流同样重要）。
 */

export const WEB_PBKDF2_ITERATIONS = 5000;
const SESSION_COOKIE_SUBJECT = "owner";
const encoder = new TextEncoder();
const decoder = new TextDecoder();

function toBase64Url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromBase64Url(value) {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]*$/.test(value)) throw new Error("invalid base64url");
  const padded = value.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (value.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

async function derivePbkdf2(passcode, salt, iterations, byteLength) {
  const key = await crypto.subtle.importKey("raw", encoder.encode(passcode), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations },
    key,
    byteLength * 8,
  );
  return new Uint8Array(bits);
}

function timingSafeEqualBytes(left, right) {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) difference |= left[index] ^ right[index];
  return difference === 0;
}

export async function hashPasscodeWeb(
  passcode,
  { iterations = WEB_PBKDF2_ITERATIONS, salt = crypto.getRandomValues(new Uint8Array(16)) } = {},
) {
  if (!Number.isInteger(iterations) || iterations < 1000 || iterations > 500_000) {
    throw new Error("PBKDF2 iterations out of range");
  }
  const digest = await derivePbkdf2(String(passcode), salt, iterations, 32);
  return `pbkdf2_sha256$${iterations}$${toBase64Url(salt)}$${toBase64Url(digest)}`;
}

export async function verifyPasscodeWeb(passcode, encodedHash) {
  try {
    if (typeof passcode !== "string" || typeof encodedHash !== "string") return false;
    const parts = encodedHash.split("$");
    if (parts.length !== 4 || parts[0] !== "pbkdf2_sha256") return false;
    const iterations = Number(parts[1]);
    if (!Number.isInteger(iterations) || iterations < 1000 || iterations > 500_000) return false;
    const salt = fromBase64Url(parts[2]);
    const expected = fromBase64Url(parts[3]);
    if (salt.length < 8 || expected.length < 16 || expected.length > 64) return false;
    const actual = await derivePbkdf2(passcode, salt, iterations, expected.length);
    return timingSafeEqualBytes(actual, expected);
  } catch {
    return false;
  }
}

async function importHmacKey(secret) {
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

export async function createSessionTokenWeb(secret, nowMs = Date.now()) {
  if (typeof secret !== "string" || secret.length < 32) throw new Error("SESSION_SECRET too short");
  const nowSeconds = Math.floor(nowMs / 1000);
  const payload = {
    sub: SESSION_COOKIE_SUBJECT,
    iat: nowSeconds,
    exp: nowSeconds + 7 * 24 * 60 * 60,
    n: toBase64Url(crypto.getRandomValues(new Uint8Array(9))),
  };
  const encoded = toBase64Url(encoder.encode(JSON.stringify(payload)));
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", await importHmacKey(secret), encoder.encode(encoded)));
  return `${encoded}.${toBase64Url(signature)}`;
}

export async function verifySessionTokenWeb(token, secret, nowMs = Date.now()) {
  try {
    if (typeof token !== "string" || typeof secret !== "string" || secret.length < 32) return null;
    const dot = token.indexOf(".");
    if (dot <= 0 || dot !== token.lastIndexOf(".")) return null;
    const encoded = token.slice(0, dot);
    const supplied = fromBase64Url(token.slice(dot + 1));
    const expected = new Uint8Array(await crypto.subtle.sign("HMAC", await importHmacKey(secret), encoder.encode(encoded)));
    if (!timingSafeEqualBytes(supplied, expected)) return null;
    const payload = JSON.parse(decoder.decode(fromBase64Url(encoded)));
    const nowSeconds = Math.floor(nowMs / 1000);
    if (payload.sub !== SESSION_COOKIE_SUBJECT || !Number.isFinite(payload.exp) || payload.exp <= nowSeconds) return null;
    return payload;
  } catch {
    return null;
  }
}

export const WEB_CRYPTO_AUTH = Object.freeze({
  verifyPasscode: verifyPasscodeWeb,
  createSessionToken: createSessionTokenWeb,
  verifySessionToken: verifySessionTokenWeb,
});
