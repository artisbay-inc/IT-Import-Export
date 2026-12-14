// Auction data feed: reads the supplier's CSV file and saves the lots.
//
// The supplier sends one CSV a day (their server lets our server's IP in for
// about an hour, around 3 am Japan time) and serves the photos separately.
// Column names are matched loosely, so both the AJES / avto.jp names
// (LOT, AUCTION, MARKA_NAME, MODEL_NAME, KUZOV, RATE, START, FINISH, IMAGES…)
// and plain English ones (lot_no, auction_house, make, model, chassis…) work.
// Used by scripts/feed-import.ts, scripts/feed-pull.ts and the admin upload page.
import { prisma } from "@/lib/prisma";

// ── CSV parsing ────────────────────────────────────────────────────────────

/** Parses CSV text (quotes, "" escapes, CRLF, BOM). The delimiter is detected from the first line. */
export function parseCsv(text: string): string[][] {
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const firstLine = text.slice(0, text.search(/\r?\n|$/));
  const delim = [",", ";", "\t", "|"]
    .map((d) => [d, firstLine.split(d).length] as const)
    .sort((a, b) => b[1] - a[1])[0][0];
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else quoted = false;
      } else field += c;
    } else if (c === '"' && field === "") quoted = true;
    else if (c === delim) { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field); field = "";
      if (row.length > 1 || row[0] !== "") rows.push(row);
      row = [];
    } else field += c;
  }
  if (field !== "" || row.length) { row.push(field); if (row.length > 1 || row[0] !== "") rows.push(row); }
  return rows;
}

// ── Column matching ────────────────────────────────────────────────────────

const COLUMNS = {
  externalId: ["id", "lot_id", "lotid", "external_id", "serial"],
  lotNo: ["lot", "lot_no", "lotno", "lot_number", "lot_num"],
  auctionHouse: ["auction", "auction_house", "auctionhouse", "house", "auction_name"],
  auctionDate: ["auction_date", "auctiondate", "date", "sale_date"],
  make: ["marka_name", "make", "maker", "brand", "marka"],
  model: ["model_name", "model"],
  chassisCode: ["kuzov", "chassis", "chassis_code", "model_code", "body_code", "type_code"],
  grade: ["grade", "trim"],
  year: ["year", "model_year", "reg_year"],
  mileageKm: ["mileage", "mileage_km", "km", "odometer"],
  engineCc: ["eng_v", "engine", "engine_cc", "cc", "displacement"],
  transmission: ["kpp", "transmission", "gearbox", "kpp_type", "shift"],
  fuel: ["fuel", "fuel_type", "priv_fuel"],
  color: ["color", "colour"],
  bodyType: ["body", "body_type", "bodytype", "type"],
  steering: ["steering", "handle", "rhd_lhd"],
  score: ["rate", "score", "grade_score", "auction_grade", "rating"],
  interiorScore: ["interior", "interior_score", "int_rate"],
  startPriceJpy: ["start", "start_price", "startprice", "start_price_jpy"],
  soldPriceJpy: ["finish", "sold_price", "final_price", "end_price", "result_price"],
  status: ["status", "result"],
  equipment: ["equip", "equipment", "options"],
  notes: ["info", "notes", "comment"],
  photos: ["images", "photos", "image_urls", "pictures"],
  sheetUrl: ["sheet", "sheet_url", "auction_sheet", "inspection_sheet"],
} as const;
type Field = keyof typeof COLUMNS;

const norm = (h: string) => h.trim().toLowerCase().replace(/[\s.\-/]+/g, "_");

/** Which column holds which field. Throws with a clear message if the essentials are missing. */
export function mapHeader(header: string[]): Partial<Record<Field, number>> {
  const names = header.map(norm);
  const map: Partial<Record<Field, number>> = {};
  for (const [field, aliases] of Object.entries(COLUMNS) as [Field, readonly string[]][]) {
    const i = aliases.map((a) => names.indexOf(a)).find((x) => x >= 0);
    if (i !== undefined) map[field] = i;
  }
  const missing = (["lotNo", "auctionDate", "make", "model"] as Field[]).filter((f) => map[f] === undefined);
  if (missing.length) {
    throw new Error(`The file is missing these columns: ${missing.join(", ")}. Found: ${header.join(", ")}`);
  }
  return map;
}

// ── Value cleaning ─────────────────────────────────────────────────────────

const toInt = (s: string, mult = 1) => {
  const clean = s.replace(/[¥$,\s]/g, "").replace(/(km|cc|jpy|yen)$/i, "");
  if (!clean || !/^-?\d+(\.\d+)?$/.test(clean)) return null;
  const n = Math.round(Number(clean) * mult);
  return n > 0 && n < 2_147_483_647 ? n : null;
};

function toDay(s: string): string | null {
  const t = s.trim();
  let m = t.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  m = t.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/); // dd.mm.yyyy
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return null;
}

/** Auction score as a number for sorting: S/6 best, R/RA = repaired. */
export function scoreValue(score: string): number | null {
  const s = score.trim().toUpperCase();
  if (!s) return null;
  if (s === "S") return 6;
  if (s.startsWith("R") || s === "***") return 0.5;
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : null;
}

function toStatus(raw: string, day: string, sold: number | null, today: string) {
  const s = raw.trim().toLowerCase();
  if (/cancel|withdraw|removed|delete/.test(s)) return "cancelled" as const;
  if (/not|unsold|no sale|nosale|negotiat/.test(s) && !/sold by negotiation/.test(s)) return "unsold" as const;
  if (/sold/.test(s)) return "sold" as const;
  if (day >= today) return "upcoming" as const;
  return sold ? ("sold" as const) : ("unsold" as const);
}

const TRANS: [RegExp, string][] = [[/^(at|auto|automatic|fat|cvt|ia|ca|da)/i, "AT"], [/^(mt|manual|f5|f6|5f|6f|5mt|6mt)/i, "MT"]];
const cleanTrans = (s: string) => TRANS.find(([re]) => re.test(s.trim()))?.[1] ?? s.trim().toUpperCase().slice(0, 10);

function photosFrom(cell: string, externalId: string): string[] {
  const list = cell.split(/[#|;\s,]+/).map((x) => x.trim()).filter((x) => /^https?:\/\//i.test(x));
  if (list.length) return list.slice(0, 40);
  const tpl = process.env.FEED_PHOTO_URL || "";
  const count = Math.min(Number(process.env.FEED_PHOTO_COUNT || 6) || 6, 40);
  if (!tpl || !externalId) return [];
  return Array.from({ length: count }, (_, i) => tpl.replace("{id}", encodeURIComponent(externalId)).replace("{n}", String(i + 1)));
}

export interface LotRow {
  externalId: string; lotNo: string; auctionHouse: string; auctionDate: string; make: string; model: string;
  chassisCode: string; grade: string; year: number | null; mileageKm: number | null; engineCc: number | null;
  transmission: string; fuel: string; color: string; bodyType: string; steering: string; score: string;
  scoreValue: number | null; interiorScore: string; startPriceJpy: number | null; soldPriceJpy: number | null;
  status: "upcoming" | "sold" | "unsold" | "cancelled"; equipment: string; notes: string; photos: string[]; sheetUrl: string;
}

const title = (s: string) => s.trim().replace(/\s+/g, " ").toUpperCase();

/** Converts the file into clean lot rows; bad lines are counted and skipped. */
export function rowsFromCsv(text: string, today: string) {
  const all = parseCsv(text);
  if (all.length < 2) throw new Error("The file has no lots in it.");
  const map = mapHeader(all[0]);
  const priceMult = Number(process.env.FEED_PRICE_MULTIPLIER || 1) || 1;
  const kmMult = Number(process.env.FEED_MILEAGE_MULTIPLIER || 1) || 1;
  const rows: LotRow[] = [];
  let skipped = 0;
  const errors: string[] = [];
  const seen = new Set<string>();
  for (let r = 1; r < all.length; r++) {
    const cells = all[r];
    const get = (f: Field) => (map[f] === undefined ? "" : (cells[map[f]!] ?? "").trim());
    const lotNo = get("lotNo");
    const house = get("auctionHouse") || "—";
    const day = toDay(get("auctionDate"));
    const make = title(get("make"));
    const model = title(get("model"));
    if (!lotNo || !day || !make || !model) {
      skipped++;
      if (errors.length < 5) errors.push(`line ${r + 1}: missing lot number, date, make or model`);
      continue;
    }
    const externalId = (get("externalId") || `${house}|${day}|${lotNo}`).slice(0, 120);
    if (seen.has(externalId)) { skipped++; continue; }
    seen.add(externalId);
    const sold = toInt(get("soldPriceJpy"), priceMult);
    const score = get("score").slice(0, 10);
    const year = toInt(get("year"));
    rows.push({
      externalId, lotNo: lotNo.slice(0, 20), auctionHouse: house.slice(0, 80), auctionDate: day, make: make.slice(0, 60),
      model: model.slice(0, 80), chassisCode: get("chassisCode").toUpperCase().slice(0, 40), grade: get("grade").slice(0, 120),
      year: year && year >= 1950 && year <= 2100 ? year : null, mileageKm: toInt(get("mileageKm"), kmMult),
      engineCc: toInt(get("engineCc")), transmission: cleanTrans(get("transmission")), fuel: get("fuel").slice(0, 30),
      color: get("color").slice(0, 40), bodyType: get("bodyType").toLowerCase().slice(0, 30), steering: get("steering").toUpperCase().slice(0, 10),
      score, scoreValue: scoreValue(score), interiorScore: get("interiorScore").slice(0, 10),
      startPriceJpy: toInt(get("startPriceJpy"), priceMult), soldPriceJpy: sold,
      status: toStatus(get("status"), day, sold, today), equipment: get("equipment").slice(0, 2000), notes: get("notes").slice(0, 2000),
      photos: photosFrom(get("photos"), get("externalId")), sheetUrl: /^https?:\/\//i.test(get("sheetUrl")) ? get("sheetUrl").slice(0, 500) : "",
    });
  }
  return { rows, skipped, errors, total: all.length - 1 };
}

// ── Saving ─────────────────────────────────────────────────────────────────

const COLS = [
  "source", "externalId", "lotNo", "auctionHouse", "auctionDate", "make", "model", "chassisCode", "grade", "year",
  "mileageKm", "engineCc", "transmission", "fuel", "color", "bodyType", "steering", "score", "scoreValue",
  "interiorScore", "startPriceJpy", "soldPriceJpy", "status", "equipment", "notes", "photos", "sheetUrl",
] as const;
const CAST: Partial<Record<(typeof COLS)[number], string>> = { auctionDate: "::date", status: '::"LotStatus"', photos: "::text[]" };

/** Inserts new lots and updates known ones (matched by source + supplier id). */
export async function saveLots(source: string, rows: LotRow[]) {
  let created = 0;
  let updated = 0;
  const BATCH = 400;
  for (let i = 0; i < rows.length; i += BATCH) {
    const chunk = rows.slice(i, i + BATCH);
    const values: unknown[] = [];
    const tuples = chunk.map((row) => {
      const ph = COLS.map((c) => {
        values.push(c === "source" ? source : row[c as keyof LotRow]);
        return `$${values.length}${CAST[c] ?? ""}`;
      });
      return `(${ph.join(", ")}, now(), now())`;
    });
    const quoted = COLS.map((c) => `"${c}"`).join(", ");
    const updates = COLS.filter((c) => c !== "source" && c !== "externalId").map((c) => `"${c}" = EXCLUDED."${c}"`).join(", ");
    const result = await prisma.$queryRawUnsafe<{ inserted: boolean }[]>(
      `INSERT INTO "Lot" (${quoted}, "createdAt", "updatedAt") VALUES ${tuples.join(", ")}
       ON CONFLICT ("source", "externalId") DO UPDATE SET ${updates}, "updatedAt" = now()
       RETURNING (xmax = 0) AS inserted`,
      ...values,
    );
    for (const r of result) if (r.inserted) created++; else updated++;
  }
  return { created, updated };
}

/** Full import of one file, recorded in the feed history. */
export async function importCsv(text: string, opts: { source: string; fileName: string; today: string }) {
  const run = await prisma.feedRun.create({ data: { source: opts.source, fileName: opts.fileName.slice(0, 200) } });
  try {
    const parsed = rowsFromCsv(text, opts.today);
    const { created, updated } = await saveLots(opts.source, parsed.rows);
    const message = parsed.errors.length ? `Skipped lines, for example: ${parsed.errors.join("; ")}` : "";
    return await prisma.feedRun.update({
      where: { id: run.id },
      data: { status: "done", finishedAt: new Date(), rows: parsed.total, created, updated, skipped: parsed.skipped, message },
    });
  } catch (e) {
    await prisma.feedRun.update({
      where: { id: run.id },
      data: { status: "failed", finishedAt: new Date(), message: (e as Error).message.slice(0, 1000) },
    });
    throw e;
  }
}

/** Removes lots older than `days` days that nobody watched or asked to bid on. */
export async function pruneOldLots(days: number) {
  if (!Number.isFinite(days) || days < 14) return 0;
  const before = new Date(Date.now() - days * 86400_000);
  const { count } = await prisma.lot.deleteMany({
    where: { auctionDate: { lt: before }, bids: { none: {} }, watches: { none: {} } },
  });
  return count;
}
