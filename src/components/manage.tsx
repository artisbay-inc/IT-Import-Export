// Bid requests and people of one company. Used by the dealer pages and by the
// super admin's company page.
import Link from "next/link";
import type { BidRequest, BidStatus, Company, Lot, User } from "@/generated/prisma/client";
import { ActionForm, ConfirmSubmit, Submit } from "@/components/client";
import { BidStatusPill } from "@/components/ui";
import { dateTime, day, isoDay, todayJapan, usd, yen } from "@/lib/format";
import {
  addPerson, decideBid, extendAccess, newSignInLink, removePerson, setPersonActive, updatePerson,
} from "@/app/actions/people";

type Bid = BidRequest & { lot: Lot; member: User; decidedBy: User | null; company?: Company };

export const BID_FILTERS: { key: string; label: string; statuses: BidStatus[] }[] = [
  { key: "open", label: "To do", statuses: ["pending", "placed"] },
  { key: "pending", label: "New", statuses: ["pending"] },
  { key: "placed", label: "Placed", statuses: ["placed"] },
  { key: "done", label: "Finished", statuses: ["won", "lost", "declined", "cancelled"] },
  { key: "all", label: "All", statuses: ["pending", "placed", "won", "lost", "declined", "cancelled"] },
];

export function bidFilter(key: string | undefined) {
  return BID_FILTERS.find((f) => f.key === key) ?? BID_FILTERS[0];
}

export function BidFilterLinks({ base, current, counts }: { base: string; current: string; counts: Partial<Record<BidStatus, number>> }) {
  return (
    <div className="actions" style={{ marginBottom: 10 }}>
      {BID_FILTERS.map((f) => {
        const n = f.statuses.reduce((s, st) => s + (counts[st] ?? 0), 0);
        const sep = base.includes("?") ? "&" : "?";
        return (
          <Link key={f.key} href={`${base}${sep}bids=${f.key}`} className={`btn sm ${f.key === current ? "navy" : "ghost"}`} aria-current={f.key === current ? "page" : undefined}>
            {f.label} <span className="num">({n})</span>
          </Link>
        );
      })}
    </div>
  );
}

export function BidsBoard({ bids, rate }: { bids: Bid[]; rate: number }) {
  const today = todayJapan();
  return (
    <div className="tablebox">
      <table className="wide">
        <thead>
          <tr>
            <th scope="col">Member</th>
            <th scope="col">Lot</th>
            <th scope="col" className="r">Max bid</th>
            <th scope="col">Status</th>
            <th scope="col" style={{ minWidth: 300 }}>Decision</th>
          </tr>
        </thead>
        <tbody>
          {bids.length === 0 && (
            <tr><td colSpan={5} className="empty">No bid requests here.</td></tr>
          )}
          {bids.map((b) => {
            const auctionDay = isoDay(b.lot.auctionDate);
            const late = (b.status === "pending" || b.status === "placed") && auctionDay < today;
            return (
              <tr key={b.id}>
                <td className="vtop">
                  <b>{b.member.name}</b>
                  <div className="small muted">{b.member.phone || b.member.email}</div>
                  <div className="small muted">Sent {dateTime(b.createdAt)}</div>
                </td>
                <td className="vtop veh">
                  <Link className="rowlink" href={`/auctions/${b.lot.id}`}><b>{b.lot.make} {b.lot.model}</b></Link>
                  <span>
                    <span className="mono">#{b.lot.lotNo}</span> · {b.lot.auctionHouse} · {day(b.lot.auctionDate)}
                    {auctionDay === today && <> · <b style={{ color: "var(--orange)" }}>today</b></>}
                  </span>
                  <span style={{ display: "block" }}>Start {yen(b.lot.startPriceJpy)} · {b.lot.year ?? ""} · score {b.lot.score || "—"}</span>
                  {b.lot.status === "sold" && <span style={{ display: "block" }}>Auction result: sold for {yen(b.lot.soldPriceJpy)}</span>}
                  {b.memberNote && <span style={{ display: "block" }}>Member: “{b.memberNote}”</span>}
                </td>
                <td className="vtop r num nowrap">
                  <b>{yen(b.maxBidJpy)}</b>
                  <div className="small muted">{usd(b.maxBidJpy, rate)}</div>
                  {b.finalPriceJpy != null && <div className="small">Bought {yen(b.finalPriceJpy)}</div>}
                </td>
                <td className="vtop">
                  <BidStatusPill status={b.status} dealerView />
                  {late && <div className="small" style={{ color: "var(--warn)", marginTop: 4 }}>Auction day passed</div>}
                  {b.decidedBy && b.decidedAt && <div className="small muted" style={{ marginTop: 4 }}>{b.decidedBy.name}, {dateTime(b.decidedAt)}</div>}
                </td>
                <td className="vtop">
                  <BidDecision bid={b} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function BidDecision({ bid }: { bid: Bid }) {
  if (bid.status === "cancelled") return <span className="small muted">The member withdrew this request.</span>;
  return (
    <ActionForm action={decideBid} className="stack">
      <input type="hidden" name="id" value={bid.id} />
      {bid.status === "pending" && (
        <>
          <input className="input" name="note" placeholder="Note for the member (optional)" maxLength={500} defaultValue={bid.dealerNote} aria-label="Note for the member" />
          <div className="actions">
            <Submit className="btn sm ok" name="to" value="placed">Bid placed</Submit>
            <Submit className="btn sm no" name="to" value="declined">Decline</Submit>
          </div>
        </>
      )}
      {bid.status === "placed" && (
        <>
          <div className="inline">
            <input className="input" name="finalPrice" inputMode="numeric" placeholder="Bought for (¥)" maxLength={13} aria-label="Price bought for, in yen" defaultValue={bid.lot.status === "sold" && bid.lot.soldPriceJpy ? bid.lot.soldPriceJpy : ""} />
            <Submit className="btn sm ok" name="to" value="won">Won</Submit>
          </div>
          <input className="input" name="note" placeholder="Note for the member (optional)" maxLength={500} defaultValue={bid.dealerNote} aria-label="Note for the member" />
          <div className="actions">
            <Submit className="btn sm ghost" name="to" value="lost">Not won</Submit>
            <Submit className="btn sm ghost" name="to" value="pending">Undo “placed”</Submit>
          </div>
        </>
      )}
      {(bid.status === "won" || bid.status === "lost" || bid.status === "declined") && (
        <>
          {bid.dealerNote && <span className="small">Note: {bid.dealerNote}</span>}
          <div className="actions">
            <Submit className="btn sm ghost" name="to" value={bid.status === "declined" ? "pending" : "placed"}>Undo</Submit>
          </div>
        </>
      )}
    </ActionForm>
  );
}

// ── People ─────────────────────────────────────────────────────────────────

export function AddPersonForm({ companyId, role, seatsLeft }: { companyId: number; role: "member" | "dealer"; seatsLeft?: number }) {
  const until = new Date(new Date(`${todayJapan()}T00:00:00Z`).getTime() + 30 * 86400_000);
  const full = role === "member" && seatsLeft !== undefined && seatsLeft <= 0;
  return (
    <ActionForm action={addPerson} className="stack" resetOnSuccess>
      <input type="hidden" name="companyId" value={companyId} />
      <input type="hidden" name="role" value={role} />
      <div className="row2">
        <label className="f">
          Name
          <input name="name" required maxLength={100} />
        </label>
        <label className="f">
          Email (they sign in with it)
          <input name="email" type="email" required maxLength={160} />
        </label>
      </div>
      <div className="row2">
        <label className="f">
          Phone / WhatsApp
          <input name="phone" maxLength={40} placeholder="+260 …" />
        </label>
        <label className="f">
          Country
          <input name="country" maxLength={60} />
        </label>
      </div>
      {role === "member" && (
        <label className="f">
          Access until (last day)
          <input name="accessUntil" type="date" defaultValue={isoDay(until)} required />
        </label>
      )}
      {full ? (
        <p className="msg info">All seats are in use. Pause a member or ask Artisbay for more seats.</p>
      ) : (
        <div><Submit>{role === "member" ? "Add member" : "Add dealer staff"}</Submit></div>
      )}
      <p className="note">You get a one-time link to send them. They open it and choose their own password.</p>
    </ActionForm>
  );
}

function accessState(u: User) {
  const today = todayJapan();
  if (!u.active) return <span className="pill neutral">Paused</span>;
  if (!u.passwordHash) return <span className="pill warn">Not activated</span>;
  if (u.role === "member" && u.accessUntil) {
    const until = isoDay(u.accessUntil);
    if (until < today) return <span className="pill bad">Ended {day(u.accessUntil)}</span>;
    const days = Math.round((Date.parse(until) - Date.parse(today)) / 86400_000);
    return <span className={`pill ${days <= 5 ? "warn" : "good"}`}>Until {day(u.accessUntil)}</span>;
  }
  return <span className="pill good">Active</span>;
}

export function PeopleTable({ people, selfId, counts }: { people: User[]; selfId: number; counts?: Map<number, number> }) {
  return (
    <div className="tablebox">
      <table className="wide">
        <thead>
          <tr>
            <th scope="col">Name</th>
            <th scope="col">Contact</th>
            <th scope="col">Access</th>
            <th scope="col">Last sign-in</th>
            {counts && <th scope="col" className="r">Bid requests</th>}
            <th scope="col"><span className="sr-only">Manage</span></th>
          </tr>
        </thead>
        <tbody>
          {people.length === 0 && (
            <tr><td colSpan={counts ? 6 : 5} className="empty">Nobody yet.</td></tr>
          )}
          {people.map((u) => (
            <tr key={u.id}>
              <td className="vtop">
                <b>{u.name}</b>
                <div className="small muted">{u.country}</div>
              </td>
              <td className="vtop small">
                {u.email}
                <div className="muted">{u.phone}</div>
              </td>
              <td className="vtop">{accessState(u)}</td>
              <td className="vtop small muted">{u.lastLoginAt ? dateTime(u.lastLoginAt) : "Never"}</td>
              {counts && <td className="vtop r num">{counts.get(u.id) ?? 0}</td>}
              <td className="vtop" style={{ minWidth: 120 }}>
                {u.id === selfId ? <span className="small muted">You</span> : <ManagePerson u={u} />}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ManagePerson({ u }: { u: User }) {
  return (
    <details className="more">
      <summary className="btn sm ghost">Manage</summary>
      <div className="stack" style={{ minWidth: 280, maxWidth: 380 }}>
        <ActionForm action={updatePerson} className="stack">
          <input type="hidden" name="id" value={u.id} />
          <label className="f">Name<input name="name" defaultValue={u.name} required maxLength={100} /></label>
          <label className="f">Email<input name="email" type="email" defaultValue={u.email} required maxLength={160} /></label>
          <div className="row2">
            <label className="f">Phone<input name="phone" defaultValue={u.phone} maxLength={40} /></label>
            <label className="f">Country<input name="country" defaultValue={u.country} maxLength={60} /></label>
          </div>
          {u.role === "member" && (
            <label className="f">Access until<input name="accessUntil" type="date" defaultValue={isoDay(u.accessUntil)} required /></label>
          )}
          <div><Submit className="btn sm">Save</Submit></div>
        </ActionForm>
        {u.role === "member" && (
          <ActionForm action={extendAccess} className="actions">
            <input type="hidden" name="id" value={u.id} />
            <Submit className="btn sm navy" name="days" value="30">+30 days</Submit>
            <Submit className="btn sm ghost" name="days" value="90">+90 days</Submit>
          </ActionForm>
        )}
        <ActionForm action={newSignInLink}>
          <input type="hidden" name="id" value={u.id} />
          <Submit className="btn sm ghost">{u.passwordHash ? "New password link" : "New setup link"}</Submit>
        </ActionForm>
        <ActionForm action={setPersonActive}>
          <input type="hidden" name="id" value={u.id} />
          <input type="hidden" name="active" value={u.active ? "0" : "1"} />
          <Submit className={`btn sm ${u.active ? "ghost" : "ok"}`}>{u.active ? "Pause access" : "Resume access"}</Submit>
        </ActionForm>
        <ActionForm action={removePerson}>
          <input type="hidden" name="id" value={u.id} />
          <ConfirmSubmit confirm={`Remove ${u.name} for good?`}>Remove</ConfirmSubmit>
        </ActionForm>
      </div>
    </details>
  );
}

export function SeatMeter({ used, seats }: { used: number; seats: number }) {
  const pct = seats ? Math.min(100, Math.round((used / seats) * 100)) : 100;
  return (
    <div className="tile">
      <small>Member seats</small>
      <strong className="num">{used} / {seats}</strong>
      <span>{Math.max(0, seats - used)} free</span>
      <div className="meter" aria-hidden="true"><i style={{ width: `${pct}%` }} /></div>
    </div>
  );
}
