// Server-side accounts: passwords, the session cookie, access checks and
// one-time links. Every page and action calls requireUser(); it re-reads the
// person and their company from the database, so a suspension, an expired
// membership or a password change takes effect on the next click.
import "server-only";
import { cache } from "react";
import { createHash, randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { SESSION_COOKIE, SESSION_DAYS, readSession, signSession } from "@/lib/session";
import { todayJapan } from "@/lib/format";
import type { Company, Role, User } from "@/generated/prisma/client";

export type CurrentUser = User & { company: Company | null };

export const MIN_PASSWORD = 8;

export const hashPassword = (pw: string) => bcrypt.hash(pw, 11);
export const verifyPassword = (pw: string, hash: string) => bcrypt.compare(pw, hash);

// A real hash of a random password, so unknown emails take as long as known ones.
let dummyHash: Promise<string> | null = null;
export async function checkPassword(user: { passwordHash: string | null } | null, pw: string) {
  dummyHash ??= bcrypt.hash(randomBytes(16).toString("hex"), 11);
  const ok = await verifyPassword(pw, user?.passwordHash || (await dummyHash));
  return Boolean(user?.passwordHash) && ok;
}

export async function createSession(user: Pick<User, "id" | "sessionVersion">) {
  const token = await signSession({ uid: user.id, v: user.sessionVersion });
  const store = await cookies();
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: (process.env.SITE_URL || "").startsWith("https://"),
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * SESSION_DAYS,
  });
}

export async function destroySession() {
  const store = await cookies();
  store.delete(SESSION_COOKIE);
}

/** Why a signed-in person can't use the platform right now (null = all good). */
export function blockedReason(u: CurrentUser): string | null {
  if (!u.active) return "Your account is paused.";
  if (u.role !== "superadmin") {
    if (!u.company) return "Your account is not linked to a company.";
    if (!u.company.active) return `${u.company.name}'s access to the platform is paused.`;
  }
  if (u.role === "member" && u.accessUntil && u.accessUntil.toISOString().slice(0, 10) < todayJapan()) {
    return "Your membership has ended.";
  }
  return null;
}

/** The signed-in person, or null. Cached for the length of one request. */
export const currentUser = cache(async (): Promise<CurrentUser | null> => {
  const store = await cookies();
  const claims = await readSession(store.get(SESSION_COOKIE)?.value);
  if (!claims) return null;
  const user = await prisma.user.findUnique({ where: { id: claims.uid }, include: { company: true } });
  if (!user || user.sessionVersion !== claims.v || !user.passwordHash) return null;
  return user;
});

/** Home page for each role. */
export function homeFor(role: Role) {
  return role === "superadmin" ? "/admin" : role === "dealer" ? "/dealer" : "/auctions";
}

/**
 * The signed-in person with access, or a redirect: to /login when signed out,
 * to /blocked when their access is paused or over, and to their own home when
 * the page is for another role.
 */
export async function requireUser(roles?: Role[]): Promise<CurrentUser> {
  const user = await currentUser();
  if (!user) redirect("/login");
  if (blockedReason(user)) redirect("/blocked");
  if (roles && !roles.includes(user.role)) redirect(homeFor(user.role));
  return user;
}

// ── One-time links (first password, new password) ──────────────────────────

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

export type TokenPurpose = "setup" | "reset";

/** Makes a new link for a person; any older unused link of theirs stops working. */
export async function createAuthLink(userId: number, purpose: TokenPurpose): Promise<string> {
  const raw = randomBytes(32).toString("base64url");
  const days = purpose === "setup" ? 14 : 3;
  await prisma.$transaction([
    prisma.authToken.deleteMany({ where: { userId, usedAt: null } }),
    prisma.authToken.create({
      data: { userId, purpose, tokenHash: sha256(raw), expiresAt: new Date(Date.now() + days * 86400_000) },
    }),
  ]);
  return `${siteUrl()}/set-password?token=${raw}`;
}

/** The person a link belongs to, if the link is still valid. */
export async function findLink(raw: string) {
  if (!raw || raw.length > 100) return null;
  const t = await prisma.authToken.findUnique({ where: { tokenHash: sha256(raw) }, include: { user: true } });
  if (!t || t.usedAt || t.expiresAt < new Date()) return null;
  return t;
}

export async function consumeLink(id: number) {
  await prisma.authToken.update({ where: { id }, data: { usedAt: new Date() } });
}

export function siteUrl() {
  return (process.env.SITE_URL || "http://localhost:3000").replace(/\/+$/, "");
}

// ── Sign-in rate limit ─────────────────────────────────────────────────────

const WINDOW_MS = 15 * 60_000;

export async function tooManyAttempts(keys: { key: string; limit: number }[]) {
  const since = new Date(Date.now() - WINDOW_MS);
  for (const { key, limit } of keys) {
    const n = await prisma.loginAttempt.count({ where: { key, createdAt: { gt: since } } });
    if (n >= limit) return true;
  }
  return false;
}

export async function recordFailure(keys: string[]) {
  await prisma.loginAttempt.createMany({ data: keys.map((key) => ({ key })) });
  if (Math.random() < 0.05) {
    await prisma.loginAttempt.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - 86400_000) } } });
  }
}

export async function clearFailures(key: string) {
  await prisma.loginAttempt.deleteMany({ where: { key } });
}
