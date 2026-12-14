import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getSettings } from "@/lib/settings";
import { dateTime } from "@/lib/format";
import { ActionForm, ConfirmSubmit, Submit } from "@/components/client";
import { PageHead } from "@/components/ui";
import { addAdmin, adminLink, removeAdmin, saveSettings } from "@/app/actions/admin";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const me = await requireUser(["superadmin"]);
  const [s, team] = await Promise.all([
    getSettings(),
    prisma.user.findMany({ where: { role: "superadmin" }, orderBy: { name: "asc" } }),
  ]);
  return (
    <>
      <PageHead title="Settings" />
      <div className="grid2 even">
        <section className="panel">
          <h2>Platform</h2>
          <ActionForm action={saveSettings} className="stack">
            <label className="f">
              Dollar rate (yen for 1 USD)
              <input name="usdJpy" inputMode="decimal" defaultValue={s.usdJpy} required maxLength={10} />
              <span className="hint">Used for the dollar prices next to yen. Update it when the rate moves.</span>
            </label>
            <label className="f">Platform name<input name="siteName" defaultValue={s.siteName} maxLength={60} /></label>
            <div className="row2">
              <label className="f">WhatsApp for help<input name="contactWhatsapp" defaultValue={s.contactWhatsapp} maxLength={40} placeholder="+81 …" /></label>
              <label className="f">Email for help<input name="contactEmail" type="email" defaultValue={s.contactEmail} maxLength={160} /></label>
            </div>
            <p className="note">The help contacts show on the sign-in page and when someone&apos;s access has ended.</p>
            <div><Submit>Save settings</Submit></div>
          </ActionForm>
        </section>
        <section className="panel">
          <h2>Artisbay team</h2>
          <p className="note" style={{ marginBottom: 10 }}>People with full access to everything.</p>
          <table>
            <tbody>
              {team.map((u) => (
                <tr key={u.id}>
                  <td>
                    <b>{u.name}</b>
                    <div className="small muted">{u.email}</div>
                    <div className="small muted">{u.passwordHash ? `Last sign-in: ${u.lastLoginAt ? dateTime(u.lastLoginAt) : "never"}` : "Not activated yet"}</div>
                  </td>
                  <td className="r">
                    {u.id === me.id ? (
                      <span className="small muted">You</span>
                    ) : (
                      <div className="stack" style={{ justifyItems: "end" }}>
                        <ActionForm action={adminLink}>
                          <input type="hidden" name="id" value={u.id} />
                          <Submit className="btn sm ghost">{u.passwordHash ? "Password link" : "Setup link"}</Submit>
                        </ActionForm>
                        <ActionForm action={removeAdmin}>
                          <input type="hidden" name="id" value={u.id} />
                          <ConfirmSubmit confirm={`Remove ${u.name}?`}>Remove</ConfirmSubmit>
                        </ActionForm>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <hr className="sep" />
          <h3 style={{ fontSize: 18, marginBottom: 8 }}>Add a team member</h3>
          <ActionForm action={addAdmin} className="stack" resetOnSuccess>
            <div className="row2">
              <label className="f">Name<input name="name" required maxLength={100} /></label>
              <label className="f">Email<input name="email" type="email" required maxLength={160} /></label>
            </div>
            <div><Submit className="btn navy">Add</Submit></div>
          </ActionForm>
        </section>
      </div>
    </>
  );
}
