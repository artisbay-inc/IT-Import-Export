import type { Metadata } from "next";
import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { recentActivity } from "@/lib/activity";
import { day, todayJapan, yen } from "@/lib/format";
import { PageHead } from "@/components/ui";
import { SeatMeter } from "@/components/manage";
import { ActivityList } from "@/components/Activity";

export const metadata: Metadata = { title: "Dealer" };

export default async function DealerHome() {
  const me = await requireUser(["dealer"]);
  const company = me.company!;
  const today = new Date(`${todayJapan()}T00:00:00Z`);
  const soon = new Date(today.getTime() + 7 * 86400_000);
  const [used, pending, placed, wonMonth, ending, activity] = await Promise.all([
    prisma.user.count({ where: { companyId: company.id, role: "member", active: true } }),
    prisma.bidRequest.count({ where: { companyId: company.id, status: "pending" } }),
    prisma.bidRequest.count({ where: { companyId: company.id, status: "placed" } }),
    prisma.bidRequest.aggregate({
      where: { companyId: company.id, status: "won", decidedAt: { gte: new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1)) } },
      _count: true, _sum: { finalPriceJpy: true },
    }),
    prisma.user.findMany({
      where: { companyId: company.id, role: "member", active: true, accessUntil: { gte: today, lte: soon } },
      orderBy: { accessUntil: "asc" },
    }),
    recentActivity(company.id, 12),
  ]);
  return (
    <>
      <PageHead title={company.name} text="Your members, their bid requests and your seats." />
      <div className="tiles">
        <Link className="tile" href="/dealer/bids?bids=pending">
          <small>New bid requests</small>
          <strong className="num">{pending}</strong>
          <span>waiting for you</span>
        </Link>
        <Link className="tile" href="/dealer/bids?bids=placed">
          <small>Bids placed</small>
          <strong className="num">{placed}</strong>
          <span>result to enter</span>
        </Link>
        <div className="tile">
          <small>Won this month</small>
          <strong className="num">{wonMonth._count}</strong>
          <span>{yen(wonMonth._sum.finalPriceJpy ?? 0)} in cars</span>
        </div>
        <SeatMeter used={used} seats={company.seats} />
      </div>
      <div className="grid2">
        <section className="panel">
          <h2>Access ending in the next 7 days</h2>
          {ending.length === 0 ? (
            <p className="note">No member&apos;s access ends this week.</p>
          ) : (
            <ul style={{ margin: 0, paddingLeft: 18 }}>
              {ending.map((m) => (
                <li key={m.id}>
                  {m.name}: until {day(m.accessUntil)}
                </li>
              ))}
            </ul>
          )}
          <p className="note" style={{ marginTop: 10 }}>
            Extend access in <Link className="link" href="/dealer/members">Members</Link>.
          </p>
        </section>
        <section className="panel">
          <h2>Recent activity</h2>
          <ActivityList rows={activity} />
        </section>
      </div>
    </>
  );
}
