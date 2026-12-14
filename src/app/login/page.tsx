import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Brand } from "@/components/Brand";
import { ActionForm, Submit } from "@/components/client";
import { signIn } from "@/app/actions/auth";
import { blockedReason, currentUser, homeFor } from "@/lib/auth";
import { getSettings } from "@/lib/settings";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage() {
  const user = await currentUser();
  if (user) redirect(blockedReason(user) ? "/blocked" : homeFor(user.role));
  const s = await getSettings();
  return (
    <main className="auth">
      <div className="panel">
        <Brand name={s.siteName} />
        <h1>Sign in</h1>
        <p className="note" style={{ marginBottom: 16 }}>Japanese car auctions, live lots and results.</p>
        <ActionForm action={signIn} className="stack">
          <label className="f">
            Email
            <input name="email" type="email" autoComplete="username" required autoFocus maxLength={160} />
          </label>
          <label className="f">
            Password
            <input name="password" type="password" autoComplete="current-password" required maxLength={200} />
          </label>
          <Submit className="btn block">Sign in</Submit>
        </ActionForm>
        <hr className="sep" />
        <p className="note">
          Forgot your password, or no account yet? Ask your dealer for a sign-in link.
          {s.contactWhatsapp && <> Artisbay on WhatsApp: <span className="nowrap">{s.contactWhatsapp}</span>.</>}
          {s.contactEmail && <> Email: <a className="link" href={`mailto:${s.contactEmail}`}>{s.contactEmail}</a>.</>}
        </p>
      </div>
    </main>
  );
}
