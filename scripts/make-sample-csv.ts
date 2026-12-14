// Writes the sample auction CSV to a file.
//   npx tsx scripts/make-sample-csv.ts [out.csv] [count]
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { sampleCsv } from "./sample-data";

const out = process.argv[2] || "feed-data/sample.csv";
const count = Number(process.argv[3] || 2400);
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, sampleCsv(count));
console.log(`Wrote ${count} sample lots to ${out}`);
