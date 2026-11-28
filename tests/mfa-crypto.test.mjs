import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import {
  totpAtStep,
  matchingTotpStep,
  generateTotpSecret,
  encryptTotpSecret,
  decryptTotpSecret,
  newRecoveryCodes,
  recoveryHash,
  authenticatorUri,
} from "../backend/lib/mfa-crypto.js";
process.env.MFA_ENCRYPTION_KEY = randomBytes(32).toString("base64");
const secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
test("authenticator codes match the published RFC 6238 SHA1 vectors", () => {
  for (const [time, expected] of [
    [59, "94287082"],
    [1111111109, "07081804"],
    [1111111111, "14050471"],
    [1234567890, "89005924"],
    [2000000000, "69279037"],
    [20000000000, "65353130"],
  ])
    assert.equal(totpAtStep(secret, Math.floor(time / 30), 8), expected);
});
test("six-digit codes allow one clock step and reject replayed or malformed values", () => {
  const step = 123456;
  const code = totpAtStep(secret, step);
  assert.equal(matchingTotpStep(secret, code, { time: step * 30000 }), step);
  assert.equal(
    matchingTotpStep(secret, code, { time: (step + 1) * 30000 }),
    step,
  );
  assert.equal(
    matchingTotpStep(secret, code, { time: (step + 2) * 30000 }),
    null,
  );
  assert.equal(
    matchingTotpStep(secret, code, { time: step * 30000, lastStep: step }),
    null,
  );
  assert.equal(
    matchingTotpStep(secret, "12345 ", { time: step * 30000 }),
    null,
  );
});
test("authenticator secrets are encrypted and bound to their administrator", () => {
  const value = generateTotpSecret();
  assert.match(value, /^[A-Z2-7]{32}$/);
  const encrypted = encryptTotpSecret(value, "admin-one");
  assert.ok(!encrypted.includes(value));
  assert.equal(decryptTotpSecret(encrypted, "admin-one"), value);
  assert.throws(() => decryptTotpSecret(encrypted, "admin-two"));
  assert.throws(() => decryptTotpSecret(encrypted + "A", "admin-one"));
  const uri = new URL(authenticatorUri(value, "admin@example.test"));
  assert.equal(uri.protocol, "otpauth:");
  assert.equal(uri.searchParams.get("issuer"), "OpenLearn");
});
test("recovery codes are random, user-bound keyed hashes and normalize pasted formatting", () => {
  const { codes, hashes } = newRecoveryCodes("admin-one");
  assert.equal(codes.length, 10);
  assert.equal(new Set(codes).size, 10);
  assert.equal(
    recoveryHash(codes[0].toLowerCase().replaceAll("-", " "), "admin-one"),
    hashes[0],
  );
  assert.notEqual(recoveryHash(codes[0], "admin-two"), hashes[0]);
  assert.equal(recoveryHash("123456", "admin-one"), null);
  assert.ok(!hashes.includes(codes[0]));
});
