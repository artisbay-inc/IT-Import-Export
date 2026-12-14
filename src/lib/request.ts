import "server-only";
import { headers } from "next/headers";

/** Visitor's IP address as seen through the tunnel or proxy in front of the app. */
export async function clientIp() {
  const h = await headers();
  return (h.get("cf-connecting-ip") || h.get("x-forwarded-for")?.split(",")[0] || h.get("x-real-ip") || "unknown").trim().slice(0, 64);
}
