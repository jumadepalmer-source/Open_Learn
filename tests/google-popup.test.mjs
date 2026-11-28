import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { SignJWT } from "jose";
import {
  createPopupChallenge,
  verifyPopupChallenge,
} from "../backend/lib/google-popup.js";
import { mountGoogleSignInButton } from "../src/lib/google-sign-in.js";
import { isOpenLearnInstallation } from "../src/lib/pwa.js";

test("Google popup challenges bind the browser's CSRF value to a signed nonce", async () => {
  const key = randomBytes(48);
  const first = await createPopupChallenge(key);
  const second = await createPopupChallenge(key);
  assert.notEqual(first.nonce, second.nonce);
  assert.equal(
    await verifyPopupChallenge(first.transaction, first.csrf, key),
    first.nonce,
  );
  for (const [token, csrf, signingKey] of [
    [null, first.csrf, key],
    [first.transaction, second.csrf, key],
    [first.transaction, first.csrf, randomBytes(48)],
  ])
    await assert.rejects(
      verifyPopupChallenge(token, csrf, signingKey),
      (error) => error.status === 400,
    );
});
test("expired Google popup challenges cannot authenticate a new session", async () => {
  const key = randomBytes(48);
  const token = await new SignJWT({ nonce: "nonce", csrf: "csrf" })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer("openlearn-google-popup")
    .setIssuedAt()
    .setExpirationTime(Math.floor(Date.now() / 1000) - 1)
    .sign(key);
  await assert.rejects(
    verifyPopupChallenge(token, "csrf", key),
    (error) => error.status === 400,
  );
});
test("Google account picker uses popup mode, a nonce, and handles credentials once", () => {
  let config;
  const renders = [];
  const credentials = [];
  let width = 300;
  const identity = {
    initialize(options) {
      config = options;
    },
    renderButton(_, options) {
      renders.push(options);
    },
  };
  const container = {
    getBoundingClientRect: () => ({ width }),
    replaceChildren() {},
  };
  const button = mountGoogleSignInButton({
    identity,
    container,
    clientId: "client-id",
    nonce: "signed-nonce",
    onCredential: (token) => credentials.push(token),
    onError: () => assert.fail("Unexpected callback"),
  });
  assert.equal(config.ux_mode, "popup");
  assert.equal(config.nonce, "signed-nonce");
  assert.equal(config.use_fedcm_for_button, true);
  assert.equal(config.auto_select, false);
  assert.equal(config.button_auto_select, false);
  config.callback({ credential: "token" });
  config.callback({ credential: "token" });
  assert.deepEqual(credentials, ["token"]);
  width = 240;
  button.resize();
  assert.equal(renders.at(-1).width, 240);
  button.dispose();
  config.callback({ credential: "later-token" });
  assert.deepEqual(credentials, ["token"]);
});

test("the standard popup fallback keeps account selection and nonce verification", () => {
  let config;
  const button = mountGoogleSignInButton({
    identity: {
      initialize: (value) => {
        config = value;
      },
      renderButton: () => {},
    },
    container: {
      getBoundingClientRect: () => ({ width: 300 }),
      replaceChildren: () => {},
    },
    clientId: "client",
    nonce: "signed-nonce",
    useFedcm: false,
    onCredential: () => {},
    onError: () => {},
  });
  assert.equal(config.use_fedcm_for_button, false);
  assert.equal(config.ux_mode, "popup");
  assert.equal(config.nonce, "signed-nonce");
  assert.equal(config.auto_select, false);
  button.dispose();
});
test("PWA installation detection only accepts this origin's OpenLearn manifest", () => {
  const origin = "https://learning.example";
  assert.equal(
    isOpenLearnInstallation(
      { platform: "webapp", url: "/manifest.webmanifest", id: "/" },
      origin,
    ),
    true,
  );
  for (const app of [
    { platform: "webapp", url: "https://other.example/manifest.webmanifest" },
    { platform: "play", url: "/manifest.webmanifest" },
    { platform: "webapp", url: "/another-manifest.json" },
    {
      platform: "webapp",
      url: "/manifest.webmanifest",
      id: "https://other.example/",
    },
  ])
    assert.equal(isOpenLearnInstallation(app, origin), false);
});
