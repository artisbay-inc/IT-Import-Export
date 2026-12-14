// Server-rendered building blocks shared by the pages.
import Link from "next/link";
import type { BidStatus, LotStatus } from "@/generated/prisma/client";

export function ScoreBadge({ score }: { score: string }) {
  if (!score) return <span className="muted">—</span>;
  const v = score.toUpperCase();
  const n = Number(v);
  const cls = v.startsWith("R") || v === "***" ? "r" : v === "S" || n >= 5 ? "hi" : n >= 4 ? "mid" : "lo";
  return <span className={`score ${cls}`} title={`Auction score ${score}`}>{score}</span>;
}

const LOT_PILL: Record<LotStatus, [string, string]> = {
  upcoming: ["navy", "Upcoming"],
  sold: ["good", "Sold"],
  unsold: ["neutral", "Not sold"],
  cancelled: ["bad", "Cancelled"],
};
export function LotStatusPill({ status }: { status: LotStatus }) {
  const [cls, label] = LOT_PILL[status];
  return <span className={`pill ${cls}`}>{label}</span>;
}

export const BID_LABEL: Record<BidStatus, string> = {
  pending: "Waiting for dealer",
  placed: "Bid placed",
  declined: "Declined",
  won: "Won",
  lost: "Not won",
  cancelled: "Withdrawn",
};
const BID_CLS: Record<BidStatus, string> = {
  pending: "warn", placed: "navy", declined: "bad", won: "good", lost: "neutral", cancelled: "neutral",
};
export function BidStatusPill({ status, dealerView = false }: { status: BidStatus; dealerView?: boolean }) {
  const label = dealerView && status === "pending" ? "New" : BID_LABEL[status];
  return <span className={`pill ${BID_CLS[status]}`}>{label}</span>;
}

/** Simple drawing of a vehicle, used when the lot has no photo. */
export function CarDrawing({ body, className = "thumb", label }: { body: string; className?: string; label?: string }) {
  const b = body.toLowerCase();
  const shape =
    b === "truck" ? "M8 40h10V20h26v20h44V30H62V16H44v4" :
    b === "van" ? "M8 40V18c0-3 2-5 5-5h52c6 0 10 6 15 12l4 5v10" :
    b === "pickup" ? "M8 40V30l8-1 10-11h22l6 11h30v11" :
    b === "suv" ? "M8 40V27l10-2 9-10h32l11 10h10l4 5v10" :
    b === "kei" ? "M14 40V18c0-2 2-4 4-4h30c6 0 12 10 16 16h8v10" :
    b === "hatchback" ? "M8 40V29l12-3 10-10h26l12 12h10l6 3v9" :
    "M6 40v-9l14-4 12-10h26l14 10h12l6 4v9";
  return (
    <svg className={className} viewBox="0 0 100 56" role="img" aria-label={label ?? "No photo yet"}>
      <rect width="100" height="56" fill="var(--paper)" />
      <path d={shape} fill="none" stroke="var(--muted)" strokeWidth="2.2" strokeLinejoin="round" opacity=".7" />
      <path d="M6 40h88" stroke="var(--muted)" strokeWidth="2.2" opacity=".7" />
      <circle cx="26" cy="41" r="6" fill="var(--card)" stroke="var(--muted)" strokeWidth="2.2" opacity=".8" />
      <circle cx="74" cy="41" r="6" fill="var(--card)" stroke="var(--muted)" strokeWidth="2.2" opacity=".8" />
    </svg>
  );
}

/** First photo of a lot (through our own server), or a drawing. */
export function LotThumb({ lot }: { lot: { id: number; photos: string[]; bodyType: string; make: string; model: string } }) {
  if (!lot.photos.length) return <CarDrawing body={lot.bodyType} />;
  // eslint-disable-next-line @next/next/no-img-element
  return <img className="thumb" src={`/photo/${lot.id}/0`} alt={`${lot.make} ${lot.model}`} loading="lazy" decoding="async" />;
}

export function PageHead({ title, text, children, crumbs }: {
  title: string; text?: React.ReactNode; children?: React.ReactNode; crumbs?: { href: string; label: string }[];
}) {
  return (
    <>
      {crumbs && (
        <div className="crumbs">
          {crumbs.map((c, i) => (
            <span key={c.href}>
              {i > 0 && " / "}
              <Link href={c.href}>{c.label}</Link>
            </span>
          ))}
        </div>
      )}
      <div className="head">
        <div>
          <h1>{title}</h1>
          {text && <p>{text}</p>}
        </div>
        {children}
      </div>
    </>
  );
}

export function Pager({ page, pages, href }: { page: number; pages: number; href: (p: number) => string }) {
  if (pages <= 1) return null;
  return (
    <div className="pager">
      <span>
        Page {page.toLocaleString("en-US")} of {pages.toLocaleString("en-US")}
      </span>
      <span className="actions">
        {page > 1 && <Link className="btn ghost sm" href={href(1)}>First</Link>}
        {page > 1 && <Link className="btn ghost sm" href={href(page - 1)} rel="prev">Previous</Link>}
        {page < pages && <Link className="btn ghost sm" href={href(page + 1)} rel="next">Next</Link>}
      </span>
    </div>
  );
}
