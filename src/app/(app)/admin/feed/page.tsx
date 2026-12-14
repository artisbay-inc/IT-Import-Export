import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { dateTime, num, todayJapan } from "@/lib/format";
import { ActionForm, Submit } from "@/components/client";
import { PageHead } from "@/components/ui";
import { pruneLots, removeSampleLots, uploadFeed } from "@/app/actions/admin";

export const metadata: Metadata = { title: "Auction data" };

export default async function FeedPage() {
  await requireUser(["superadmin"]);
  const today = new Date(`${todayJapan()}T00:00:00Z`);
  const [runs, bySource, upcoming, total, houses] = await Promise.all([
    prisma.feedRun.findMany({ orderBy: { startedAt: "desc" }, take: 25 }),
    prisma.lot.groupBy({ by: ["source"], _count: true }),
    prisma.lot.count({ where: { status: "upcoming", auctionDate: { gte: today } } }),
    prisma.lot.count(),
    prisma.lot.groupBy({ by: ["auctionHouse"], where: { auctionDate: { gte: today } }, _count: true, orderBy: { auctionHouse: "asc" } }),
  ]);
  const sample = bySource.find((s) => s.source === "sample")?._count ?? 0;
  const feedReady = Boolean(process.env.FEED_CSV_URL);
  return (
    <>
      <PageHead title="Auction data" text="Lots come from the supplier's daily CSV file. Photos are fetched from the supplier through this server." />
      <div className="tiles">
        <div className="tile"><small>Upcoming lots</small><strong className="num">{num(upcoming)}</strong><span>today and later</span></div>
        <div className="tile"><small>All lots stored</small><strong className="num">{num(total)}</strong><span>with past results</span></div>
        <div className="tile"><small>Auction houses</small><strong className="num">{houses.length}</strong><span>with upcoming lots</span></div>
        <div className="tile">
          <small>Daily download</small>
          <strong style={{ fontSize: 22 }}>{feedReady ? "Set up" : "Not set up yet"}</strong>
          <span>{feedReady ? "runs at night, Japan time" : "waiting for the supplier's access"}</span>
        </div>
      </div>

      {sample > 0 && (
        <p className="msg info" style={{ marginBottom: 16 }}>
          {num(sample)} of the lots are <b>sample data</b> for the demo. Remove them before the platform goes live.
        </p>
      )}

      <div className="grid2">
        <div className="stack-lg">
          <section className="tablebox" aria-label="Import history">
            <table>
              <thead>
                <tr>
                  <th scope="col">Started</th>
                  <th scope="col">File</th>
                  <th scope="col" className="r">Lines</th>
                  <th scope="col" className="r">New</th>
                  <th scope="col" className="r">Updated</th>
                  <th scope="col" className="r">Skipped</th>
                  <th scope="col">Result</th>
                </tr>
              </thead>
              <tbody>
                {runs.length === 0 && <tr><td colSpan={7} className="empty">No imports yet.</td></tr>}
                {runs.map((r) => (
                  <tr key={r.id}>
                    <td className="small nowrap">{dateTime(r.startedAt)}</td>
                    <td className="small">{r.fileName}<div className="muted">{r.source}</div></td>
                    <td className="r num">{num(r.rows)}</td>
                    <td className="r num">{num(r.created)}</td>
                    <td className="r num">{num(r.updated)}</td>
                    <td className="r num">{num(r.skipped)}</td>
                    <td className="small" style={{ maxWidth: 260 }}>
                      {r.status === "done" ? <span className="pill good">Done</span> : r.status === "failed" ? <span className="pill bad">Failed</span> : <span className="pill warn">Running</span>}
                      {r.message && <div className="muted" style={{ marginTop: 4 }}>{r.message}</div>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section className="panel">
            <h2>How the data arrives</h2>
            <ol style={{ margin: 0, paddingLeft: 18, display: "grid", gap: 6 }}>
              <li>The supplier lets this server&apos;s IP address in for about an hour each night (around 3 am Japan time).</li>
              <li>The server downloads that day&apos;s CSV file and imports it: new lots are added, known lots are updated with results.</li>
              <li>Photos and auction sheets are fetched from the supplier only when a member opens them, so members never see the supplier.</li>
              <li>Old results are removed after {process.env.FEED_KEEP_DAYS || 120} days, except lots with bid requests or on a watchlist.</li>
            </ol>
            <p className="note" style={{ marginTop: 10 }}>
              The importer understands the supplier&apos;s column names (LOT, AUCTION, AUCTION_DATE, MARKA_NAME, MODEL_NAME, KUZOV, GRADE, YEAR,
              MILEAGE, ENG_V, KPP, COLOR, RATE, START, FINISH, STATUS, IMAGES…) and plain English ones (lot_no, auction_house, make, model, chassis…).
              Lot number, auction date, make and model are required.
            </p>
          </section>
        </div>

        <div className="stack-lg">
          <section className="panel">
            <h2>Upload a CSV file</h2>
            <ActionForm action={uploadFeed} className="stack" resetOnSuccess>
              <label className="f">
                File (.csv, up to 40 MB)
                <input type="file" name="file" accept=".csv,text/csv,text/plain" required />
              </label>
              <label className="f">
                Source name
                <input name="source" defaultValue={process.env.FEED_SOURCE || "supplier"} maxLength={40} />
                <span className="hint">Lots from the same source with the same supplier id are updated, not added twice.</span>
              </label>
              <div><Submit>Import</Submit></div>
            </ActionForm>
          </section>

          {sample > 0 && (
            <section className="panel">
              <h2>Remove sample lots</h2>
              <ActionForm action={removeSampleLots} className="stack">
                <label className="check"><input type="checkbox" name="confirm" value="yes" /> Yes, delete the {num(sample)} sample lots</label>
                <p className="note">Bid requests and watchlist entries on sample lots are deleted with them.</p>
                <div><Submit className="btn no">Remove sample lots</Submit></div>
              </ActionForm>
            </section>
          )}

          <section className="panel">
            <h2>Clean up old lots</h2>
            <ActionForm action={pruneLots} className="inline">
              <label className="f">
                Older than (days)
                <input name="days" inputMode="numeric" defaultValue={process.env.FEED_KEEP_DAYS || "120"} maxLength={4} />
              </label>
              <Submit className="btn ghost">Remove</Submit>
            </ActionForm>
          </section>

          <section className="panel">
            <h2>Auction houses this week</h2>
            {houses.length === 0 ? (
              <p className="note">No upcoming lots.</p>
            ) : (
              <ul className="small" style={{ margin: 0, paddingLeft: 18, columns: 2 }}>
                {houses.map((h) => <li key={h.auctionHouse}>{h.auctionHouse} <span className="muted num">({num(h._count)})</span></li>)}
              </ul>
            )}
          </section>
        </div>
      </div>
    </>
  );
}
