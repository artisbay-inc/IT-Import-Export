"use client";
// Small interactive pieces. Everything else renders on the server.
import { createContext, startTransition, useActionState, useContext, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import type { FormState } from "@/lib/validate";

const Pending = createContext(false);

/**
 * A form that runs a server action and shows its answer under the fields.
 * Fields keep what was typed when the action reports an error.
 */
export function ActionForm({
  action, children, className, resetOnSuccess = false, id,
}: {
  action: (state: FormState, fd: FormData) => Promise<FormState>;
  children: React.ReactNode;
  className?: string;
  resetOnSuccess?: boolean;
  id?: string;
}) {
  const [state, run, pending] = useActionState(action, null);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok && resetOnSuccess) ref.current?.reset();
  }, [state, resetOnSuccess]);
  return (
    <form
      id={id}
      ref={ref}
      className={className}
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
        startTransition(() => run(fd));
      }}
    >
      <Pending.Provider value={pending}>{children}</Pending.Provider>
      {state?.error && <p className="msg err" role="alert" data-at={state.at}>{state.error}</p>}
      {state?.ok && <p className="msg ok" role="status" data-at={state.at}>{state.ok}</p>}
      {state?.link && <CopyLink url={state.link} label={state.linkLabel} />}
    </form>
  );
}

export function Submit({ children, className = "btn", name, value }: { children: React.ReactNode; className?: string; name?: string; value?: string }) {
  const pending = useContext(Pending);
  return (
    <button type="submit" className={className} disabled={pending} name={name} value={value}>
      {children}
    </button>
  );
}

/** A submit button that asks for a second click before it acts. */
export function ConfirmSubmit({ children, confirm = "Click again to confirm", className = "btn sm no", name, value }: {
  children: React.ReactNode; confirm?: string; className?: string; name?: string; value?: string;
}) {
  const [armed, setArmed] = useState(false);
  const pending = useContext(Pending);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 5000);
    return () => clearTimeout(t);
  }, [armed]);
  return (
    <button
      type="submit"
      className={className}
      disabled={pending}
      name={name}
      value={value}
      onClick={(e) => {
        if (!armed) {
          e.preventDefault();
          setArmed(true);
        }
      }}
    >
      {armed ? confirm : children}
    </button>
  );
}

export function CopyLink({ url, label = "Send this link to the person (WhatsApp or email). It works once." }: { url: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="stack" style={{ gap: 6 }}>
      <p className="note">{label}</p>
      <div className="copy">
        <input className="input" readOnly value={url} aria-label="Link" onFocus={(e) => e.currentTarget.select()} />
        <button
          type="button"
          className="btn sm navy"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(url);
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            } catch {
              /* the field stays selectable */
            }
          }}
        >
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
    </div>
  );
}

/** Japan time, ticking. */
export function TokyoClock() {
  const [now, setNow] = useState<string>("");
  useEffect(() => {
    const fmt = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Tokyo" });
    const tick = () => setNow(fmt.format(new Date()));
    tick();
    const t = setInterval(tick, 15_000);
    return () => clearInterval(t);
  }, []);
  return <span className="num">{now || "--:--"}</span>;
}

/** Top-bar links that mark the current page. */
export function NavLinks({ links }: { links: { href: string; label: string; count?: number }[] }) {
  const path = usePathname();
  return (
    <>
      {links.map((l) => {
        const here = path === l.href || (l.href !== "/" && path.startsWith(l.href + "/"));
        return (
          <Link key={l.href} href={l.href} aria-current={here ? "page" : undefined}>
            {l.label}
            {l.count ? <span className="count">{l.count}</span> : null}
          </Link>
        );
      })}
    </>
  );
}

/** Tabs under a page title (links with the current one marked). */
export function Tabs({ tabs }: { tabs: { href: string; label: string }[] }) {
  const path = usePathname();
  return (
    <nav className="tabs" aria-label="Sections">
      {tabs.map((t) => (
        <Link key={t.href} href={t.href} aria-current={path === t.href ? "page" : undefined}>
          {t.label}
        </Link>
      ))}
    </nav>
  );
}

/** A select that submits its (GET) form when changed, e.g. make → model list. */
export function AutoSelect(props: React.SelectHTMLAttributes<HTMLSelectElement> & { clear?: string[] }) {
  const { clear, ...rest } = props;
  return (
    <select
      {...rest}
      onChange={(e) => {
        const form = e.currentTarget.form;
        if (!form) return;
        for (const name of clear ?? []) {
          const el = form.elements.namedItem(name);
          if (el instanceof HTMLSelectElement || el instanceof HTMLInputElement) el.value = "";
        }
        form.requestSubmit();
      }}
    />
  );
}

/** Open on wide screens; folded into its summary button on phones. */
export function Foldable({ summary, children, below = 860 }: { summary: string; children: React.ReactNode; below?: number }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (ref.current && window.matchMedia(`(max-width: ${below}px)`).matches) ref.current.open = false;
  }, [below]);
  return (
    <details ref={ref} open className="foldable">
      <summary className="btn ghost block">{summary}</summary>
      {children}
    </details>
  );
}
