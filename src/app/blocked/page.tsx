import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Brand } from "@/components/Brand";
import { signOut } from "@/app/actions/auth";
import { blockedReason, currentUser, homeFor } from "@/lib/auth";
import { getSettings } from "@/lib/settings";

export const metadata: Metadata = { title: "No access" };

export default async function BlockedPage() {
  const user = await currentUser();
  if (!user) redirect("/login");
  const reason = blockedReason(user);
  if (!reason) redirect(homeFor(user.role));
  const s = await getSettings();
  const who = user.role === "member" ? "your dealer" + (user.company ? ` (${user.company.name})` : "") : "Artisbay";
  return (
    <main className="auth">
      <div className="panel">
        <Brand name={s.siteName} />
        <h1>No access right now</h1>
        <p className="msg info" style={{ margin: "10px 0" }}>{reason}</p>
        <p className="note" style={{ marginBottom: 16 }}>
          To continue, contact {who}.
          {s.contactWhatsapp && <> Artisbay on WhatsApp: <span className="nowrap">{s.contactWhatsapp}</span>.</>}
          {s.contactEmail && <> Email: <a className="link" href={`mailto:${s.contactEmail}`}>{s.contactEmail}</a>.</>}
        </p>
        <form action={signOut}>
          <button className="btn ghost block" type="submit">Sign out</button>
        </form>
      </div>
    </main>
  );
}
