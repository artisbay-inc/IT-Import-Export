// Auction-lot search: turns the filters in the address bar into a database query.
import "server-only";
import { prisma } from "@/lib/prisma";
import { todayJapan } from "@/lib/format";
import type { Prisma, LotStatus } from "@/generated/prisma/client";

export const PAGE_SIZE = 40;

export const SORTS = {
  date: { label: "Auction date", orderBy: [{ auctionDate: "asc" }, { id: "asc" }] },
  "price-asc": { label: "Start price: low to high", orderBy: [{ startPriceJpy: { sort: "asc", nulls: "last" } }, { id: "asc" }] },
  "price-desc": { label: "Start price: high to low", orderBy: [{ startPriceJpy: { sort: "desc", nulls: "last" } }, { id: "asc" }] },
  year: { label: "Year: newest first", orderBy: [{ year: { sort: "desc", nulls: "last" } }, { id: "asc" }] },
  km: { label: "Mileage: lowest first", orderBy: [{ mileageKm: { sort: "asc", nulls: "last" } }, { id: "asc" }] },
  score: { label: "Score: highest first", orderBy: [{ scoreValue: { sort: "desc", nulls: "last" } }, { id: "asc" }] },
} satisfies Record<string, { label: string; orderBy: Prisma.LotOrderByWithRelationInput[] }>;
export type SortKey = keyof typeof SORTS;

export const STATUS_LABEL: Record<LotStatus, string> = {
  upcoming: "Upcoming",
  sold: "Sold",
  unsold: "Not sold",
  cancelled: "Cancelled",
};

export interface LotFilters {
  q: string;
  make: string;
  model: string;
  yearFrom: number | null;
  yearTo: number | null;
  kmMax: number | null;
  scoreMin: number | null;
  priceMax: number | null;
  house: string;
  body: string;
  trans: string;
  status: LotStatus | "any"; // "upcoming" (today and later) unless chosen otherwise
  dateFrom: string;
  dateTo: string;
  sort: SortKey;
  page: number;
}

type Params = Record<string, string | string[] | undefined>;
const one = (p: Params, k: string) => {
  const v = p[k];
  return (Array.isArray(v) ? v[0] : v ?? "").trim().slice(0, 80);
};
const int = (p: Params, k: string, min: number, max: number) => {
  const raw = one(p, k).replace(/[,\s¥]/g, "");
  if (!raw) return null;
  const n = Number(raw);
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
};
const isDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));

export function parseFilters(p: Params): LotFilters {
  const status = one(p, "status");
  const sort = one(p, "sort");
  const score = Number(one(p, "score"));
  return {
    q: one(p, "q"),
    make: one(p, "make"),
    model: one(p, "model"),
    yearFrom: int(p, "yearFrom", 1950, 2100),
    yearTo: int(p, "yearTo", 1950, 2100),
    kmMax: int(p, "kmMax", 0, 5_000_000),
    scoreMin: Number.isFinite(score) && score > 0 && score <= 7 ? score : null,
    priceMax: int(p, "priceMax", 0, 2_000_000_000),
    house: one(p, "house"),
    body: one(p, "body"),
    trans: one(p, "trans"),
    status: (["any", "upcoming", "sold", "unsold", "cancelled"] as const).find((s) => s === status) ?? "upcoming",
    dateFrom: isDay(one(p, "dateFrom")) ? one(p, "dateFrom") : "",
    dateTo: isDay(one(p, "dateTo")) ? one(p, "dateTo") : "",
    sort: (sort in SORTS ? sort : "date") as SortKey,
    page: int(p, "page", 1, 100_000) ?? 1,
  };
}

export function whereFor(f: LotFilters): Prisma.LotWhereInput {
  const and: Prisma.LotWhereInput[] = [];
  if (f.q) {
    and.push({
      OR: [
        { lotNo: { equals: f.q, mode: "insensitive" } },
        { chassisCode: { contains: f.q, mode: "insensitive" } },
        { model: { contains: f.q, mode: "insensitive" } },
        { grade: { contains: f.q, mode: "insensitive" } },
      ],
    });
  }
  if (f.make) and.push({ make: { equals: f.make, mode: "insensitive" } });
  if (f.model) and.push({ model: { equals: f.model, mode: "insensitive" } });
  if (f.yearFrom) and.push({ year: { gte: f.yearFrom } });
  if (f.yearTo) and.push({ year: { lte: f.yearTo } });
  if (f.kmMax != null) and.push({ mileageKm: { lte: f.kmMax } });
  if (f.scoreMin != null) and.push({ scoreValue: { gte: f.scoreMin } });
  if (f.priceMax != null) and.push({ startPriceJpy: { lte: f.priceMax } });
  if (f.house) and.push({ auctionHouse: { equals: f.house, mode: "insensitive" } });
  if (f.body) and.push({ bodyType: { equals: f.body, mode: "insensitive" } });
  if (f.trans) and.push({ transmission: { equals: f.trans, mode: "insensitive" } });
  if (f.status === "upcoming") and.push({ status: "upcoming", auctionDate: { gte: new Date(todayJapan()) } });
  else if (f.status !== "any") and.push({ status: f.status });
  if (f.dateFrom) and.push({ auctionDate: { gte: new Date(f.dateFrom) } });
  if (f.dateTo) and.push({ auctionDate: { lte: new Date(f.dateTo) } });
  return and.length ? { AND: and } : {};
}

export async function searchLots(f: LotFilters) {
  const where = whereFor(f);
  const [total, lots] = await Promise.all([
    prisma.lot.count({ where }),
    prisma.lot.findMany({
      where,
      orderBy: f.sort === "date" && f.status !== "upcoming" ? [{ auctionDate: "desc" as const }, { id: "asc" as const }] : SORTS[f.sort].orderBy,
      skip: (f.page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    }),
  ]);
  return { total, lots, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)) };
}

/** Lists for the filter dropdowns, from the lots in the database. */
export async function filterOptions(make: string) {
  const [makes, models, houses, bodies, transmissions] = await Promise.all([
    prisma.lot.groupBy({ by: ["make"], _count: true, orderBy: { make: "asc" } }),
    make
      ? prisma.lot.groupBy({
          by: ["model"],
          where: { make: { equals: make, mode: "insensitive" } },
          _count: true,
          orderBy: { model: "asc" },
        })
      : Promise.resolve([]),
    prisma.lot.groupBy({ by: ["auctionHouse"], _count: true, orderBy: { auctionHouse: "asc" } }),
    prisma.lot.groupBy({ by: ["bodyType"], where: { bodyType: { not: "" } }, _count: true, orderBy: { bodyType: "asc" } }),
    prisma.lot.groupBy({ by: ["transmission"], where: { transmission: { not: "" } }, _count: true, orderBy: { transmission: "asc" } }),
  ]);
  return {
    makes: makes.map((m) => m.make),
    models: models.map((m) => m.model),
    houses: houses.map((h) => h.auctionHouse),
    bodies: bodies.map((b) => b.bodyType),
    transmissions: transmissions.map((t) => t.transmission),
  };
}

/** Recent results for the same make and model (for the lot page). */
export async function recentResults(lot: { id: number; make: string; model: string }) {
  return prisma.lot.findMany({
    where: { id: { not: lot.id }, make: lot.make, model: lot.model, status: "sold", soldPriceJpy: { not: null } },
    orderBy: { auctionDate: "desc" },
    take: 8,
  });
}

/** Builds the address of the search page with some filters changed. */
export function searchHref(f: LotFilters, change: Partial<Record<keyof LotFilters, string | number | null>>, base = "/auctions") {
  const p = new URLSearchParams();
  const merged = { ...f, ...change } as Record<string, unknown>;
  for (const [k, v] of Object.entries(merged)) {
    if (v === null || v === undefined || v === "") continue;
    if (k === "sort" && v === "date") continue;
    if (k === "status" && v === "upcoming") continue;
    if (k === "page" && Number(v) === 1) continue;
    p.set(k === "scoreMin" ? "score" : k, String(v));
  }
  const qs = p.toString();
  return qs ? `${base}?${qs}` : base;
}
