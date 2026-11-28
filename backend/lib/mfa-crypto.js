import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  createHash,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

function encryptionKey() {
  const encoded = process.env.MFA_ENCRYPTION_KEY || "";
  const key = Buffer.from(encoded, "base64");
  if (key.length !== 32 || key.toString("base64") !== encoded)
    throw new Error(
      "Administrator authenticator encryption is not configured.",
    );
  return key;
}
export function mfaConfigured() {
  try {
    encryptionKey();
    return true;
  } catch {
    return false;
  }
}
export function generateTotpSecret() {
  const bytes = randomBytes(20);
  let bits = 0,
    value = 0,
    output = "";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits) output += ALPHABET[(value << (5 - bits)) & 31];
  return output;
}
function decodeBase32(secret) {
  if (!/^[A-Z2-7]+$/.test(secret))
    throw new Error("Invalid authenticator secret.");
  let bits = 0,
    value = 0;
  const bytes = [];
  for (const character of secret) {
    value = (value << 5) | ALPHABET.indexOf(character);
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}
export function totpAtStep(secret, step, digits = 6) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const digest = createHmac("sha1", decodeBase32(secret))
    .update(counter)
    .digest();
  const offset = digest[digest.length - 1] & 15;
  return ((digest.readUInt32BE(offset) & 0x7fffffff) % 10 ** digits)
    .toString()
    .padStart(digits, "0");
}
export function matchingTotpStep(
  secret,
  code,
  { time = Date.now(), lastStep = -1 } = {},
) {
  if (!/^\d{6}$/.test(code)) return null;
  const current = Math.floor(time / 30000);
  for (const offset of [0, -1, 1]) {
    const step = current + offset;
    if (step < 0 || step <= lastStep) continue;
    if (
      timingSafeEqual(Buffer.from(totpAtStep(secret, step)), Buffer.from(code))
    )
      return step;
  }
  return null;
}
export function encryptTotpSecret(secret, userId) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  cipher.setAAD(Buffer.from(`openlearn:mfa:v1:${userId}`));
  const ciphertext = Buffer.concat([
    cipher.update(secret, "utf8"),
    cipher.final(),
  ]);
  return [
    "v1",
    iv.toString("base64url"),
    cipher.getAuthTag().toString("base64url"),
    ciphertext.toString("base64url"),
  ].join(".");
}
export function decryptTotpSecret(encrypted, userId) {
  const [version, iv, tag, ciphertext, extra] = String(encrypted).split(".");
  if (version !== "v1" || !iv || !tag || !ciphertext || extra)
    throw new Error("Invalid encrypted authenticator secret.");
  const decipher = createDecipheriv(
    "aes-256-gcm",
    encryptionKey(),
    Buffer.from(iv, "base64url"),
  );
  decipher.setAAD(Buffer.from(`openlearn:mfa:v1:${userId}`));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([
    decipher.update(Buffer.from(ciphertext, "base64url")),
    decipher.final(),
  ]).toString("utf8");
}
export function recoveryHash(code, userId) {
  const normalized = String(code).replace(/[\s-]/g, "").toUpperCase();
  if (!/^[A-F0-9]{20}$/.test(normalized)) return null;
  return createHmac("sha256", encryptionKey())
    .update(`openlearn:recovery:v1:${userId}:${normalized}`)
    .digest("hex");
}
export function newRecoveryCodes(userId) {
  const codes = Array.from({ length: 10 }, () =>
    randomBytes(10).toString("hex").toUpperCase().match(/.{4}/g).join("-"),
  );
  return { codes, hashes: codes.map((code) => recoveryHash(code, userId)) };
}
export const challengeHash = (value) =>
  createHash("sha256").update(value).digest("hex");
export function authenticatorUri(secret, email) {
  return `otpauth://totp/${encodeURIComponent(`OpenLearn:${email}`)}?${new URLSearchParams({ secret, issuer: "OpenLearn", algorithm: "SHA1", digits: "6", period: "30" })}`;
}
