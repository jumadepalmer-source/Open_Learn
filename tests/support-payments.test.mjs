import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import {
  supportAmount,
  supportConfiguration,
  initializeSupport,
  validatePayment,
  validPaystackSignature,
  publicContribution,
} from "../backend/lib/support-payments.js";
const env = {
  PAYSTACK_SECRET_KEY: "sk_test_controlledfixture",
  APP_URL: "https://learn.example.test",
};
const item = {
  id: "fixture",
  userId: "student",
  payerEmail: "learner@example.test",
  amount: 12550,
  currency: "KES",
  mode: "test",
  status: "pending",
  reference: "ol_support_" + "a".repeat(32),
};
const payment = {
  id: 123456,
  reference: item.reference,
  amount: 12550,
  currency: "KES",
  domain: "test",
  status: "success",
  customer: { email: item.payerEmail },
};
test("support amounts use exact minor units and reject overflow, exponent notation, negative values and extra decimals", () => {
  assert.equal(supportAmount("125.50"), 12550);
  assert.equal(supportAmount("1.01"), 101);
  assert.equal(supportAmount("100000"), 10000000);
  for (const value of [
    "0",
    "0.99",
    "-5",
    "1e3",
    "1.001",
    "100000.01",
    "9999999999999",
    "NaN",
    "1,000",
    125,
    "Infinity",
  ])
    assert.throws(() => supportAmount(value), { status: 400 });
});
test("missing payment configuration stays disabled and never returns a secret", () => {
  assert.equal(supportConfiguration({}).enabled, false);
  assert.equal(supportConfiguration(env).mode, "test");
  assert.equal(
    supportConfiguration({ PAYSTACK_SECRET_KEY: "sk_live_abcdef" }).mode,
    "live",
  );
  assert.ok(
    !JSON.stringify(supportConfiguration(env)).includes(
      env.PAYSTACK_SECRET_KEY,
    ),
  );
});
test("the raw-body payment signature rejects payload tampering, malformed lengths and a different key", () => {
  const raw = Buffer.from(
    JSON.stringify({ event: "charge.success", data: payment }),
  );
  const signature = createHmac("sha512", env.PAYSTACK_SECRET_KEY)
    .update(raw)
    .digest("hex");
  assert.equal(
    validPaystackSignature(raw, signature, env.PAYSTACK_SECRET_KEY),
    true,
  );
  for (const value of [null, "", "a", signature.slice(2), "z".repeat(128)])
    assert.equal(
      validPaystackSignature(raw, value, env.PAYSTACK_SECRET_KEY),
      false,
    );
  assert.equal(
    validPaystackSignature(
      Buffer.concat([raw, Buffer.from(" ")]),
      signature,
      env.PAYSTACK_SECRET_KEY,
    ),
    false,
  );
  assert.equal(validPaystackSignature(raw, signature, "another-key"), false);
});
test("payment confirmation requires the original amount, currency, reference, payer and test/live mode", () => {
  assert.equal(validatePayment(item, payment), true);
  for (const change of [
    { amount: 100 },
    { amount: "12550" },
    { currency: "USD" },
    { reference: "other" },
    { domain: "live" },
    { customer: { email: "other@example.test" } },
    { id: null },
  ])
    assert.equal(validatePayment(item, { ...payment, ...change }), false);
});
test("checkout is initialized on the server with the stored email, exact amount and a fixed own-origin callback", async () => {
  let stored;
  const db = {
    supportContribution: {
      findUnique: async () => stored || null,
      create: async ({ data }) =>
        (stored = {
          id: "created",
          currency: "KES",
          status: "initializing",
          ...data,
        }),
      updateMany: async ({ data }) => {
        stored = { ...stored, ...data };
        return { count: 1 };
      },
    },
  };
  const result = await initializeSupport(
    db,
    { id: "student", email: item.payerEmail },
    { amount: "125.50", checkoutKey: "request-key" },
    {
      env,
      fetcher: async (url, options) => {
        assert.equal(url, "https://api.paystack.co/transaction/initialize");
        assert.equal(
          options.headers.Authorization,
          `Bearer ${env.PAYSTACK_SECRET_KEY}`,
        );
        const body = JSON.parse(options.body);
        assert.equal(body.email, item.payerEmail);
        assert.equal(body.amount, 12550);
        assert.equal(body.currency, "KES");
        assert.equal(
          new URL(body.callback_url).origin,
          "https://learn.example.test",
        );
        return Response.json({
          status: true,
          data: {
            authorization_url: "https://checkout.paystack.com/fixture",
            reference: body.reference,
          },
        });
      },
    },
  );
  assert.equal(result.contribution.status, "pending");
  assert.equal(
    result.authorizationUrl,
    "https://checkout.paystack.com/fixture",
  );
  assert.ok(!JSON.stringify(result).includes("payerEmail"));
});
test("checkout retries cannot change the owner or amount of an idempotent request", async () => {
  const db = {
    supportContribution: {
      findUnique: async () => ({
        ...item,
        authorizationUrl: "https://checkout.paystack.com/fixture",
      }),
    },
  };
  const input = { amount: "125.50", checkoutKey: "same-key" };
  const result = await initializeSupport(db, { id: "student" }, input, {
    env,
    fetcher: () => assert.fail("must reuse existing checkout"),
  });
  assert.equal(
    result.authorizationUrl,
    "https://checkout.paystack.com/fixture",
  );
  await assert.rejects(
    initializeSupport(db, { id: "different-user" }, input, { env }),
    { status: 409 },
  );
  await assert.rejects(
    initializeSupport(
      db,
      { id: "student" },
      { ...input, amount: "1" },
      { env },
    ),
    { status: 409 },
  );
});
test("unconfigured checkout never creates a pending contribution or calls a payment provider", async () => {
  await assert.rejects(
    initializeSupport(
      {},
      { id: "student" },
      { amount: "50", checkoutKey: "key" },
      { env: {}, fetcher: () => assert.fail("must not call provider") },
    ),
    { status: 503 },
  );
  assert.equal("payerEmail" in publicContribution(item), false);
});
