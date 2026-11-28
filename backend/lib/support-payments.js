import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { httpError } from "./errors.js";
import { supportReceiptEmail } from "./email-templates.js";

export function supportConfiguration(env = process.env) {
  const key = env.PAYSTACK_SECRET_KEY || "";
  return {
    enabled: /^sk_(test|live)_[A-Za-z0-9]+$/.test(key),
    mode: key.startsWith("sk_live_") ? "live" : "test",
    provider: "paystack",
    currency: "KES",
    minimum: 1,
    maximum: 100000,
    suggested: [50, 100, 250, 500],
  };
}
export function supportAmount(value) {
  if (
    typeof value !== "string" ||
    !/^(?:0|[1-9]\d{0,5})(?:\.\d{1,2})?$/.test(value)
  )
    throw httpError(
      400,
      "Enter an amount in Kenyan shillings, using up to two decimal places.",
    );
  const [whole, fraction = ""] = value.split(".");
  const amount = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (amount < 100 || amount > 10000000)
    throw httpError(400, "Choose an amount from KSh 1 to KSh 100,000.");
  return amount;
}
export const publicContribution = (item) => ({
  id: item.id,
  reference: item.reference,
  amount: item.amount,
  currency: item.currency,
  mode: item.mode,
  status: item.status,
  paidAt: item.paidAt,
  createdAt: item.createdAt,
});
async function paystack(
  path,
  { env = process.env, fetcher = fetch, body } = {},
) {
  if (!supportConfiguration(env).enabled)
    throw httpError(
      503,
      "Support payments are being connected. Please check back soon.",
    );
  let response, result;
  try {
    response = await fetcher(`https://api.paystack.co${path}`, {
      method: body ? "POST" : "GET",
      headers: {
        Authorization: `Bearer ${env.PAYSTACK_SECRET_KEY}`,
        "Content-Type": "application/json",
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
      redirect: "error",
    });
    result = await response.json();
  } catch {
    throw httpError(
      502,
      "The payment service could not be reached. Please try again shortly.",
    );
  }
  if (!response.ok || result.status !== true || !result.data)
    throw httpError(
      502,
      "The payment service could not complete this request. Please try again shortly.",
    );
  return result.data;
}
function callbackOrigin(env) {
  let url;
  try {
    url = new URL(env.APP_URL);
  } catch {
    throw httpError(
      503,
      "Payments are waiting for the application address to be configured.",
    );
  }
  if (
    !["https:", "http:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    (url.protocol === "http:" &&
      !["127.0.0.1", "localhost"].includes(url.hostname))
  )
    throw httpError(
      503,
      "The payment return address needs a secure application URL.",
    );
  return url.origin;
}
export async function initializeSupport(db, user, input, options = {}) {
  const env = options.env || process.env,
    config = supportConfiguration(env);
  if (!config.enabled)
    throw httpError(
      503,
      "Support payments are being connected. Please check back soon.",
    );
  const amount = supportAmount(input.amount),
    origin = callbackOrigin(env);
  const existing = await db.supportContribution.findUnique({
    where: { checkoutKey: input.checkoutKey },
  });
  const reuse = (item) => {
    if (
      item.userId !== user.id ||
      item.amount !== amount ||
      item.mode !== config.mode
    )
      throw httpError(409, "Start a new payment for this amount.");
    if (item.status === "paid")
      return { contribution: publicContribution(item), authorizationUrl: null };
    if (item.status !== "pending" || !item.authorizationUrl)
      throw httpError(
        409,
        "This payment request is already being processed. Check its status or start again.",
      );
    return {
      contribution: publicContribution(item),
      authorizationUrl: item.authorizationUrl,
    };
  };
  if (existing) return reuse(existing);
  let item;
  try {
    item = await db.supportContribution.create({
      data: {
        userId: user.id,
        payerEmail: user.email,
        amount,
        mode: config.mode,
        reference: `ol_support_${randomUUID().replaceAll("-", "")}`,
        checkoutKey: input.checkoutKey,
      },
    });
  } catch (error) {
    if (error.code !== "P2002") throw error;
    return reuse(
      await db.supportContribution.findUnique({
        where: { checkoutKey: input.checkoutKey },
      }),
    );
  }
  try {
    const data = await paystack("/transaction/initialize", {
      ...options,
      body: {
        email: item.payerEmail,
        amount,
        currency: "KES",
        reference: item.reference,
        callback_url: `${origin}/dashboard/support?reference=${encodeURIComponent(item.reference)}`,
        metadata: {
          purpose: "OpenLearn voluntary support",
          cancel_action: `${origin}/dashboard/support?cancelled=1`,
        },
      },
    });
    const url = new URL(data.authorization_url);
    if (
      url.protocol !== "https:" ||
      url.hostname !== "checkout.paystack.com" ||
      url.username ||
      url.password ||
      url.port ||
      data.reference !== item.reference
    )
      throw httpError(
        502,
        "The payment service returned an invalid checkout address.",
      );
    await db.supportContribution.updateMany({
      where: { id: item.id, status: "initializing" },
      data: { status: "pending", authorizationUrl: url.href },
    });
    item = await db.supportContribution.findUnique({ where: { id: item.id } });
    return {
      contribution: publicContribution(item),
      authorizationUrl: item.status === "paid" ? null : url.href,
    };
  } catch (error) {
    await db.supportContribution.updateMany({
      where: { id: item.id, status: "initializing" },
      data: { status: "failed" },
    });
    throw error;
  }
}
export function validatePayment(item, payment) {
  return (
    payment.reference === item.reference &&
    Number.isSafeInteger(payment.amount) &&
    payment.amount === item.amount &&
    payment.currency === item.currency &&
    payment.domain === item.mode &&
    typeof payment.customer?.email === "string" &&
    payment.customer.email.toLowerCase() === item.payerEmail.toLowerCase() &&
    /^\d+$/.test(String(payment.id)) &&
    String(payment.id).length <= 30
  );
}
export async function verifySupport(db, item, options = {}) {
  const config = supportConfiguration(options.env || process.env);
  if (!config.enabled || config.mode !== item.mode)
    throw httpError(
      503,
      "The payment connection is not available for this transaction.",
    );
  const payment = await paystack(
    `/transaction/verify/${encodeURIComponent(item.reference)}`,
    options,
  );
  if (!validatePayment(item, payment))
    throw httpError(
      409,
      "The payment details could not be confirmed. Please contact support with your reference.",
    );
  if (payment.status === "success") {
    await db.$transaction(async (tx) => {
      const paidAt = new Date(payment.paid_at || payment.paidAt);
      const claimed = await tx.supportContribution.updateMany({
        where: { id: item.id, status: { notIn: ["paid", "refunded"] } },
        data: {
          status: "paid",
          providerId: String(payment.id),
          paidAt: Number.isFinite(paidAt.getTime()) ? paidAt : new Date(),
        },
      });
      if (claimed.count && item.userId && item.mode === "live") {
        const user = await tx.user.findUnique({ where: { id: item.userId } });
        if (user?.status === "active" && user.email === item.payerEmail)
          await tx.mailJob.createMany({
            data: [
              {
                dedupeKey: `support:${item.reference}:receipt`,
                type: "support_receipt",
                userId: user.id,
                contributionId: item.id,
                recipient: item.payerEmail,
                ...supportReceiptEmail({
                  user,
                  contribution: { ...item, status: "paid" },
                }),
              },
            ],
            skipDuplicates: true,
          });
      }
    });
  } else if (payment.status === "reversed") {
    await db.supportContribution.updateMany({
      where: { id: item.id },
      data: { status: "refunded" },
    });
  } else if (["failed", "abandoned"].includes(payment.status)) {
    await db.supportContribution.updateMany({
      where: { id: item.id, status: { notIn: ["paid", "refunded"] } },
      data: { status: payment.status },
    });
  }
  return publicContribution(
    await db.supportContribution.findUnique({ where: { id: item.id } }),
  );
}
export function validPaystackSignature(raw, signature, secret) {
  if (!secret || !/^[a-fA-F0-9]{128}$/.test(signature || "")) return false;
  const expected = createHmac("sha512", secret).update(raw).digest();
  return timingSafeEqual(expected, Buffer.from(signature, "hex"));
}
