import "server-only";
import { prisma } from "@/lib/prisma";

/** Latest audit entries with the names of who did them. */
export async function recentActivity(companyId: number | null, take = 15) {
  const rows = await prisma.auditLog.findMany({
    where: companyId ? { companyId } : {},
    orderBy: { createdAt: "desc" },
    take,
  });
  const ids = [...new Set(rows.map((r) => r.actorId).filter((x): x is number => x != null))];
  const people = await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } });
  const names = new Map(people.map((p) => [p.id, p.name]));
  return rows.map((r) => ({ ...r, actor: r.actorId ? names.get(r.actorId) ?? "Removed account" : "System" }));
}

const WORDS: Record<string, string> = {
  "bid.request": "sent a bid request", "bid.update": "changed a bid request", "bid.cancel": "withdrew a bid request",
  "bid.placed": "placed a bid", "bid.declined": "declined a bid request", "bid.won": "marked a bid as won",
  "bid.lost": "marked a bid as not won", "bid.pending": "reopened a bid request",
  "member.add": "added a member", "member.update": "edited a member", "member.extend": "extended access",
  "member.pause": "paused a member", "member.resume": "resumed a member", "member.remove": "removed a member",
  "dealer.add": "added dealer staff", "dealer.update": "edited dealer staff", "dealer.pause": "paused dealer staff",
  "dealer.resume": "resumed dealer staff", "dealer.remove": "removed dealer staff",
  "link.create": "made a sign-in link", "password.set": "set a password", "password.change": "changed their password",
  "company.create": "created a company", "company.update": "edited a company", "company.pause": "paused a company",
  "company.resume": "resumed a company", "company.delete": "deleted a company",
  "admin.add": "added a team member", "admin.remove": "removed a team member", "settings.save": "saved settings",
  "feed.upload": "uploaded auction data", "feed.prune": "removed old lots", "feed.remove-sample": "removed the sample lots",
};
export const describe = (action: string) => WORDS[action] ?? action;
