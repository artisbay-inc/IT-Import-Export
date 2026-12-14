import { prisma } from "@/lib/prisma";

/** Records who did what (shown to the super admin and in a company's history). */
export async function audit(actorId: number | null, companyId: number | null, action: string, detail = "") {
  await prisma.auditLog.create({ data: { actorId, companyId, action, detail: detail.slice(0, 500) } });
}
