import test from "node:test";
import assert from "node:assert/strict";
import { generateStaffPassword } from "../src/lib/password-generator.mjs";
import { passwordInput } from "../backend/lib/validation.js";
test("generated staff passwords are unique, satisfy the server policy and contain each character group", () => {
  const values = new Set();
  for (let index = 0; index < 100; index++) {
    const value = generateStaffPassword();
    assert.equal(value.length, 20);
    assert.match(value, /[A-Z]/);
    assert.match(value, /[a-z]/);
    assert.match(value, /[2-9]/);
    assert.match(value, /[!@#$%*_-]/);
    assert.equal(Buffer.byteLength(value, "utf8"), 20);
    assert.equal(passwordInput.safeParse(value).success, true);
    values.add(value);
  }
  assert.equal(values.size, 100);
});
test("password generation rejects invalid lengths and missing secure randomness, and discards biased random bytes", () => {
  for (const size of [0, 15, 65, 1000, 18.5])
    assert.throws(() => generateStaffPassword(size));
  assert.throws(() => generateStaffPassword(20, {}), /unavailable/);
  let calls = 0;
  const source = {
    getRandomValues(bytes) {
      calls++;
      if (calls === 1) {
        bytes.fill(255);
        return bytes;
      }
      return crypto.getRandomValues(bytes);
    },
  };
  const value = generateStaffPassword(16, source);
  assert.equal(value.length, 16);
  assert.ok(calls > 16);
  assert.equal(passwordInput.safeParse(value).success, true);
});
