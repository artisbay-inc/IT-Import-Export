// Downloads today's CSV from the supplier and imports it.
// Run it from cron inside the supplier's window, e.g. every 10 minutes from
// 02:50 to 04:00 Japan time; it stops after the first successful import of the day.
//   npx tsx scripts/feed-pull.ts
import "dotenv/config";
import { importCsv, pruneOldLots } from "@/lib/feed";
import { prisma } from "@/lib/prisma";
import { todayJapan } from "@/lib/format";

async function main() {
  const url = process.env.FEED_CSV_URL;
  if (!url) {
    console.log("FEED_CSV_URL is not set: nothing to download yet.");
    return;
  }
  const source = process.env.FEED_SOURCE || "supplier";
  const today = todayJapan();
  const doneToday = await prisma.feedRun.findFirst({
    where: { source, status: "done", fileName: { startsWith: `download ${today}` } },
  });
  if (doneToday) {
    console.log("Today's file is already imported.");
    return;
  }
  const headers: Record<string, string> = {};
  if (process.env.FEED_USER) {
    headers.Authorization = "Basic " + Buffer.from(`${process.env.FEED_USER}:${process.env.FEED_PASSWORD ?? ""}`).toString("base64");
  }
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(10 * 60_000) });
  if (!res.ok) throw new Error(`Supplier answered ${res.status} ${res.statusText}`);
  const text = await res.text();
  const run = await importCsv(text, { source, fileName: `download ${today}`, today });
  console.log(`Imported: ${run.rows} rows, ${run.created} new, ${run.updated} updated, ${run.skipped} skipped.`);
  const removed = await pruneOldLots(Number(process.env.FEED_KEEP_DAYS || 120));
  if (removed) console.log(`Removed ${removed} old lots.`);
}

main()
  .catch(async (e) => {
    console.error("Feed download failed:", e.message);
    await prisma.feedRun.create({
      data: { source: process.env.FEED_SOURCE || "supplier", fileName: `download ${todayJapan()}`, status: "failed", finishedAt: new Date(), message: String(e.message).slice(0, 1000) },
    });
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
