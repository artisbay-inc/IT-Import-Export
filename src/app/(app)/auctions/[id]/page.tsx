import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { recentResults } from "@/lib/lots";
import { usdRate } from "@/lib/settings";
import { dateTime, day, km, num, todayJapan, usd, yen } from "@/lib/format";
import { ActionForm, Submit } from "@/components/client";
import { BidStatusPill, CarDrawing, LotStatusPill, ScoreBadge } from "@/components/ui";
import { cancelBid, requestBid, toggleWatch } from "@/app/actions/member";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ p?: string }> };

async function getLot(raw: string) {
  const id = Number(raw);
  if (!Number.isInteger(id) || id < 1) return null;
  return prisma.lot.findUnique({ where: { id } });
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const lot = await getLot((await params).id);
  return { title: lot ? `${lot.make} ${lot.model}, lot ${lot.lotNo}` : "Lot" };
}

export default async function LotPage({ params, searchParams }: Props) {
  const me = await requireUser();
  const lot = await getLot((await params).id);
  if (!lot) notFound();
  const { p } = await searchParams;
  const photo = Math.min(Math.max(Number(p) || 0, 0), Math.max(lot.photos.length - 1, 0));
  const [rate, results, watch, myBids, companyBids] = await Promise.all([
    usdRate(),
    recentResults(lot),
    prisma.watch.findUnique({ where: { userId_lotId: { userId: me.id, lotId: lot.id } } }),
    me.role === "member" ? prisma.bidRequest.findMany({ where: { memberId: me.id, lotId: lot.id }, orderBy: { createdAt: "desc" } }) : Promise.resolve([]),
    me.role !== "member"
      ? prisma.bidRequest.findMany({
          where: { lotId: lot.id, ...(me.role === "dealer" ? { companyId: me.companyId! } : {}) },
          include: { member: true, company: true },
          orderBy: { maxBidJpy: "desc" },
        })
      : Promise.resolve([]),
  ]);
  const open = myBids.find((b) => b.status === "pending" || b.status === "placed");
  const biddable = lot.status === "upcoming" && lot.auctionDate.toISOString().slice(0, 10) >= todayJapan();
  const specs: [string, React.ReactNode][] = [
    ["Auction", `${lot.auctionHouse}, ${day(lot.auctionDate)}`],
    ["Lot number", <span key="n" className="mono">{lot.lotNo}</span>],
    ["Year", lot.year ?? "—"],
    ["Mileage", km(lot.mileageKm)],
    ["Grade", lot.grade || "—"],
    ["Chassis code", lot.chassisCode ? <span key="c" className="mono">{lot.chassisCode}</span> : "—"],
    ["Engine", lot.engineCc ? `${num(lot.engineCc)} cc` : "—"],
    ["Gearbox", lot.transmission || "—"],
    ["Fuel", lot.fuel || "—"],
    ["Colour", lot.color || "—"],
    ["Body", lot.bodyType || "—"],
    ["Steering", lot.steering || "—"],
    ["Score", <ScoreBadge key="s" score={lot.score} />],
    ["Interior", lot.interiorScore || "—"],
  ];

  return (
    <>
      <div className="crumbs">
        <Link href="/auctions">Auctions</Link> / Lot {lot.lotNo}
      </div>
      <div className="head">
        <div>
          <h1>{lot.make} {lot.model}</h1>
          <p>{[lot.year, lot.grade, lot.auctionHouse, `lot ${lot.lotNo}`].filter(Boolean).join(" · ")}</p>
        </div>
        <div className="actions">
          <LotStatusPill status={lot.status} />
          <form action={toggleWatch}>
            <input type="hidden" name="lotId" value={lot.id} />
            <button className="btn ghost sm" type="submit" aria-pressed={Boolean(watch)}>
              {watch ? "★ On your watchlist" : "☆ Add to watchlist"}
            </button>
          </form>
        </div>
      </div>

      <div className="grid2">
        <div className="stack-lg">
          <section className="gallery" aria-label="Photos">
            {lot.photos.length ? (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img className="photo" src={`/photo/${lot.id}/${photo}`} alt={`${lot.make} ${lot.model}, photo ${photo + 1}`} />
                {lot.photos.length > 1 && (
                  <div className="strip">
                    {lot.photos.map((_, i) => (
                      <Link key={i} href={`/auctions/${lot.id}?p=${i}`} aria-current={i === photo ? "true" : undefined} scroll={false} replace>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={`/photo/${lot.id}/${i}`} alt={`Photo ${i + 1}`} loading="lazy" />
                      </Link>
                    ))}
                  </div>
                )}
              </>
            ) : (
              <>
                <CarDrawing body={lot.bodyType} className="photo" label="Photos are not in yet" />
                <p className="note">Photos for this lot are not in yet.</p>
              </>
            )}
          </section>

          <section className="panel">
            <h2>Details</h2>
            <dl className="specs">
              {specs.map(([k, v]) => (
                <div key={k} style={{ display: "contents" }}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
            {lot.equipment && (
              <>
                <hr className="sep" />
                <h3 style={{ fontSize: 17, marginBottom: 4 }}>Equipment</h3>
                <p style={{ margin: 0 }}>{lot.equipment}</p>
              </>
            )}
            {lot.notes && (
              <>
                <hr className="sep" />
                <h3 style={{ fontSize: 17, marginBottom: 4 }}>Auction notes</h3>
                <p style={{ margin: 0, whiteSpace: "pre-line" }}>{lot.notes}</p>
              </>
            )}
            {lot.sheetUrl && (
              <>
                <hr className="sep" />
                <a className="btn ghost" href={`/photo/${lot.id}/sheet`} target="_blank" rel="noopener">Open the auction sheet</a>
              </>
            )}
          </section>
        </div>

        <div className="stack-lg">
          <section className="panel">
            <small className="muted small">{lot.status === "sold" ? "Sold for" : "Start price"}</small>
            <div className="price num">{yen(lot.status === "sold" && lot.soldPriceJpy ? lot.soldPriceJpy : lot.startPriceJpy)}</div>
            <div className="muted num">about {usd(lot.status === "sold" && lot.soldPriceJpy ? lot.soldPriceJpy : lot.startPriceJpy, rate)}</div>
            {lot.status === "sold" && lot.startPriceJpy != null && <p className="note">Start price was {yen(lot.startPriceJpy)}.</p>}

            {me.role === "member" && (
              <>
                <hr className="sep" />
                {open && (
                  <div className="stack" style={{ marginBottom: 12 }}>
                    <div className="actions">
                      <BidStatusPill status={open.status} />
                      <span>Your maximum: <b className="num">{yen(open.maxBidJpy)}</b></span>
                    </div>
                    {open.status === "placed" && <p className="note">Your dealer placed this bid at the auction.</p>}
                  </div>
                )}
                {biddable && open?.status !== "placed" ? (
                  <ActionForm action={requestBid} className="stack">
                    <h2 style={{ marginBottom: 0 }}>{open ? "Change your bid request" : "Ask your dealer to bid"}</h2>
                    <input type="hidden" name="lotId" value={lot.id} />
                    <label className="f">
                      Your maximum bid (¥)
                      <input name="maxBid" inputMode="numeric" required defaultValue={open?.maxBidJpy ?? ""} placeholder={lot.startPriceJpy ? String(lot.startPriceJpy + 50000) : "1000000"} maxLength={13} />
                      <span className="hint">The dealer bids for you up to this price{lot.startPriceJpy ? `; at least ${yen(lot.startPriceJpy)}` : ""}. Auction fees and shipping are extra.</span>
                    </label>
                    <label className="f">
                      Note for the dealer (optional)
                      <textarea name="note" maxLength={500} defaultValue={open?.memberNote ?? ""} placeholder="e.g. only if no rust on the sheet" />
                    </label>
                    <Submit>{open ? "Update request" : "Send bid request"}</Submit>
                  </ActionForm>
                ) : (
                  !biddable && <p className="note">This auction is over, so bid requests are closed.</p>
                )}
                {open?.status === "pending" && (
                  <form action={cancelBid} style={{ marginTop: 10 }}>
                    <input type="hidden" name="id" value={open.id} />
                    <button className="btn sm no" type="submit">Withdraw my request</button>
                  </form>
                )}
                {myBids.filter((b) => b !== open).length > 0 && (
                  <>
                    <hr className="sep" />
                    <h3 style={{ fontSize: 17 }}>Earlier requests on this lot</h3>
                    <ul className="small" style={{ paddingLeft: 18, margin: "6px 0 0" }}>
                      {myBids.filter((b) => b !== open).map((b) => (
                        <li key={b.id}>
                          {yen(b.maxBidJpy)} · <BidStatusPill status={b.status} />
                          {b.finalPriceJpy ? ` · bought for ${yen(b.finalPriceJpy)}` : ""} · {dateTime(b.createdAt)}
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </>
            )}
          </section>

          {me.role !== "member" && (
            <section className="panel">
              <h2>Bid requests on this lot</h2>
              {companyBids.length === 0 ? (
                <p className="note">No member has asked for this lot.</p>
              ) : (
                <table>
                  <tbody>
                    {companyBids.map((b) => (
                      <tr key={b.id}>
                        <td>
                          {b.member.name}
                          {me.role === "superadmin" && <div className="small muted">{b.company.name}</div>}
                        </td>
                        <td className="r num">{yen(b.maxBidJpy)}</td>
                        <td><BidStatusPill status={b.status} dealerView /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              <p className="note" style={{ marginTop: 8 }}>
                Decide on requests in <Link className="link" href={me.role === "dealer" ? "/dealer/bids" : "/admin/companies"}>{me.role === "dealer" ? "Bid requests" : "Companies"}</Link>.
              </p>
            </section>
          )}

          <section className="panel">
            <h2>Recent results, same model</h2>
            {results.length === 0 ? (
              <p className="note">No recent sales of this model yet.</p>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th scope="col">Date</th>
                    <th scope="col">Year</th>
                    <th scope="col" className="r">km</th>
                    <th scope="col">Score</th>
                    <th scope="col" className="r">Sold</th>
                  </tr>
                </thead>
                <tbody>
                  {results.map((r) => (
                    <tr key={r.id}>
                      <td className="nowrap"><Link className="link" href={`/auctions/${r.id}`}>{day(r.auctionDate)}</Link></td>
                      <td className="num">{r.year ?? "—"}</td>
                      <td className="r num">{num(r.mileageKm)}</td>
                      <td><ScoreBadge score={r.score} /></td>
                      <td className="r num nowrap">{yen(r.soldPriceJpy)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </div>
      </div>
    </>
  );
}
