import test from "node:test";
import assert from "node:assert/strict";
import { createECDH, randomBytes } from "node:crypto";
import {
  trustedPushEndpoint,
  subscriptionInput,
  safeNotificationHref,
  sealSubscription,
  openSubscription,
  categoryAllowed,
} from "../backend/lib/push-security.js";
process.env.MFA_ENCRYPTION_KEY = randomBytes(32).toString("base64");
test("push endpoints only accept known browser services and reject local or arbitrary hosts", () => {
  assert.equal(
    trustedPushEndpoint("https://fcm.googleapis.com/fcm/send/private"),
    true,
  );
  assert.equal(
    trustedPushEndpoint(
      "https://updates.push.services.mozilla.com/wpush/v2/private",
    ),
    true,
  );
  for (const value of [
    "http://fcm.googleapis.com/endpoint",
    "https://127.0.0.1/endpoint",
    "https://example.test/endpoint",
    "https://fcm.googleapis.com.evil.test/endpoint",
    "https://user:password@fcm.googleapis.com/endpoint",
    "https://fcm.googleapis.com:8443/endpoint",
  ])
    assert.equal(trustedPushEndpoint(value), false, value);
});
test("browser subscriptions validate encryption keys and remain encrypted per device", () => {
  const curve = createECDH("prime256v1");
  curve.generateKeys();
  const value = {
    endpoint: "https://fcm.googleapis.com/fcm/send/test",
    keys: {
      p256dh: curve.getPublicKey().toString("base64url"),
      auth: randomBytes(16).toString("base64url"),
    },
  };
  assert.equal(subscriptionInput.safeParse(value).success, true);
  assert.equal(
    subscriptionInput.safeParse({
      ...value,
      keys: { ...value.keys, auth: "short" },
    }).success,
    false,
  );
  const sealed = sealSubscription(value, "device-one");
  assert.ok(!sealed.includes(value.endpoint));
  assert.deepEqual(openSubscription(sealed, "device-one"), value);
  assert.throws(() => openSubscription(sealed, "device-two"));
});
test("notification destinations stay inside authenticated platform routes and categories respect preferences", () => {
  assert.equal(
    safeNotificationHref("/dashboard/library/resource-one"),
    "/dashboard/library/resource-one",
  );
  for (const value of [
    "https://outside.example/path",
    "//outside.example",
    "javascript:alert(1)",
    "/login",
    "/dashboard-malicious",
  ])
    assert.equal(safeNotificationHref(value), null);
  assert.equal(categoryAllowed({ resources: false }, "resources"), false);
  assert.equal(categoryAllowed(null, "cyiper"), false);
  assert.equal(categoryAllowed({ cyiper: true }, "cyiper"), true);
  assert.equal(categoryAllowed({ account: false }, "test"), true);
});
