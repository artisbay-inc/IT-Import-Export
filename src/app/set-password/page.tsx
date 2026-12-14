import type { Metadata } from "next";
import Link from "next/link";
import { Brand } from "@/components/Brand";
import { ActionForm, Submit } from "@/components/client";
import { setPassword } from "@/app/actions/auth";
import { MIN_PASSWORD, findLink } from "@/lib/auth";
import { getSettings } from "@/lib/settings";

export const metadata: Metadata = { title: "Choose a password", referrer: "no-referrer" };

export default async function SetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token = "" } = await searchParams;
  const [link, s] = await Promise.all([findLink(String(token)), getSettings()]);
  return (
    <main className="auth">
      <div className="panel">
        <Brand name={s.siteName} />
        {!link ? (
          <>
            <h1>This link doesn&apos;t work</h1>
            <p className="note" style={{ margin: "8px 0 16px" }}>
              It has expired or was already used. Ask your dealer (or Artisbay) for a new link.
            </p>
            <Link className="btn ghost block" href="/login">Go to sign in</Link>
          </>
        ) : (
          <>
            <h1>{link.purpose === "setup" ? `Welcome, ${link.user.name}` : "Choose a new password"}</h1>
            <p className="note" style={{ marginBottom: 16 }}>
              You will sign in with <b>{link.user.email}</b>. Choose a password of at least {MIN_PASSWORD} characters.
            </p>
            <ActionForm action={setPassword} className="stack">
              <input type="hidden" name="token" value={String(token)} />
              <input type="email" name="username" value={link.user.email} autoComplete="username" readOnly hidden />
              <label className="f">
                New password
                <input name="password" type="password" autoComplete="new-password" minLength={MIN_PASSWORD} maxLength={200} required autoFocus />
              </label>
              <label className="f">
                Same password again
                <input name="password2" type="password" autoComplete="new-password" minLength={MIN_PASSWORD} maxLength={200} required />
              </label>
              <Submit className="btn block">Save and sign in</Submit>
            </ActionForm>
          </>
        )}
      </div>
    </main>
  );
}
