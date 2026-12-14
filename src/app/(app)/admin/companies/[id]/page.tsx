import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { recentActivity } from "@/lib/activity";
import { usdRate } from "@/lib/settings";
import { dateTime } from "@/lib/format";
import { ActionForm, ConfirmSubmit, Submit } from "@/components/client";
import { PageHead } from "@/components/ui";
import { ActivityList } from "@/components/Activity";
import { AddPersonForm, BidFilterLinks, BidsBoard, PeopleTable, SeatMeter, bidFilter } from "@/components/manage";
import { deleteCompany, setCompanyActive, updateCompany } from "@/app/actions/admin";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ bids?: string }> };

async function load(raw: string) {
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? prisma.company.findUnique({ where: { id } }) : null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const c = await load((await params).id);
  return { title: c?.name ?? "Company" };
}

export default async function CompanyPage({ params, searchParams }: Props) {
  const me = await requireUser(["superadmin"]);
  const company = await load((await params).id);
  if (!company) notFound();
  const filter = bidFilter((await searchParams).bids);
  const [people, bids, grouped, bidCounts, rate, activity] = await Promise.all([
    prisma.user.findMany({ where: { companyId: company.id }, orderBy: [{ active: "desc" }, { name: "asc" }] }),
    prisma.bidRequest.findMany({
      where: { companyId: company.id, status: { in: filter.statuses } },
      include: { lot: true, member: true, decidedBy: true },
      orderBy: [{ lot: { auctionDate: filter.key === "done" || filter.key === "all" ? "desc" : "asc" } }, { createdAt: "asc" }],
      take: 300,
    }),
    prisma.bidRequest.groupBy({ by: ["status"], where: { companyId: company.id }, _count: true }),
    prisma.bidRequest.groupBy({ by: ["memberId"], where: { companyId: company.id }, _count: true }),
    usdRate(),
    recentActivity(company.id, 15),
  ]);
  const members = people.filter((p) => p.role === "member");
  const staff = people.filter((p) => p.role === "dealer");
  const used = members.filter((m) => m.active).length;
  const counts = Object.fromEntries(grouped.map((g) => [g.status, g._count]));
  const base = `/admin/companies/${company.id}`;

  return (
    <>
      <PageHead
        title={company.name}
        crumbs={[{ href: "/admin/companies", label: "Companies" }]}
        text={company.isHouse ? "Artisbay's own members. You handle their bid requests here." : [company.city, company.country].filter(Boolean).join(", ") || undefined}
      >
        {company.isHouse ? <span className="pill navy">Artisbay</span> : company.active ? <span className="pill good">Active</span> : <span className="pill neutral">Paused</span>}
      </PageHead>

      <h2 className="section-title">Bid requests</h2>
      <BidFilterLinks base={base} current={filter.key} counts={counts} />
      <BidsBoard bids={bids} rate={rate} />

      <div className="grid2" style={{ marginTop: 22 }}>
        <div className="stack-lg">
          <div>
            <h2 className="section-title">Members</h2>
            <PeopleTable people={members} selfId={me.id} counts={new Map(bidCounts.map((b) => [b.memberId, b._count]))} />
          </div>
          {!company.isHouse && (
            <div>
              <h2 className="section-title">Dealer staff</h2>
              <PeopleTable people={staff} selfId={me.id} />
            </div>
          )}
          <section className="panel">
            <h2>Activity</h2>
            <ActivityList rows={activity} />
          </section>
        </div>

        <div className="stack-lg">
          <SeatMeter used={used} seats={company.seats} />
          <section className="panel">
            <h2>Add a member</h2>
            <AddPersonForm companyId={company.id} role="member" seatsLeft={company.seats - used} />
          </section>
          {!company.isHouse && (
            <section className="panel">
              <h2>Add dealer staff</h2>
              <AddPersonForm companyId={company.id} role="dealer" />
            </section>
          )}
          <section className="panel">
            <h2>Company details</h2>
            <ActionForm action={updateCompany} className="stack">
              <input type="hidden" name="id" value={company.id} />
              <label className="f">Company name<input name="name" defaultValue={company.name} required maxLength={120} /></label>
              <div className="row2">
                <label className="f">City<input name="city" defaultValue={company.city} maxLength={60} /></label>
                <label className="f">Country<input name="country" defaultValue={company.country} maxLength={60} /></label>
              </div>
              <div className="row2">
                <label className="f">Phone<input name="phone" defaultValue={company.phone} maxLength={40} /></label>
                <label className="f">Email<input name="companyEmail" type="email" defaultValue={company.email} maxLength={160} /></label>
              </div>
              <div className="row2">
                <label className="f">Member seats<input name="seats" inputMode="numeric" defaultValue={company.seats} required maxLength={6} /></label>
                <label className="f">Fee per month (¥)<input name="monthlyFee" inputMode="numeric" defaultValue={company.monthlyFeeJpy} maxLength={11} disabled={company.isHouse} /></label>
              </div>
              <label className="f">Notes (only Artisbay sees these)<textarea name="notes" defaultValue={company.notes} maxLength={2000} /></label>
              <div><Submit>Save</Submit></div>
            </ActionForm>
            <p className="note" style={{ marginTop: 8 }}>Added {dateTime(company.createdAt)}.</p>
          </section>
          {!company.isHouse && (
            <section className="panel stack">
              <h2>Access</h2>
              <ActionForm action={setCompanyActive} className="stack">
                <input type="hidden" name="id" value={company.id} />
                <input type="hidden" name="active" value={company.active ? "0" : "1"} />
                <p className="note">
                  {company.active
                    ? "Pausing stops all of this company's dealers and members from signing in (for example, an unpaid month). Nothing is deleted."
                    : "This company is paused. Its dealers and members can't sign in."}
                </p>
                <div>
                  {company.active ? <ConfirmSubmit className="btn ghost" confirm="Click again to pause">Pause company</ConfirmSubmit> : <Submit className="btn ok">Resume company</Submit>}
                </div>
              </ActionForm>
              {!company.active && (
                <ActionForm action={deleteCompany} className="stack">
                  <input type="hidden" name="id" value={company.id} />
                  <hr className="sep" style={{ margin: 0 }} />
                  <label className="f">
                    Delete for good: type the company name
                    <input name="confirm" autoComplete="off" maxLength={200} />
                  </label>
                  <p className="note">This deletes the company with all its dealer and member accounts and their bid requests. It can&apos;t be undone.</p>
                  <div><Submit className="btn no">Delete company</Submit></div>
                </ActionForm>
              )}
            </section>
          )}
        </div>
      </div>
    </>
  );
}
