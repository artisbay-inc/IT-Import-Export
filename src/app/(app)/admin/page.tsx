import type { Metadata } from "next";
import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { recentActivity } from "@/lib/activity";
import { dateTime, num, todayJapan, yen } from "@/lib/format";
import { PageHead } from "@/components/ui";
import { ActivityList } from "@/components/Activity";

export const metadata: Metadata = { title: "Overview" };

export default async function AdminHome() {
  await requireUser(["superadmin"]);
  const today = new Date(`${todayJapan()}T00:00:00Z`);
  const [companies, memberCounts, pendingAll, upcoming, lastRun, activity] = await Promise.all([
    prisma.company.findMany({ orderBy: { name: "asc" } }),
    prisma.user.groupBy({ by: ["companyId"], where: { role: "member", active: true }, _count: true }),
    prisma.bidRequest.groupBy({ by: ["companyId"], where: { status: "pending" }, _count: true }),
    prisma.lot.count({ where: { status: "upcoming", auctionDate: { gte: today } } }),
    prisma.feedRun.findFirst({ orderBy: { startedAt: "desc" } }),
    recentActivity(null, 20),
  ]);
  const members = new Map(memberCounts.map((m) => [m.companyId, m._count]));
  const pending = new Map(pendingAll.map((p) => [p.companyId, p._count]));
  const dealers = companies.filter((c) => !c.isHouse);
  const active = dealers.filter((c) => c.active);
  const revenue = active.reduce((s, c) => s + c.monthlyFeeJpy, 0);
  const totalMembers = [...members.values()].reduce((a, b) => a + b, 0);
  const house = companies.find((c) => c.isHouse);
  return (
    <>
      <PageHead title="Overview" text="Dealer companies, members and the auction data." />
      <div className="tiles">
        <Link className="tile" href="/admin/companies">
          <small>Dealer companies</small>
          <strong className="num">{active.length}</strong>
          <span>{dealers.length - active.length ? `${dealers.length - active.length} paused` : "all active"}</span>
        </Link>
        <div className="tile">
          <small>Monthly fees</small>
          <strong className="num">{yen(revenue)}</strong>
          <span>from active dealers</span>
        </div>
        <div className="tile">
          <small>Active members</small>
          <strong className="num">{num(totalMembers)}</strong>
          <span>{house ? `${members.get(house.id) ?? 0} with Artisbay Direct` : ""}</span>
        </div>
        <Link className="tile" href={house ? `/admin/companies/${house.id}?bids=pending` : "/admin/companies"}>
          <small>Your bid requests</small>
          <strong className="num">{house ? pending.get(house.id) ?? 0 : 0}</strong>
          <span>new, from Artisbay Direct members</span>
        </Link>
        <Link className="tile" href="/admin/feed">
          <small>Upcoming lots</small>
          <strong className="num">{num(upcoming)}</strong>
          <span>{lastRun ? `last import ${lastRun.status === "failed" ? "FAILED" : "ok"}, ${dateTime(lastRun.startedAt)}` : "no import yet"}</span>
        </Link>
      </div>
      <div className="grid2">
        <section className="tablebox" aria-label="Companies">
          <table>
            <thead>
              <tr>
                <th scope="col">Company</th>
                <th scope="col" className="r">Seats used</th>
                <th scope="col" className="r">Fee / month</th>
                <th scope="col" className="r">New bids</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {companies.map((c) => (
                <tr key={c.id} className="hover">
                  <td>
                    <Link className="link" href={`/admin/companies/${c.id}`}>{c.name}</Link>
                    <div className="small muted">{[c.city, c.country].filter(Boolean).join(", ")}</div>
                  </td>
                  <td className="r num">{members.get(c.id) ?? 0} / {c.seats}</td>
                  <td className="r num">{c.isHouse ? "—" : yen(c.monthlyFeeJpy)}</td>
                  <td className="r num">{pending.get(c.id) ?? 0}</td>
                  <td>
                    {c.isHouse ? <span className="pill navy">Artisbay</span> : c.active ? <span className="pill good">Active</span> : <span className="pill neutral">Paused</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <section className="panel">
          <h2>Recent activity</h2>
          <ActivityList rows={activity} />
        </section>
      </div>
    </>
  );
}
