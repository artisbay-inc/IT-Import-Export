import type { Metadata } from "next";
import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { yen } from "@/lib/format";
import { ActionForm, Submit } from "@/components/client";
import { PageHead } from "@/components/ui";
import { createCompany } from "@/app/actions/admin";

export const metadata: Metadata = { title: "Companies" };

export default async function CompaniesPage() {
  await requireUser(["superadmin"]);
  const [companies, members, dealers, pending] = await Promise.all([
    prisma.company.findMany({ orderBy: [{ isHouse: "desc" }, { active: "desc" }, { name: "asc" }] }),
    prisma.user.groupBy({ by: ["companyId"], where: { role: "member", active: true }, _count: true }),
    prisma.user.findMany({ where: { role: "dealer" }, select: { companyId: true, name: true }, orderBy: { name: "asc" } }),
    prisma.bidRequest.groupBy({ by: ["companyId"], where: { status: "pending" }, _count: true }),
  ]);
  const used = new Map(members.map((m) => [m.companyId, m._count]));
  const waiting = new Map(pending.map((p) => [p.companyId, p._count]));
  return (
    <>
      <PageHead title="Companies" text="Dealer companies resell memberships to their own customers. Artisbay Direct holds your own members." />
      <div className="grid2">
        <section className="tablebox" aria-label="Companies">
          <table className="wide">
            <thead>
              <tr>
                <th scope="col">Company</th>
                <th scope="col">Dealer staff</th>
                <th scope="col" className="r">Members</th>
                <th scope="col" className="r">Fee / month</th>
                <th scope="col" className="r">New bids</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {companies.map((c) => (
                <tr key={c.id} className="hover">
                  <td>
                    <Link className="link" href={`/admin/companies/${c.id}`}><b>{c.name}</b></Link>
                    <div className="small muted">{[c.city, c.country].filter(Boolean).join(", ")}</div>
                  </td>
                  <td className="small">{dealers.filter((d) => d.companyId === c.id).map((d) => d.name).join(", ") || <span className="muted">—</span>}</td>
                  <td className="r num">{used.get(c.id) ?? 0} / {c.seats}</td>
                  <td className="r num">{c.isHouse ? "—" : yen(c.monthlyFeeJpy)}</td>
                  <td className="r num">{waiting.get(c.id) ?? 0}</td>
                  <td>{c.isHouse ? <span className="pill navy">Artisbay</span> : c.active ? <span className="pill good">Active</span> : <span className="pill neutral">Paused</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <section className="panel">
          <h2>Add a dealer company</h2>
          <ActionForm action={createCompany} className="stack" resetOnSuccess>
            <label className="f">Company name<input name="name" required maxLength={120} /></label>
            <div className="row2">
              <label className="f">City<input name="city" maxLength={60} /></label>
              <label className="f">Country<input name="country" maxLength={60} /></label>
            </div>
            <div className="row2">
              <label className="f">Phone<input name="phone" maxLength={40} /></label>
              <label className="f">Email<input name="companyEmail" type="email" maxLength={160} /></label>
            </div>
            <div className="row2">
              <label className="f">
                Member seats
                <input name="seats" inputMode="numeric" defaultValue="10" required maxLength={6} />
              </label>
              <label className="f">
                Fee per month (¥)
                <input name="monthlyFee" inputMode="numeric" defaultValue="30000" maxLength={11} />
              </label>
            </div>
            <p className="note">Plans in the proposal: 10 seats ¥30,000 · 25 seats ¥60,000 · 50 seats ¥100,000.</p>
            <hr className="sep" style={{ margin: "4px 0" }} />
            <p className="note"><b>Dealer account</b> (the person who manages the company; optional now, you can add staff later)</p>
            <div className="row2">
              <label className="f">Name<input name="ownerName" maxLength={100} /></label>
              <label className="f">Email<input name="ownerEmail" type="email" maxLength={160} /></label>
            </div>
            <label className="f">Notes (only Artisbay sees these)<textarea name="notes" maxLength={2000} /></label>
            <div><Submit>Create company</Submit></div>
          </ActionForm>
        </section>
      </div>
    </>
  );
}
