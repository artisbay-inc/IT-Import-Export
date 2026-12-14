"use server";
import { refresh } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { todayJapan, yen } from "@/lib/format";
import { done, fail, id, int, longText, type FormState } from "@/lib/validate";

export async function toggleWatch(fd: FormData) {
  const me = await requireUser();
  const lotId = id(fd, "lotId");
  if (!lotId) return;
  const key = { userId_lotId: { userId: me.id, lotId } };
  const existing = await prisma.watch.findUnique({ where: key });
  if (existing) await prisma.watch.delete({ where: key });
  else if (await prisma.lot.findUnique({ where: { id: lotId }, select: { id: true } })) {
    await prisma.watch.create({ data: { userId: me.id, lotId } });
  }
  refresh();
}

/** A member asks their dealer to bid on a lot, up to a maximum price. */
export async function requestBid(_: FormState, fd: FormData): Promise<FormState> {
  const me = await requireUser(["member"]);
  const lot = await prisma.lot.findUnique({ where: { id: id(fd, "lotId") } });
  if (!lot) return fail("This lot is no longer in the list.");
  if (lot.status !== "upcoming" || lot.auctionDate.toISOString().slice(0, 10) < todayJapan()) {
    return fail("This auction is over, so it can't take bid requests.");
  }
  const max = int(fd, "maxBid", 1, 1_000_000_000);
  if (!max) return fail("Enter your maximum bid in yen, numbers only.");
  if (lot.startPriceJpy && max < lot.startPriceJpy) return fail(`The maximum bid must be at least the start price (${yen(lot.startPriceJpy)}).`);
  const note = longText(fd, "note", 500);
  const open = await prisma.bidRequest.findFirst({ where: { memberId: me.id, lotId: lot.id, status: { in: ["pending", "placed"] } } });
  if (open?.status === "placed") return fail("Your dealer already placed this bid. Contact them to change it.");
  if (open) {
    await prisma.bidRequest.update({ where: { id: open.id }, data: { maxBidJpy: max, memberNote: note } });
    await audit(me.id, me.companyId, "bid.update", `Lot ${lot.lotNo} (${lot.auctionHouse}): max ${yen(max)}`);
    refresh();
    return done(`Updated: your dealer will bid up to ${yen(max)}.`);
  }
  await prisma.bidRequest.create({ data: { memberId: me.id, companyId: me.companyId!, lotId: lot.id, maxBidJpy: max, memberNote: note } });
  await prisma.watch.upsert({
    where: { userId_lotId: { userId: me.id, lotId: lot.id } }, create: { userId: me.id, lotId: lot.id }, update: {},
  });
  await audit(me.id, me.companyId, "bid.request", `Lot ${lot.lotNo} (${lot.auctionHouse}): max ${yen(max)}`);
  refresh();
  return done(`Sent. Your dealer will see your request for up to ${yen(max)}.`);
}

export async function cancelBid(fd: FormData) {
  const me = await requireUser(["member"]);
  const bid = await prisma.bidRequest.findFirst({ where: { id: id(fd), memberId: me.id, status: "pending" }, include: { lot: true } });
  if (!bid) return;
  await prisma.bidRequest.update({ where: { id: bid.id }, data: { status: "cancelled", decidedAt: new Date() } });
  await audit(me.id, me.companyId, "bid.cancel", `Lot ${bid.lot.lotNo} (${bid.lot.auctionHouse})`);
  refresh();
}
