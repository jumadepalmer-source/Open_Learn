import test from "node:test";
import assert from "node:assert/strict";
import { createPushSubscriber } from "../src/lib/browser-push.mjs";
test("slow browser push registration times out without duplicate subscriptions and a retry can recover its late result", async () => {
  let calls = 0,
    finish;
  const manager = {
    subscribe: () => {
      calls++;
      return new Promise((resolve) => {
        finish = resolve;
      });
    },
  };
  const subscribe = createPushSubscriber({ timeout: 15 });
  await assert.rejects(subscribe(manager, {}), /taking longer/);
  const retry = subscribe(manager, {});
  finish({ endpoint: "fixture" });
  assert.deepEqual(await retry, { endpoint: "fixture" });
  assert.equal(calls, 1);
});
