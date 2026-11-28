import test from "node:test";
import assert from "node:assert/strict";
import { coffeeDestination } from "../backend/lib/coffee-link.js";
test("the temporary coffee link opens the requested provider homepage and supports a future personal page", () => {
  assert.equal(coffeeDestination({}), "https://buymeacoffee.com/");
  assert.equal(
    coffeeDestination({
      BUY_ME_A_COFFEE_URL:
        "https://www.buymeacoffee.com/openlearn?source=profile",
    }),
    "https://buymeacoffee.com/openlearn",
  );
  for (const value of [
    "javascript:alert(1)",
    "https://buymeacoffee.com.attacker.test/openlearn",
    "https://user@buymeacoffee.com/openlearn",
    "http://buymeacoffee.com/openlearn",
  ])
    assert.equal(
      coffeeDestination({ BUY_ME_A_COFFEE_URL: value }),
      "https://buymeacoffee.com/",
    );
});
