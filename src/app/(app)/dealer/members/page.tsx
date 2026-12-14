import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { PageHead } from "@/components/ui";
import { AddPersonForm, PeopleTable, SeatMeter } from "@/components/manage";

export const metadata: Metadata = { title: "Members" };

export default async function DealerMembers() {
  const me = await requireUser(["dealer"]);
  const company = me.company!;
  const [members, staff, bidCounts] = await Promise.all([
    prisma.user.findMany({ where: { companyId: company.id, role: "member" }, orderBy: [{ active: "desc" }, { name: "asc" }] }),
    prisma.user.findMany({ where: { companyId: company.id, role: "dealer" }, orderBy: { name: "asc" } }),
    prisma.bidRequest.groupBy({ by: ["memberId"], where: { companyId: company.id }, _count: true }),
  ]);
  const used = members.filter((m) => m.active).length;
  const counts = new Map(bidCounts.map((b) => [b.memberId, b._count]));
  return (
    <>
      <PageHead title="Members" text="People who can search the auctions and send you bid requests. Each active member uses one seat." />
      <div className="grid2">
        <div className="stack-lg">
          <PeopleTable people={members} selfId={me.id} counts={counts} />
          <section className="panel">
            <h2>Dealer staff</h2>
            <p className="note" style={{ marginBottom: 8 }}>People who manage this company. Ask Artisbay to add or remove staff.</p>
            <ul style={{ margin: 0, paddingLeft: 18 }}>
              {staff.map((s) => <li key={s.id}>{s.name} · {s.email}</li>)}
            </ul>
          </section>
        </div>
        <div className="stack-lg">
          <SeatMeter used={used} seats={company.seats} />
          <section className="panel">
            <h2>Add a member</h2>
            <AddPersonForm companyId={company.id} role="member" seatsLeft={company.seats - used} />
          </section>
        </div>
      </div>
    </>
  );
}
