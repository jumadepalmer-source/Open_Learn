import { prisma } from "@backend/lib/db";
import { readBody } from "@backend/lib/request-body";
import {
  supportConfiguration,
  validPaystackSignature,
  verifySupport,
} from "@backend/lib/support-payments";
export const runtime = "nodejs";
// Provider-to-server route: the raw-body HMAC replaces browser Origin/session checks.
export async function POST(request) {
  try {
    if (!supportConfiguration().enabled)
      return Response.json(
        { error: "Payment connection unavailable." },
        { status: 503 },
      );
    const raw = await readBody(request, 131072);
    if (
      !validPaystackSignature(
        raw,
        request.headers.get("x-paystack-signature"),
        process.env.PAYSTACK_SECRET_KEY,
      )
    )
      return Response.json(
        { error: "Invalid payment signature." },
        { status: 401 },
      );
    let event;
    try {
      event = JSON.parse(raw.toString("utf8"));
    } catch {
      return Response.json({ error: "Invalid event." }, { status: 400 });
    }
    if (event.event !== "charge.success")
      return Response.json({ received: true });
    const reference = event.data?.reference;
    if (
      typeof reference !== "string" ||
      !/^ol_support_[a-f0-9]{32}$/.test(reference)
    )
      return Response.json({ received: true });
    const item = await prisma.supportContribution.findUnique({
      where: { reference },
    });
    if (!item) return Response.json({ received: true });
    await verifySupport(prisma, item);
    return Response.json({ received: true });
  } catch (error) {
    return Response.json(
      { error: "Payment confirmation could not be processed." },
      { status: error.status === 413 ? 413 : 503 },
    );
  }
}
