import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { usdRate } from "@/lib/settings";
import { PageHead } from "@/components/ui";
import { BidFilterLinks, BidsBoard, bidFilter } from "@/components/manage";

export const metadata: Metadata = { title: "Bid requests" };

export default async function DealerBids({ searchParams }: { searchParams: Promise<{ bids?: string }> }) {
  const me = await requireUser(["dealer"]);
  const filter = bidFilter((await searchParams).bids);
  const [bids, grouped, rate] = await Promise.all([
    prisma.bidRequest.findMany({
      where: { companyId: me.companyId!, status: { in: filter.statuses } },
      include: { lot: true, member: true, decidedBy: true },
      orderBy: [{ lot: { auctionDate: filter.key === "done" || filter.key === "all" ? "desc" : "asc" } }, { createdAt: "asc" }],
      take: 300,
    }),
    prisma.bidRequest.groupBy({ by: ["status"], where: { companyId: me.companyId! }, _count: true }),
    usdRate(),
  ]);
  const counts = Object.fromEntries(grouped.map((g) => [g.status, g._count]));
  return (
    <>
      <PageHead
        title="Bid requests"
        text="Members send a maximum price. Place the bid at the auction, then enter the result here so the member sees it."
      />
      <BidFilterLinks base="/dealer/bids" current={filter.key} counts={counts} />
      <BidsBoard bids={bids} rate={rate} />
    </>
  );
}
