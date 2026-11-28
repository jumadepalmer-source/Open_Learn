import { requireUser } from "@backend/lib/auth";
import { api, privateJson } from "@backend/lib/api";
import { prisma } from "@backend/lib/db";
import {
  supportConfiguration,
  publicContribution,
} from "@backend/lib/support-payments";
import { coffeeDestination } from "@backend/lib/coffee-link";
export const GET = api(async () => {
  const user = await requireUser();
  const history = await prisma.supportContribution.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
    take: 10,
  });
  return privateJson({
    coffee: {
      href: "/api/support/coffee",
      configured: new URL(coffeeDestination()).pathname !== "/",
    },
    configuration: supportConfiguration(),
    contributions: history.map(publicContribution),
  });
});
