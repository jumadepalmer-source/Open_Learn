import { requireUser } from "@backend/lib/auth";
import { api } from "@backend/lib/api";
import { coffeeDestination } from "@backend/lib/coffee-link";
export const GET = api(async () => {
  await requireUser();
  return new Response(null, {
    status: 307,
    headers: {
      Location: coffeeDestination(),
      "Cache-Control": "private, no-store",
      "Referrer-Policy": "no-referrer",
    },
  });
});
