// Display helpers shared by server and client components.

export const yen = (n: number | null | undefined) => (n == null ? "—" : `¥${n.toLocaleString("en-US")}`);

export const usd = (jpy: number | null | undefined, rate: number) =>
  jpy == null || !rate ? "—" : `$${Math.round(jpy / rate).toLocaleString("en-US")}`;

export const km = (n: number | null | undefined) => (n == null ? "—" : `${n.toLocaleString("en-US")} km`);

export const num = (n: number | null | undefined) => (n == null ? "—" : n.toLocaleString("en-US"));

const DAY_FMT = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
const TIME_FMT = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Tokyo",
});

/** Calendar date (auction days, access-until dates are stored as dates). */
export const day = (d: Date | string | null | undefined) => (d ? DAY_FMT.format(new Date(d)) : "—");

/** Moment in Japan time, e.g. "18 Nov 2026, 14:05 JST". */
export const dateTime = (d: Date | string | null | undefined) => (d ? `${TIME_FMT.format(new Date(d))} JST` : "—");

/** yyyy-mm-dd of a stored date (UTC), for <input type="date">. */
export const isoDay = (d: Date | string | null | undefined) => (d ? new Date(d).toISOString().slice(0, 10) : "");

/** Today's date in Japan as yyyy-mm-dd (auctions run on Japan time). */
export function todayJapan(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tokyo" }).format(new Date());
}

export function plural(n: number, one: string, many = `${one}s`) {
  return `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
}
