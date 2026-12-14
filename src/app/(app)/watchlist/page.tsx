import type { Metadata } from "next";
import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { usdRate } from "@/lib/settings";
import { day, km, usd, yen } from "@/lib/format";
import { LotStatusPill, LotThumb, PageHead, ScoreBadge } from "@/components/ui";
import { toggleWatch } from "@/app/actions/member";

export const metadata: Metadata = { title: "Watchlist" };

export default async function WatchlistPage() {
  const me = await requireUser();
  const [watches, rate] = await Promise.all([
    prisma.watch.findMany({ where: { userId: me.id }, include: { lot: true }, orderBy: { lot: { auctionDate: "asc" } } }),
    usdRate(),
  ]);
  return (
    <>
      <PageHead title="Watchlist" text="Lots you starred. Results appear here after the auction." />
      <div className="tablebox">
        <table className="wide lots">
          <thead>
            <tr>
              <th scope="col"><span className="sr-only">Photo</span></th>
              <th scope="col">Lot</th>
              <th scope="col">Vehicle</th>
              <th scope="col" className="r">Mileage</th>
              <th scope="col">Score</th>
              <th scope="col" className="r">Price</th>
              <th scope="col">Status</th>
              <th scope="col"><span className="sr-only">Remove</span></th>
            </tr>
          </thead>
          <tbody>
            {watches.length === 0 && (
              <tr>
                <td colSpan={8} className="empty">
                  Nothing here yet. Star lots in <Link className="link" href="/auctions">Auctions</Link> to follow them.
                </td>
              </tr>
            )}
            {watches.map(({ lot: l }) => (
              <tr key={l.id} className="hover">
                <td className="c-photo"><Link href={`/auctions/${l.id}`} tabIndex={-1} aria-hidden="true"><LotThumb lot={l} /></Link></td>
                <td className="c-lot nowrap">
                  <span className="mono">#{l.lotNo}</span>
                  <div className="small muted">{l.auctionHouse} · {day(l.auctionDate)}</div>
                </td>
                <td className="c-veh veh">
                  <Link className="rowlink" href={`/auctions/${l.id}`}><b>{l.make} {l.model}</b></Link>
                  <span>{[l.year, l.grade].filter(Boolean).join(" · ")}</span>
                </td>
                <td className="c-km r num nowrap">{km(l.mileageKm)}</td>
                <td className="c-score"><ScoreBadge score={l.score} /></td>
                <td className="c-price r num nowrap">
                  {yen(l.status === "sold" && l.soldPriceJpy ? l.soldPriceJpy : l.startPriceJpy)}
                  <div className="small muted">{usd(l.status === "sold" && l.soldPriceJpy ? l.soldPriceJpy : l.startPriceJpy, rate)}</div>
                </td>
                <td className="c-status"><LotStatusPill status={l.status} /></td>
                <td className="c-star">
                  <form action={toggleWatch}>
                    <input type="hidden" name="lotId" value={l.id} />
                    <button className="star" type="submit" aria-pressed="true" aria-label={`Remove lot ${l.lotNo} from watchlist`}>★</button>
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
