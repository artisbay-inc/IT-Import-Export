import type { Metadata } from "next";
import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { SORTS, filterOptions, parseFilters, searchHref, searchLots, type LotFilters } from "@/lib/lots";
import { usdRate } from "@/lib/settings";
import { day, km, num, plural, usd, yen } from "@/lib/format";
import { AutoSelect, Foldable } from "@/components/client";
import { LotStatusPill, LotThumb, PageHead, Pager, ScoreBadge } from "@/components/ui";
import { toggleWatch } from "@/app/actions/member";

export const metadata: Metadata = { title: "Auctions" };

const SCORES = ["3", "3.5", "4", "4.5", "5", "6"];
const STATUSES = [
  ["upcoming", "Upcoming (today and later)"],
  ["sold", "Results: sold"],
  ["unsold", "Results: not sold"],
  ["any", "All lots"],
] as const;

export default async function AuctionsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const me = await requireUser();
  const f = parseFilters(await searchParams);
  const [{ total, lots, pages }, opts, rate, lastRun] = await Promise.all([
    searchLots(f),
    filterOptions(f.make),
    usdRate(),
    prisma.feedRun.findFirst({ where: { status: "done" }, orderBy: { finishedAt: "desc" } }),
  ]);
  const watched = new Set(
    (await prisma.watch.findMany({ where: { userId: me.id, lotId: { in: lots.map((l) => l.id) } }, select: { lotId: true } })).map((w) => w.lotId),
  );
  const page = Math.min(f.page, pages);
  const isResults = f.status === "sold" || f.status === "unsold";
  const active = [f.q, f.make, f.model, f.yearFrom, f.yearTo, f.kmMax, f.scoreMin, f.priceMax, f.house, f.body, f.trans, f.dateFrom, f.dateTo, f.status !== "upcoming" ? 1 : null]
    .filter((v) => v !== null && v !== "").length;

  return (
    <>
      <PageHead
        title="Japanese auctions"
        text={<>Search lots across the Japanese auction houses.{me.role === "member" && " Open a lot to send your dealer a maximum bid."}</>}
      >
        {lastRun?.finishedAt && <span className="pill neutral">Data updated {day(lastRun.finishedAt)}</span>}
      </PageHead>

      <div className="layout-side">
        <Foldable summary={active ? `Filters (${active} on)` : "Search and filters"}>
        <form className="panel stack" method="get" action="/auctions" aria-label="Search filters">
          <label className="f">
            Lot no., chassis or model
            <input name="q" defaultValue={f.q} placeholder="e.g. 41234 or GDH201" maxLength={80} />
          </label>
          <label className="f">
            Show
            <select name="status" defaultValue={f.status}>
              {STATUSES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </label>
          <label className="f">
            Make
            <AutoSelect name="make" defaultValue={f.make} clear={["model"]}>
              <option value="">Any make</option>
              {opts.makes.map((m) => <option key={m} value={m}>{m}</option>)}
            </AutoSelect>
          </label>
          <label className="f">
            Model
            <select name="model" defaultValue={f.model} disabled={!f.make}>
              <option value="">{f.make ? "Any model" : "Choose a make first"}</option>
              {opts.models.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </label>
          <div className="row2">
            <label className="f">
              Year from
              <input name="yearFrom" inputMode="numeric" defaultValue={f.yearFrom ?? ""} placeholder="2015" maxLength={4} />
            </label>
            <label className="f">
              Year to
              <input name="yearTo" inputMode="numeric" defaultValue={f.yearTo ?? ""} placeholder="2024" maxLength={4} />
            </label>
          </div>
          <div className="row2">
            <label className="f">
              Max km
              <input name="kmMax" inputMode="numeric" defaultValue={f.kmMax ?? ""} placeholder="100000" maxLength={9} />
            </label>
            <label className="f">
              Min score
              <select name="score" defaultValue={f.scoreMin ?? ""}>
                <option value="">Any</option>
                {SCORES.map((s) => <option key={s} value={s}>{s === "6" ? "S / 6" : `${s}+`}</option>)}
              </select>
            </label>
          </div>
          <label className="f">
            Max start price (¥)
            <input name="priceMax" inputMode="numeric" defaultValue={f.priceMax ?? ""} placeholder="1500000" maxLength={12} />
          </label>
          <label className="f">
            Auction house
            <select name="house" defaultValue={f.house}>
              <option value="">Any auction</option>
              {opts.houses.map((h) => <option key={h} value={h}>{h}</option>)}
            </select>
          </label>
          <div className="row2">
            <label className="f">
              Body
              <select name="body" defaultValue={f.body}>
                <option value="">Any</option>
                {opts.bodies.map((b) => <option key={b} value={b}>{b}</option>)}
              </select>
            </label>
            <label className="f">
              Gearbox
              <select name="trans" defaultValue={f.trans}>
                <option value="">Any</option>
                {opts.transmissions.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </label>
          </div>
          <div className="row2">
            <label className="f">
              Date from
              <input type="date" name="dateFrom" defaultValue={f.dateFrom} />
            </label>
            <label className="f">
              Date to
              <input type="date" name="dateTo" defaultValue={f.dateTo} />
            </label>
          </div>
          <input type="hidden" name="sort" value={f.sort} />
          <button className="btn block" type="submit">Search</button>
          <Link className="btn ghost block" href="/auctions">Clear filters</Link>
        </form>
        </Foldable>

        <section aria-label="Lots">
          <div className="summary">
            <span>
              <strong className="num">{num(total)}</strong> {total === 1 ? "lot" : "lots"}
            </span>
            <form method="get" action="/auctions" className="actions">
              {hidden(f)}
              <label className="small" htmlFor="sort">Sort</label>
              <AutoSelect id="sort" name="sort" defaultValue={f.sort} className="input" style={{ width: "auto", minHeight: 32, padding: "4px 8px" }}>
                {Object.entries(SORTS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
              </AutoSelect>
              <noscript><button className="btn sm ghost" type="submit">Sort</button></noscript>
            </form>
          </div>
          <div className="tablebox">
            <table className="wide lots">
              <thead>
                <tr>
                  <th scope="col"><span className="sr-only">Photo</span></th>
                  <th scope="col">Lot</th>
                  <th scope="col">Vehicle</th>
                  <th scope="col" className="r">Year</th>
                  <th scope="col" className="r">Mileage</th>
                  <th scope="col">Score</th>
                  <th scope="col" className="r">{isResults ? "Start / result" : "Start price"}</th>
                  <th scope="col">Status</th>
                  <th scope="col"><span className="sr-only">Watch</span></th>
                </tr>
              </thead>
              <tbody>
                {lots.length === 0 && (
                  <tr>
                    <td colSpan={9} className="empty">
                      No lots match these filters. <Link className="link" href="/auctions">Clear filters</Link>
                    </td>
                  </tr>
                )}
                {lots.map((l) => (
                  <tr key={l.id} className="hover">
                    <td className="c-photo"><Link href={`/auctions/${l.id}`} tabIndex={-1} aria-hidden="true"><LotThumb lot={l} /></Link></td>
                    <td className="c-lot nowrap">
                      <span className="mono">#{l.lotNo}</span>
                      <div className="small muted">{l.auctionHouse}</div>
                      <div className="small muted">{day(l.auctionDate)}</div>
                    </td>
                    <td className="c-veh veh">
                      <Link className="rowlink" href={`/auctions/${l.id}`}>
                        <b>{l.make} {l.model}</b>
                      </Link>
                      <span>{[l.grade, l.chassisCode.split("-")[0], l.engineCc ? `${num(l.engineCc)} cc` : "", l.transmission, l.color].filter(Boolean).join(" · ")}</span>
                    </td>
                    <td className="c-year r num">{l.year ?? "—"}</td>
                    <td className="c-km r num nowrap">{km(l.mileageKm)}</td>
                    <td className="c-score"><ScoreBadge score={l.score} /></td>
                    <td className="c-price r num nowrap">
                      {yen(l.startPriceJpy)}
                      <div className="small muted">{usd(l.startPriceJpy, rate)}</div>
                      {l.soldPriceJpy != null && <div className="small"><b>{yen(l.soldPriceJpy)}</b></div>}
                    </td>
                    <td className="c-status"><LotStatusPill status={l.status} /></td>
                    <td className="c-star">
                      <form action={toggleWatch}>
                        <input type="hidden" name="lotId" value={l.id} />
                        <button className="star" type="submit" aria-pressed={watched.has(l.id)} aria-label={watched.has(l.id) ? `Remove lot ${l.lotNo} from watchlist` : `Add lot ${l.lotNo} to watchlist`}>
                          {watched.has(l.id) ? "★" : "☆"}
                        </button>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <Pager page={page} pages={pages} href={(p) => searchHref(f, { page: p })} />
          </div>
          <p className="note" style={{ marginTop: 8 }}>
            {plural(total, "lot")} · Prices in yen; dollars at the rate shown at the top. Auction days are Japan time.
          </p>
        </section>
      </div>
    </>
  );
}

/** The current filters as hidden fields (for the sort form). */
function hidden(f: LotFilters) {
  const out: React.ReactNode[] = [];
  const map: Record<string, unknown> = { ...f, score: f.scoreMin, sort: undefined, page: undefined, scoreMin: undefined };
  for (const [k, v] of Object.entries(map)) {
    if (v === null || v === undefined || v === "") continue;
    out.push(<input key={k} type="hidden" name={k} value={String(v)} />);
  }
  return out;
}
