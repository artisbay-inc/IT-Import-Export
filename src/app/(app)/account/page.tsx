import type { Metadata } from "next";
import { requireUser, MIN_PASSWORD } from "@/lib/auth";
import { day } from "@/lib/format";
import { ActionForm, Submit } from "@/components/client";
import { PageHead } from "@/components/ui";
import { changePassword, updateProfile } from "@/app/actions/auth";

export const metadata: Metadata = { title: "Account" };

const ROLE = { superadmin: "Artisbay team", dealer: "Dealer", member: "Member" } as const;

export default async function AccountPage() {
  const me = await requireUser();
  return (
    <>
      <PageHead title="Your account" />
      <div className="grid2 even">
        <section className="panel">
          <h2>Profile</h2>
          <dl className="specs" style={{ marginBottom: 14 }}>
            <dt>Email</dt>
            <dd>{me.email}</dd>
            <dt>Account</dt>
            <dd>{ROLE[me.role]}{me.company && !me.company.isHouse ? `, ${me.company.name}` : ""}</dd>
            {me.role === "member" && (
              <>
                <dt>Access until</dt>
                <dd>{me.accessUntil ? day(me.accessUntil) : "No end date"}</dd>
              </>
            )}
          </dl>
          <ActionForm action={updateProfile} className="stack">
            <label className="f">
              Name
              <input name="name" defaultValue={me.name} required maxLength={100} autoComplete="name" />
            </label>
            <div className="row2">
              <label className="f">
                Phone / WhatsApp
                <input name="phone" defaultValue={me.phone} maxLength={40} autoComplete="tel" />
              </label>
              <label className="f">
                Country
                <input name="country" defaultValue={me.country} maxLength={60} autoComplete="country-name" />
              </label>
            </div>
            <p className="note">To change your email, ask {me.role === "member" ? "your dealer" : "Artisbay"}.</p>
            <div><Submit>Save</Submit></div>
          </ActionForm>
        </section>
        <section className="panel">
          <h2>Change password</h2>
          <ActionForm action={changePassword} className="stack" resetOnSuccess>
            <input type="email" name="username" value={me.email} autoComplete="username" readOnly hidden />
            <label className="f">
              Current password
              <input name="current" type="password" autoComplete="current-password" required maxLength={200} />
            </label>
            <label className="f">
              New password
              <input name="password" type="password" autoComplete="new-password" minLength={MIN_PASSWORD} required maxLength={200} />
            </label>
            <label className="f">
              New password again
              <input name="password2" type="password" autoComplete="new-password" minLength={MIN_PASSWORD} required maxLength={200} />
            </label>
            <div><Submit>Change password</Submit></div>
          </ActionForm>
        </section>
      </div>
    </>
  );
}
