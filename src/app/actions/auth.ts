"use server";
import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { prisma } from "@/lib/prisma";
import {
  MIN_PASSWORD, blockedReason, checkPassword, clearFailures, createSession, destroySession,
  findLink, hashPassword, homeFor, recordFailure, requireUser, tooManyAttempts, consumeLink,
} from "@/lib/auth";
import { clientIp } from "@/lib/request";
import { audit } from "@/lib/audit";
import { done, email as emailField, fail, text, type FormState } from "@/lib/validate";

export async function signIn(_: FormState, fd: FormData): Promise<FormState> {
  const email = emailField(fd);
  const password = String(fd.get("password") ?? "");
  if (!email || !password) return fail("Enter your email and password.");
  const ip = await clientIp();
  const keys = [`email:${email}`, `ip:${ip}`];
  if (await tooManyAttempts([{ key: keys[0], limit: 8 }, { key: keys[1], limit: 30 }])) {
    return fail("Too many tries. Wait 15 minutes and try again.");
  }
  const user = await prisma.user.findUnique({ where: { email }, include: { company: true } });
  if (!(await checkPassword(user, password)) || !user) {
    await recordFailure(keys);
    return fail("Wrong email or password.");
  }
  await clearFailures(keys[0]);
  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  await createSession(user);
  redirect(blockedReason(user) ? "/blocked" : homeFor(user.role));
}

export async function signOut() {
  await destroySession();
  redirect("/login");
}

/** Sets the password from a one-time link (first time, or a new one). */
export async function setPassword(_: FormState, fd: FormData): Promise<FormState> {
  const token = String(fd.get("token") ?? "");
  const pw = String(fd.get("password") ?? "");
  const pw2 = String(fd.get("password2") ?? "");
  const link = await findLink(token);
  if (!link) return fail("This link has expired or was already used. Ask for a new one.");
  if (pw.length < MIN_PASSWORD) return fail(`Use at least ${MIN_PASSWORD} characters.`);
  if (pw.length > 200) return fail("That password is too long.");
  if (pw !== pw2) return fail("The two passwords are not the same.");
  const user = await prisma.user.update({
    where: { id: link.userId },
    data: { passwordHash: await hashPassword(pw), sessionVersion: { increment: 1 }, lastLoginAt: new Date() },
    include: { company: true },
  });
  await consumeLink(link.id);
  await audit(user.id, user.companyId, "password.set", link.purpose === "setup" ? "Account activated" : "Password changed with a reset link");
  await createSession(user);
  redirect(blockedReason(user) ? "/blocked" : homeFor(user.role));
}

export async function changePassword(_: FormState, fd: FormData): Promise<FormState> {
  const me = await requireUser();
  const current = String(fd.get("current") ?? "");
  const pw = String(fd.get("password") ?? "");
  if (!(await checkPassword(me, current))) return fail("Your current password is not right.");
  if (pw.length < MIN_PASSWORD) return fail(`Use at least ${MIN_PASSWORD} characters.`);
  if (pw.length > 200) return fail("That password is too long.");
  if (pw !== String(fd.get("password2") ?? "")) return fail("The two new passwords are not the same.");
  const user = await prisma.user.update({
    where: { id: me.id },
    data: { passwordHash: await hashPassword(pw), sessionVersion: { increment: 1 } },
  });
  await createSession(user); // other devices are signed out, this one stays in
  await audit(me.id, me.companyId, "password.change", "");
  return done("Password changed. Other devices were signed out.");
}

export async function updateProfile(_: FormState, fd: FormData): Promise<FormState> {
  const me = await requireUser();
  const name = text(fd, "name", 100);
  if (name.length < 2) return fail("Enter your name.");
  await prisma.user.update({
    where: { id: me.id },
    data: { name, phone: text(fd, "phone", 40), country: text(fd, "country", 60) },
  });
  refresh();
  return done("Saved.");
}
