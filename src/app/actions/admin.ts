"use server";
import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { prisma } from "@/lib/prisma";
import { createAuthLink, requireUser } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { importCsv, pruneOldLots } from "@/lib/feed";
import { saveSetting } from "@/lib/settings";
import { todayJapan, yen } from "@/lib/format";
import { done, email as emailField, fail, id, int, isEmail, longText, text, type FormState } from "@/lib/validate";

const admin = () => requireUser(["superadmin"]);

function companyFields(fd: FormData) {
  return {
    name: text(fd, "name", 120),
    country: text(fd, "country", 60),
    city: text(fd, "city", 60),
    phone: text(fd, "phone", 40),
    email: emailField(fd, "companyEmail"),
    seats: int(fd, "seats", 0, 100_000),
    monthlyFeeJpy: int(fd, "monthlyFee", 0, 100_000_000) ?? 0,
    notes: longText(fd, "notes", 2000),
  };
}

export async function createCompany(_: FormState, fd: FormData): Promise<FormState> {
  const me = await admin();
  const c = companyFields(fd);
  if (c.name.length < 2) return fail("Enter the company name.");
  if (c.seats == null) return fail("Enter the number of member seats.");
  if (c.email && !isEmail(c.email)) return fail("The company email doesn't look right.");
  const ownerName = text(fd, "ownerName", 100);
  const ownerEmail = emailField(fd, "ownerEmail");
  if (ownerName || ownerEmail) {
    if (ownerName.length < 2 || !isEmail(ownerEmail)) return fail("For the dealer account, enter both a name and a valid email.");
    if (await prisma.user.findUnique({ where: { email: ownerEmail } })) return fail("Someone already uses the dealer's email.");
  }
  const company = await prisma.company.create({ data: { ...c, seats: c.seats } });
  await audit(me.id, company.id, "company.create", `${company.name}: ${c.seats} seats, ${yen(c.monthlyFeeJpy)} a month`);
  let link: string | undefined;
  if (ownerEmail) {
    const owner = await prisma.user.create({
      data: { name: ownerName, email: ownerEmail, role: "dealer", companyId: company.id, phone: c.phone, country: c.country },
    });
    link = await createAuthLink(owner.id, "setup");
    await audit(me.id, company.id, "dealer.add", `${ownerName} <${ownerEmail}>`);
  }
  refresh();
  return done(`${company.name} created.`, link ? { link, linkLabel: `Send this link to ${ownerName} so they can choose a password. It works once, for 14 days.` } : {});
}

export async function updateCompany(_: FormState, fd: FormData): Promise<FormState> {
  const me = await admin();
  const company = await prisma.company.findUnique({ where: { id: id(fd) } });
  if (!company) return fail("Company not found.");
  const c = companyFields(fd);
  if (c.name.length < 2) return fail("Enter the company name.");
  if (c.seats == null) return fail("Enter the number of member seats.");
  if (c.email && !isEmail(c.email)) return fail("The company email doesn't look right.");
  await prisma.company.update({ where: { id: company.id }, data: { ...c, seats: c.seats } });
  await audit(me.id, company.id, "company.update", `${c.name}: ${c.seats} seats, ${yen(c.monthlyFeeJpy)} a month`);
  refresh();
  return done("Saved.");
}

export async function setCompanyActive(_: FormState, fd: FormData): Promise<FormState> {
  const me = await admin();
  const company = await prisma.company.findUnique({ where: { id: id(fd) } });
  if (!company) return fail("Company not found.");
  if (company.isHouse) return fail("Artisbay's own company can't be paused.");
  const active = fd.get("active") === "1";
  await prisma.company.update({ where: { id: company.id }, data: { active } });
  await audit(me.id, company.id, active ? "company.resume" : "company.pause", company.name);
  refresh();
  return done(active ? `${company.name} is active again.` : `${company.name} is paused: its dealers and members can't sign in.`);
}

export async function deleteCompany(_: FormState, fd: FormData): Promise<FormState> {
  const me = await admin();
  const company = await prisma.company.findUnique({ where: { id: id(fd) } });
  if (!company) return fail("Company not found.");
  if (company.isHouse) return fail("Artisbay's own company can't be deleted.");
  if (company.active) return fail("Pause the company first.");
  if (text(fd, "confirm", 200) !== company.name) return fail(`Type the company name (${company.name}) to confirm.`);
  await prisma.company.delete({ where: { id: company.id } });
  await audit(me.id, null, "company.delete", company.name);
  redirect("/admin/companies");
}

export async function addAdmin(_: FormState, fd: FormData): Promise<FormState> {
  const me = await admin();
  const name = text(fd, "name", 100);
  const email = emailField(fd);
  if (name.length < 2 || !isEmail(email)) return fail("Enter a name and a valid email.");
  if (await prisma.user.findUnique({ where: { email } })) return fail("Someone already uses this email.");
  const u = await prisma.user.create({ data: { name, email, role: "superadmin" } });
  const link = await createAuthLink(u.id, "setup");
  await audit(me.id, null, "admin.add", `${name} <${email}>`);
  refresh();
  return done(`${name} added to the Artisbay team.`, { link });
}

export async function adminLink(_: FormState, fd: FormData): Promise<FormState> {
  const me = await admin();
  const u = await prisma.user.findUnique({ where: { id: id(fd) } });
  if (!u || u.role !== "superadmin") return fail("Not found.");
  const link = await createAuthLink(u.id, u.passwordHash ? "reset" : "setup");
  await audit(me.id, null, "link.create", `${u.name} (Artisbay team)`);
  return done("New link made.", { link });
}

export async function removeAdmin(_: FormState, fd: FormData): Promise<FormState> {
  const me = await admin();
  const u = await prisma.user.findUnique({ where: { id: id(fd) } });
  if (!u || u.role !== "superadmin") return fail("Not found.");
  if (u.id === me.id) return fail("You can't remove yourself.");
  await prisma.user.delete({ where: { id: u.id } });
  await audit(me.id, null, "admin.remove", `${u.name} <${u.email}>`);
  refresh();
  return done(`${u.name} was removed.`);
}

export async function saveSettings(_: FormState, fd: FormData): Promise<FormState> {
  const me = await admin();
  const rate = Number(text(fd, "usdJpy", 20).replace(",", "."));
  if (!Number.isFinite(rate) || rate < 50 || rate > 500) return fail("Enter the dollar rate as yen per 1 USD, for example 155.");
  const siteName = text(fd, "siteName", 60) || "Start-Auction";
  const whatsapp = text(fd, "contactWhatsapp", 40);
  const contactEmail = emailField(fd, "contactEmail");
  if (contactEmail && !isEmail(contactEmail)) return fail("The contact email doesn't look right.");
  await saveSetting("usdJpy", String(rate));
  await saveSetting("siteName", siteName);
  await saveSetting("contactWhatsapp", whatsapp);
  await saveSetting("contactEmail", contactEmail);
  await audit(me.id, null, "settings.save", `USD/JPY ${rate}`);
  refresh();
  return done("Settings saved.");
}

// ── Auction data ───────────────────────────────────────────────────────────

export async function uploadFeed(_: FormState, fd: FormData): Promise<FormState> {
  const me = await admin();
  const file = fd.get("file");
  if (!(file instanceof File) || !file.size) return fail("Choose a CSV file.");
  if (file.size > 40 * 1024 * 1024) return fail("The file is bigger than 40 MB. Import big files on the server with the feed:import script.");
  const source = (text(fd, "source", 40) || process.env.FEED_SOURCE || "supplier").replace(/[^\w-]/g, "");
  try {
    const run = await importCsv(await file.text(), { source, fileName: file.name, today: todayJapan() });
    await audit(me.id, null, "feed.upload", `${file.name}: ${run.created} new, ${run.updated} updated, ${run.skipped} skipped`);
    refresh();
    return done(`Imported ${run.rows.toLocaleString("en-US")} lines: ${run.created.toLocaleString("en-US")} new lots, ${run.updated.toLocaleString("en-US")} updated, ${run.skipped.toLocaleString("en-US")} skipped.${run.message ? " " + run.message : ""}`);
  } catch (e) {
    refresh();
    return fail(`The file could not be imported: ${(e as Error).message}`);
  }
}

export async function pruneLots(_: FormState, fd: FormData): Promise<FormState> {
  const me = await admin();
  const days = int(fd, "days", 14, 3650);
  if (!days) return fail("Enter a number of days (14 or more).");
  const n = await pruneOldLots(days);
  await audit(me.id, null, "feed.prune", `${n} lots older than ${days} days`);
  refresh();
  return done(`Removed ${n.toLocaleString("en-US")} old lots. Lots with bid requests or on a watchlist were kept.`);
}

export async function removeSampleLots(_: FormState, fd: FormData): Promise<FormState> {
  const me = await admin();
  if (fd.get("confirm") !== "yes") return fail("Tick the box to confirm.");
  const { count } = await prisma.lot.deleteMany({ where: { source: "sample" } });
  await audit(me.id, null, "feed.remove-sample", `${count} sample lots`);
  refresh();
  return done(`Removed ${count.toLocaleString("en-US")} sample lots (with their bid requests and watchlist entries).`);
}
