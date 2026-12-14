import type { Metadata } from "next";
import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { dateTime, day, yen } from "@/lib/format";
import { BidStatusPill, LotThumb, PageHead } from "@/components/ui";
import { cancelBid } from "@/app/actions/member";

export const metadata: Metadata = { title: "My bid requests" };

export default async function MyBidsPage() {
  const me = await requireUser(["member"]);
  const bids = await prisma.bidRequest.findMany({
    where: { memberId: me.id },
    include: { lot: true },
    orderBy: { createdAt: "desc" },
    take: 300,
  });
  return (
    <>
      <PageHead
        title="My bid requests"
        text={<>Your maximum bids, sent to {me.company?.isHouse ? "Artisbay" : me.company?.name}. They place the bid at the auction and tell you the result here.</>}
      />
      <div className="tablebox">
        <table className="wide">
          <thead>
            <tr>
              <th scope="col"><span className="sr-only">Photo</span></th>
              <th scope="col">Lot</th>
              <th scope="col">Vehicle</th>
              <th scope="col" className="r">Your max</th>
              <th scope="col">Status</th>
              <th scope="col">Dealer&apos;s note</th>
              <th scope="col"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {bids.length === 0 && (
              <tr>
                <td colSpan={7} className="empty">
                  No bid requests yet. Open a lot in <Link className="link" href="/auctions">Auctions</Link> and send a maximum bid.
                </td>
              </tr>
            )}
            {bids.map((b) => (
              <tr key={b.id}>
                <td><Link href={`/auctions/${b.lot.id}`} tabIndex={-1} aria-hidden="true"><LotThumb lot={b.lot} /></Link></td>
                <td className="nowrap">
                  <span className="mono">#{b.lot.lotNo}</span>
                  <div className="small muted">{b.lot.auctionHouse} · {day(b.lot.auctionDate)}</div>
                </td>
                <td className="veh">
                  <Link className="rowlink" href={`/auctions/${b.lot.id}`}><b>{b.lot.make} {b.lot.model}</b></Link>
                  <span>Sent {dateTime(b.createdAt)}</span>
                </td>
                <td className="r num nowrap">
                  {yen(b.maxBidJpy)}
                  {b.finalPriceJpy != null && <div className="small">Bought for <b>{yen(b.finalPriceJpy)}</b></div>}
                </td>
                <td><BidStatusPill status={b.status} /></td>
                <td className="small" style={{ maxWidth: 260 }}>{b.dealerNote || <span className="muted">—</span>}</td>
                <td>
                  {b.status === "pending" && (
                    <form action={cancelBid}>
                      <input type="hidden" name="id" value={b.id} />
                      <button className="btn sm no" type="submit">Withdraw</button>
                    </form>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
