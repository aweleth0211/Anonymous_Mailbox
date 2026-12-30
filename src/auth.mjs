import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

export const SESSION_COOKIE = "mailbox_session";
export const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEY_LENGTH = 64;

export function hashPasscode(passcode) {
  const salt = randomBytes(16);
  const digest = scryptSync(String(passcode), salt, SCRYPT_KEY_LENGTH, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
    maxmem: 64 * 1024 * 1024,
  });
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt.toString("base64url")}$${digest.toString("base64url")}`;
}

export function verifyPasscode(passcode, encodedHash) {
  try {
    if (typeof passcode !== "string" || typeof encodedHash !== "string") return false;
    const parts = encodedHash.split("$");
    if (parts.length !== 6 || parts[0] !== "scrypt") return false;
    const N = Number(parts[1]);
    const r = Number(parts[2]);
    const p = Number(parts[3]);
    if (N !== SCRYPT_N || r !== SCRYPT_R || p !== SCRYPT_P) return false;
    const salt = Buffer.from(parts[4], "base64url");
    const expected = Buffer.from(parts[5], "base64url");
    if (salt.length < 8 || expected.length !== SCRYPT_KEY_LENGTH) return false;
    const actual = scryptSync(passcode, salt, expected.length, {
      N,
      r,
      p,
      maxmem: 64 * 1024 * 1024,
    });
    return timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

export function createSessionToken(secret, nowMs = Date.now()) {
  const nowSeconds = Math.floor(nowMs / 1000);
  const payload = {
    sub: "owner",
    iat: nowSeconds,
    exp: nowSeconds + SESSION_TTL_SECONDS,
    n: randomBytes(9).toString("base64url"),
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const signature = createHmac("sha256", secret).update(encoded).digest("base64url");
  return `${encoded}.${signature}`;
}

export function verifySessionToken(token, secret, nowMs = Date.now()) {
  try {
    if (typeof token !== "string" || typeof secret !== "string" || secret.length < 32) return null;
    const dot = token.indexOf(".");
    if (dot <= 0 || dot !== token.lastIndexOf(".")) return null;
    const encoded = token.slice(0, dot);
    const supplied = Buffer.from(token.slice(dot + 1), "base64url");
    const expected = createHmac("sha256", secret).update(encoded).digest();
    if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return null;
    const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
    const nowSeconds = Math.floor(nowMs / 1000);
    if (payload.sub !== "owner" || !Number.isFinite(payload.exp) || payload.exp <= nowSeconds) return null;
    return payload;
  } catch {
    return null;
  }
}

export function parseCookieHeader(header) {
  const cookies = {};
  if (typeof header !== "string") return cookies;
  for (const piece of header.split(";")) {
    const index = piece.indexOf("=");
    if (index < 1) continue;
    const name = piece.slice(0, index).trim();
    const rawValue = piece.slice(index + 1).trim();
    try {
      cookies[name] = decodeURIComponent(rawValue);
    } catch {
      cookies[name] = rawValue;
    }
  }
  return cookies;
}

export function sessionCookie(token, { secure = false, ttlSeconds = SESSION_TTL_SECONDS } = {}) {
  const parts = [
    `${SESSION_COOKIE}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Strict",
    `Max-Age=${ttlSeconds}`,
  ];
  if (secure) parts.push("Secure");
  return parts.join("; ");
}

export function clearedSessionCookie({ secure = false } = {}) {
  return sessionCookie("", { secure, ttlSeconds: 0 });
}
