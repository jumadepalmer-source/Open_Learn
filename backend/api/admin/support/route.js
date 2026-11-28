import { requireRole } from "@backend/lib/auth";
import { api, privateJson } from "@backend/lib/api";
import { prisma } from "@backend/lib/db";
import {
  publicContribution,
  supportConfiguration,
} from "@backend/lib/support-payments";
export const GET = api(async () => {
  await requireRole("super_admin");
  const [totals, recent] = await Promise.all([
    prisma.supportContribution.aggregate({
      where: { status: "paid", mode: "live" },
      _sum: { amount: true },
      _count: true,
    }),
    prisma.supportContribution.findMany({
      orderBy: { createdAt: "desc" },
      take: 50,
      include: { user: { select: { name: true } } },
    }),
  ]);
  return privateJson({
    configuration: supportConfiguration(),
    totalAmount: totals._sum.amount || 0,
    totalContributions: totals._count,
    contributions: recent.map((item) => ({
      ...publicContribution(item),
      name: item.user?.name || "Former account",
    })),
  });
});
