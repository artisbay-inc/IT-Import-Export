import { prisma } from "@/lib/prisma";

const DEFAULTS = {
  usdJpy: "155",
  siteName: "Start-Auction",
  contactWhatsapp: "",
  contactEmail: "",
} as const;

export type SettingKey = keyof typeof DEFAULTS;

export async function getSettings(): Promise<Record<SettingKey, string>> {
  const rows = await prisma.setting.findMany();
  const out: Record<string, string> = { ...DEFAULTS };
  for (const r of rows) if (r.key in DEFAULTS) out[r.key] = r.value;
  return out as Record<SettingKey, string>;
}

export async function usdRate(): Promise<number> {
  const r = await prisma.setting.findUnique({ where: { key: "usdJpy" } });
  const n = Number(r?.value ?? DEFAULTS.usdJpy);
  return Number.isFinite(n) && n > 0 ? n : Number(DEFAULTS.usdJpy);
}

export async function saveSetting(key: SettingKey, value: string) {
  await prisma.setting.upsert({ where: { key }, create: { key, value }, update: { value } });
}
