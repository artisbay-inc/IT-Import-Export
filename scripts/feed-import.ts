// Imports an auction CSV file into the database.
//   npx tsx scripts/feed-import.ts <file.csv> [source]
import "dotenv/config";
import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { importCsv } from "@/lib/feed";
import { prisma } from "@/lib/prisma";
import { todayJapan } from "@/lib/format";

const file = process.argv[2];
if (!file) {
  console.error("Usage: tsx scripts/feed-import.ts <file.csv> [source]");
  process.exit(1);
}
const source = process.argv[3] || process.env.FEED_SOURCE || "supplier";
importCsv(readFileSync(file, "utf8"), { source, fileName: basename(file), today: todayJapan() })
  .then((r) => console.log(`Done: ${r.rows} rows, ${r.created} new, ${r.updated} updated, ${r.skipped} skipped. ${r.message}`))
  .catch((e) => { console.error("Import failed:", e.message); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
