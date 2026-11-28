import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPair, SignJWT } from "jose";
import { verifyGoogleIdentity } from "../backend/lib/google-identity.js";
const { publicKey, privateKey } = await generateKeyPair("RS256");
const options = {
  clientId: "test-google-client",
  nonce: "test-transaction-nonce",
};
const base = {
  email: "STUDENT@example.test",
  email_verified: true,
  nonce: options.nonce,
  name: "Test Student",
};
async function sign(
  claims = {},
  audience = options.clientId,
  issuer = "https://accounts.google.com",
  expiry = "5m",
) {
  return new SignJWT({ ...base, ...claims })
    .setProtectedHeader({ alg: "RS256" })
    .setSubject("google-student-subject")
    .setIssuer(issuer)
    .setAudience(audience)
    .setIssuedAt()
    .setExpirationTime(expiry)
    .sign(privateKey);
}
test("verified Google identities normalize the email without assigning a role", async () => {
  const profile = await verifyGoogleIdentity(await sign(), options, publicKey);
  assert.equal(profile.email, "student@example.test");
  assert.equal(profile.subject, "google-student-subject");
  assert.equal(profile.role, undefined);
});
test("Google sign-in requires the right audience and issuer", async () => {
  await assert.rejects(
    verifyGoogleIdentity(await sign({}, "other-client"), options, publicKey),
  );
  await assert.rejects(
    verifyGoogleIdentity(
      await sign({}, options.clientId, "https://evil.example"),
      options,
      publicKey,
    ),
  );
});
test("Google identity nonces are bound to the current browser transaction", async () => {
  await assert.rejects(
    verifyGoogleIdentity(
      await sign({ nonce: "another-browser" }),
      options,
      publicKey,
    ),
  );
});
test("unverified and expired Google identities are refused", async () => {
  await assert.rejects(
    verifyGoogleIdentity(
      await sign({ email_verified: false }),
      options,
      publicKey,
    ),
  );
  await assert.rejects(
    verifyGoogleIdentity(
      await sign({}, options.clientId, "https://accounts.google.com", "-1h"),
      options,
      publicKey,
    ),
  );
});
test("institution restrictions use the signed hosted-domain claim", async () => {
  await assert.rejects(
    verifyGoogleIdentity(
      await sign(),
      { ...options, allowedDomain: "school.example" },
      publicKey,
    ),
  );
  const profile = await verifyGoogleIdentity(
    await sign({ hd: "school.example" }),
    { ...options, allowedDomain: "school.example" },
    publicKey,
  );
  assert.equal(profile.subject, "google-student-subject");
});
test("forged Google signatures cannot authenticate a student", async () => {
  const different = await generateKeyPair("RS256");
  await assert.rejects(
    verifyGoogleIdentity(await sign(), options, different.publicKey),
  );
});
