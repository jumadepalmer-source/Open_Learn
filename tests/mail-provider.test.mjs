import test from "node:test";
import assert from "node:assert/strict";
import { sendBrevoMail } from "../backend/lib/brevo.js";
import { mailConfigured, mailProvider } from "../backend/lib/mailer.js";
const env = {
  MAIL_PROVIDER: "brevo",
  BREVO_API_KEY: "private-test-key",
  MAIL_FROM_EMAIL: "support@example.test",
  MAIL_FROM_NAME: "OpenLearn",
};
test("Brevo sends transactional content through its API and requires confirmed acceptance", async () => {
  let request;
  assert.equal(
    await sendBrevoMail(
      {
        to: "learner@example.test",
        subject: "A new resource",
        text: "Resource",
        html: "<p>Resource</p>",
      },
      {
        env,
        fetchImpl: async (url, options) => {
          request = { url, options };
          return Response.json({ messageId: "test-message" }, { status: 201 });
        },
      },
    ),
    true,
  );
  assert.equal(request.url, "https://api.brevo.com/v3/smtp/email");
  assert.equal(request.options.headers["api-key"], env.BREVO_API_KEY);
  const body = JSON.parse(request.options.body);
  assert.deepEqual(body.sender, {
    email: env.MAIL_FROM_EMAIL,
    name: "OpenLearn",
  });
  assert.deepEqual(body.to, [{ email: "learner@example.test" }]);
  assert.equal(body.htmlContent, "<p>Resource</p>");
  assert.equal(body.textContent, "Resource");
});
test("provider errors keep only safe codes for the outbox, including IP restrictions", async () => {
  await assert.rejects(
    () =>
      sendBrevoMail(
        { to: "learner@example.test", subject: "Hello", text: "Hello" },
        {
          env,
          fetchImpl: async () =>
            Response.json(
              { code: "unauthorized", message: env.BREVO_API_KEY },
              { status: 401 },
            ),
        },
      ),
    (error) =>
      error.code === "brevo_401_unauthorized" &&
      !error.message.includes(env.BREVO_API_KEY),
  );
  await assert.rejects(
    () =>
      sendBrevoMail(
        { to: "learner@example.test", subject: "Hello", text: "Hello" },
        { env, fetchImpl: async () => Response.json({}) },
      ),
    { code: "brevo_unconfirmed" },
  );
});
test("disabled email cannot fall back to a live provider and incomplete Brevo setup cannot consume jobs", async () => {
  assert.equal(mailProvider(env), "brevo");
  assert.equal(mailConfigured(env), true);
  assert.equal(mailConfigured({ ...env, MAIL_PROVIDER: "disabled" }), false);
  assert.equal(mailConfigured({ ...env, MAIL_FROM_EMAIL: "" }), false);
  assert.equal(
    await sendBrevoMail(
      { to: "learner@example.test" },
      {
        env: { ...env, BREVO_API_KEY: "" },
        fetchImpl: () => assert.fail("Unconfigured mail must not call Brevo"),
      },
    ),
    false,
  );
});
