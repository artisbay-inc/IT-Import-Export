// Small helpers to read and check form fields in server actions.

export const text = (fd: FormData, key: string, max = 200) =>
  String(fd.get(key) ?? "").replace(/\s+/g, " ").trim().slice(0, max);

export const longText = (fd: FormData, key: string, max = 2000) =>
  String(fd.get(key) ?? "").replace(/\r\n/g, "\n").trim().slice(0, max);

export const email = (fd: FormData, key = "email") => text(fd, key, 160).toLowerCase();

export const isEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s);

/** Whole number from a field ("1,250,000" and "1 250 000" are fine); null when empty or invalid. */
export function int(fd: FormData, key: string, min = 0, max = 2_000_000_000): number | null {
  const raw = String(fd.get(key) ?? "").replace(/[,\s¥]/g, "");
  if (!raw) return null;
  const n = Number(raw);
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
}

/** yyyy-mm-dd from a date field, as a Date at UTC midnight; null when empty or invalid. */
export function dateField(fd: FormData, key: string): Date | null {
  const raw = String(fd.get(key) ?? "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null;
  const d = new Date(`${raw}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

export const id = (fd: FormData, key = "id") => {
  const n = Number(fd.get(key));
  return Number.isInteger(n) && n > 0 ? n : 0;
};

export type FormState = { ok?: string; error?: string; link?: string; linkLabel?: string; at?: number } | null;

export const fail = (error: string): FormState => ({ error, at: Date.now() });
export const done = (ok: string, extra: Partial<NonNullable<FormState>> = {}): FormState => ({ ok, ...extra, at: Date.now() });
