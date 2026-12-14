// Lot photos and auction sheets, fetched by our server from the supplier.
// The supplier only lets our server's IP in, and members never see the
// supplier's addresses. Only addresses saved on a lot are fetched.
import { blockedReason, currentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET(_req: Request, ctx: { params: Promise<{ lot: string; n: string }> }) {
  const user = await currentUser();
  if (!user || blockedReason(user)) return new Response("Sign in first", { status: 401 });
  const { lot: lotParam, n } = await ctx.params;
  const lot = await prisma.lot.findUnique({ where: { id: Number(lotParam) || 0 }, select: { photos: true, sheetUrl: true } });
  if (!lot) return new Response("Not found", { status: 404 });
  const url = n === "sheet" ? lot.sheetUrl : lot.photos[Number(n)];
  if (!url || !/^https?:\/\//i.test(url)) return new Response("Not found", { status: 404 });

  let upstream: Response;
  try {
    upstream = await fetch(url, { signal: AbortSignal.timeout(15_000), redirect: "follow" });
  } catch {
    return new Response("Photo server not reachable", { status: 504 });
  }
  const type = upstream.headers.get("content-type") || "";
  const allowed = (type.startsWith("image/") && !type.includes("svg")) || (n === "sheet" && type.startsWith("application/pdf"));
  if (!upstream.ok || !upstream.body || !allowed) return new Response("Photo not available", { status: 502 });
  return new Response(upstream.body, {
    headers: {
      "Content-Type": type,
      "Cache-Control": "private, max-age=86400",
      "X-Content-Type-Options": "nosniff",
      ...(upstream.headers.get("content-length") ? { "Content-Length": upstream.headers.get("content-length")! } : {}),
    },
  });
}
