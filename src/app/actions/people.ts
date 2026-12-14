"use server";
// Accounts inside a company (members, and dealer staff for the super admin),
// and the dealer's decisions on bid requests. Dealers act on their own company
// only; the super admin acts on any company.
import { refresh } from "next/cache";
import { prisma } from "@/lib/prisma";
import { createAuthLink, requireUser, type CurrentUser } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { todayJapan, yen, day } from "@/lib/format";
import { dateField, done, email as emailField, fail, id, int, isEmail, longText, text, type FormState } from "@/lib/validate";
import type { BidStatus, Role } from "@/generated/prisma/client";

async function manager() {
  return requireUser(["dealer", "superadmin"]);
}

/** The company the manager may act on (dealers: always their own). */
function scopeCompany(me: CurrentUser, requested: number) {
  return me.role === "superadmin" ? requested : me.companyId!;
}

/** A person the manager may change, or null. */
async function managedPerson(me: CurrentUser, personId: number) {
  const p = await prisma.user.findUnique({ where: { id: personId } });
  if (!p || p.role === "superadmin" || !p.companyId) return null;
  if (me.role === "dealer" && (p.companyId !== me.companyId || p.role !== "member")) return null;
  return p;
}

async function seatsLeft(companyId: number) {
  const [company, used] = await Promise.all([
    prisma.company.findUnique({ where: { id: companyId } }),
    prisma.user.count({ where: { companyId, role: "member", active: true } }),
  ]);
  return company ? company.seats - used : 0;
}

const plusDays = (from: Date, n: number) => new Date(from.getTime() + n * 86400_000);
const todayDate = () => new Date(`${todayJapan()}T00:00:00Z`);

export async function addPerson(_: FormState, fd: FormData): Promise<FormState> {
  const me = await manager();
  const companyId = scopeCompany(me, id(fd, "companyId"));
  const company = await prisma.company.findUnique({ where: { id: companyId } });
  if (!company) return fail("Company not found.");
  const role: Role = me.role === "superadmin" && fd.get("role") === "dealer" ? "dealer" : "member";
  const name = text(fd, "name", 100);
  const email = emailField(fd);
  if (name.length < 2) return fail("Enter the person's name.");
  if (!isEmail(email)) return fail("Enter a valid email address. The person signs in with it.");
  if (await prisma.user.findUnique({ where: { email } })) return fail("Someone already uses this email on the platform.");
  let accessUntil: Date | null = null;
  if (role === "member") {
    if ((await seatsLeft(companyId)) <= 0) return fail(`All ${company.seats} seats are in use. Pause a member or ask for more seats.`);
    accessUntil = dateField(fd, "accessUntil") ?? plusDays(todayDate(), 30);
  }
  const person = await prisma.user.create({
    data: { email, name, role, companyId, phone: text(fd, "phone", 40), country: text(fd, "country", 60), accessUntil },
  });
  const link = await createAuthLink(person.id, "setup");
  await audit(me.id, companyId, `${role}.add`, `${name} <${email}>${accessUntil ? `, access until ${day(accessUntil)}` : ""}`);
  refresh();
  return done(`${name} added.`, { link, linkLabel: `Send this link to ${name} (WhatsApp or email) so they can choose a password. It works once, for 14 days.` });
}

export async function updatePerson(_: FormState, fd: FormData): Promise<FormState> {
  const me = await manager();
  const p = await managedPerson(me, id(fd));
  if (!p) return fail("You can't change this account.");
  const name = text(fd, "name", 100);
  const email = emailField(fd);
  if (name.length < 2) return fail("Enter the name.");
  if (!isEmail(email)) return fail("Enter a valid email address.");
  if (email !== p.email && (await prisma.user.findUnique({ where: { email } }))) return fail("Someone already uses this email.");
  const accessUntil = p.role === "member" ? dateField(fd, "accessUntil") : null;
  if (p.role === "member" && !accessUntil) return fail("Choose the last day of access.");
  await prisma.user.update({
    where: { id: p.id },
    data: {
      name, email, phone: text(fd, "phone", 40), country: text(fd, "country", 60), accessUntil,
      // a new email signs the person out, so the old address can't stay signed in
      ...(email !== p.email ? { sessionVersion: { increment: 1 } } : {}),
    },
  });
  await audit(me.id, p.companyId, `${p.role}.update`, `${name} <${email}>${accessUntil ? `, access until ${day(accessUntil)}` : ""}`);
  refresh();
  return done("Saved.");
}

export async function extendAccess(_: FormState, fd: FormData): Promise<FormState> {
  const me = await manager();
  const p = await managedPerson(me, id(fd));
  if (!p || p.role !== "member") return fail("You can't change this account.");
  const days = int(fd, "days", 1, 400) ?? 30;
  const today = todayDate();
  const base = p.accessUntil && p.accessUntil >= today ? p.accessUntil : plusDays(today, -1);
  const until = plusDays(base, days);
  await prisma.user.update({ where: { id: p.id }, data: { accessUntil: until } });
  await audit(me.id, p.companyId, "member.extend", `${p.name}: access until ${day(until)}`);
  refresh();
  return done(`${p.name} has access until ${day(until)}.`);
}

export async function setPersonActive(_: FormState, fd: FormData): Promise<FormState> {
  const me = await manager();
  const p = await managedPerson(me, id(fd));
  if (!p) return fail("You can't change this account.");
  if (p.id === me.id) return fail("You can't pause your own account.");
  const active = fd.get("active") === "1";
  if (active && !p.active && p.role === "member" && (await seatsLeft(p.companyId!)) <= 0) {
    return fail("All seats are in use. Pause another member first or ask for more seats.");
  }
  await prisma.user.update({ where: { id: p.id }, data: { active } });
  await audit(me.id, p.companyId, active ? `${p.role}.resume` : `${p.role}.pause`, p.name);
  refresh();
  return done(active ? `${p.name} can sign in again.` : `${p.name} is paused and can't sign in.`);
}

export async function newSignInLink(_: FormState, fd: FormData): Promise<FormState> {
  const me = await manager();
  const p = await managedPerson(me, id(fd));
  if (!p) return fail("You can't change this account.");
  const link = await createAuthLink(p.id, p.passwordHash ? "reset" : "setup");
  await audit(me.id, p.companyId, "link.create", `${p.name}: ${p.passwordHash ? "new password link" : "setup link"}`);
  return done("New link made. Any older link stops working.", {
    link,
    linkLabel: p.passwordHash
      ? `Send this to ${p.name}. It lets them choose a new password, once, within 3 days.`
      : `Send this to ${p.name}. It lets them choose a password, once, within 14 days.`,
  });
}

export async function removePerson(_: FormState, fd: FormData): Promise<FormState> {
  const me = await manager();
  const p = await managedPerson(me, id(fd));
  if (!p) return fail("You can't change this account.");
  if (p.id === me.id) return fail("You can't remove your own account.");
  await prisma.user.delete({ where: { id: p.id } });
  await audit(me.id, p.companyId, `${p.role}.remove`, `${p.name} <${p.email}>`);
  refresh();
  return done(`${p.name} was removed.`);
}

// ── Bid requests ───────────────────────────────────────────────────────────

const NEXT: Record<BidStatus, BidStatus[]> = {
  pending: ["placed", "declined"],
  placed: ["won", "lost", "pending"],
  declined: ["pending"],
  won: ["placed"],
  lost: ["placed"],
  cancelled: [],
};

export async function decideBid(_: FormState, fd: FormData): Promise<FormState> {
  const me = await manager();
  const bid = await prisma.bidRequest.findUnique({ where: { id: id(fd) }, include: { lot: true, member: true } });
  if (!bid || (me.role === "dealer" && bid.companyId !== me.companyId)) return fail("Bid request not found.");
  const to = String(fd.get("to") ?? "") as BidStatus;
  if (!NEXT[bid.status].includes(to)) return fail("This bid request has changed. Reload the page.");
  const note = fd.has("note") ? longText(fd, "note", 500) : bid.dealerNote;
  let finalPriceJpy: number | null = null;
  if (to === "won") {
    finalPriceJpy = int(fd, "finalPrice", 1, 1_000_000_000);
    if (!finalPriceJpy) return fail("Enter the price the car was bought for.");
  }
  await prisma.bidRequest.update({
    where: { id: bid.id },
    data: {
      status: to, dealerNote: note, finalPriceJpy,
      decidedById: to === "pending" ? null : me.id, decidedAt: to === "pending" ? null : new Date(),
    },
  });
  await audit(me.id, bid.companyId, `bid.${to}`, `${bid.member.name}, lot ${bid.lot.lotNo} (${bid.lot.auctionHouse})${finalPriceJpy ? `: bought for ${yen(finalPriceJpy)}` : ""}`);
  refresh();
  const said: Record<string, string> = {
    placed: "Marked as placed.", declined: "Declined.", won: "Marked as won.", lost: "Marked as not won.", pending: "Moved back to waiting.",
  };
  return done(said[to] ?? "Saved.");
}
