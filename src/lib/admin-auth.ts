import crypto from "node:crypto";
import { cookies } from "next/headers";
import { kvGet, kvSet } from "./kv-store";

export const ADMIN_COOKIE_NAME = "ramadan_admin_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // ৭ দিন
const AUTH_KEY = "ramadan:admin_auth";
const AUTH_FILE = "admin-auth.json";

export interface AdminAuthRecord {
  email: string;
  salt: string;
  passwordHash: string;
  sessionSecret: string;
  updatedAt: string;
}

export interface AdminSession {
  authenticated: boolean;
  email?: string;
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function hashPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString("hex");
}

export function verifyPassword(password: string, salt: string, expectedHash: string): boolean {
  const actual = Buffer.from(hashPassword(password, salt), "hex");
  const expected = Buffer.from(expectedHash, "hex");
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

export function signSessionToken(
  email: string,
  secret: string,
  nowMs = Date.now(),
  ttlSeconds = SESSION_TTL_SECONDS,
): string {
  const payload = Buffer.from(
    JSON.stringify({
      email: normalizeEmail(email),
      exp: nowMs + ttlSeconds * 1000,
    }),
  ).toString("base64url");
  const sig = crypto.createHmac("sha256", secret).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

export function verifySessionToken(
  token: string,
  secret: string,
  nowMs = Date.now(),
): { email: string } | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expectedSig = crypto.createHmac("sha256", secret).update(payload).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      email?: string;
      exp?: number;
    };
    if (!parsed.email || typeof parsed.exp !== "number" || parsed.exp < nowMs) {
      return null;
    }
    return { email: parsed.email };
  } catch {
    return null;
  }
}

function getEnvFallbackRecord(): AdminAuthRecord {
  const email = normalizeEmail(process.env.ADMIN_EMAIL ?? "admin@ramadan.app");
  const password = process.env.ADMIN_PASSWORD ?? "Ramadan@2026";
  const salt = crypto
    .createHmac("sha256", "ramadan-salt-v1")
    .update(email)
    .digest("hex")
    .slice(0, 32);
  const sessionSecret =
    process.env.ADMIN_SESSION_SECRET?.trim() ||
    crypto
      .createHmac("sha256", "ramadan-session-v1")
      .update(`${email}:${password}`)
      .digest("hex");

  return {
    email,
    salt,
    passwordHash: hashPassword(password, salt),
    sessionSecret,
    updatedAt: "2026-12-14T00:00:00.000Z",
  };
}

async function readAuthRecord(): Promise<AdminAuthRecord> {
  try {
    const stored = await kvGet<Partial<AdminAuthRecord>>(AUTH_KEY, AUTH_FILE);
    if (stored?.email && stored.salt && stored.passwordHash && stored.sessionSecret) {
      return {
        email: normalizeEmail(stored.email),
        salt: stored.salt,
        passwordHash: stored.passwordHash,
        sessionSecret: stored.sessionSecret,
        updatedAt: stored.updatedAt ?? new Date().toISOString(),
      };
    }
  } catch {
    // DB বা ফাইল না থাকলে এনভায়রনমেন্ট ফলব্যাক ব্যবহার করবে
  }
  return getEnvFallbackRecord();
}

export async function authenticateAdmin(
  email: string,
  password: string,
): Promise<{ ok: boolean; email?: string; token?: string }> {
  const record = await readAuthRecord();
  if (normalizeEmail(email) !== record.email) return { ok: false };
  if (!verifyPassword(password, record.salt, record.passwordHash)) return { ok: false };
  const token = signSessionToken(record.email, record.sessionSecret);
  return { ok: true, email: record.email, token };
}

export async function updateAdminCredentials(
  currentPassword: string,
  nextEmail: string,
  nextPassword?: string,
): Promise<{ ok: boolean; error?: string; email?: string; token?: string }> {
  const record = await readAuthRecord();
  if (!verifyPassword(currentPassword, record.salt, record.passwordHash)) {
    return { ok: false, error: "বর্তমান পাসওয়ার্ড সঠিক নয়।" };
  }
  const cleanEmail = normalizeEmail(nextEmail);
  if (!cleanEmail.includes("@") || cleanEmail.length < 5) {
    return { ok: false, error: "সঠিক ইমেইল দিন।" };
  }
  const usePassword = nextPassword && nextPassword.trim().length > 0;
  if (usePassword && nextPassword.trim().length < 6) {
    return { ok: false, error: "নতুন পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।" };
  }

  const salt = usePassword ? crypto.randomBytes(16).toString("hex") : record.salt;
  const passwordHash = usePassword
    ? hashPassword(nextPassword!.trim(), salt)
    : record.passwordHash;
  const sessionSecret = crypto.randomBytes(32).toString("hex");

  const nextRecord: AdminAuthRecord = {
    email: cleanEmail,
    salt,
    passwordHash,
    sessionSecret,
    updatedAt: new Date().toISOString(),
  };

  try {
    await kvSet(AUTH_KEY, nextRecord, AUTH_FILE);
  } catch (err) {
    const message = err instanceof Error ? err.message : "স্টোরেজে সেভ করা যায়নি।";
    return { ok: false, error: message };
  }

  return {
    ok: true,
    email: cleanEmail,
    token: signSessionToken(cleanEmail, sessionSecret),
  };
}

export async function getAdminSession(): Promise<AdminSession> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(ADMIN_COOKIE_NAME)?.value;
    if (!token) return { authenticated: false };
    const record = await readAuthRecord();
    const verified = verifySessionToken(token, record.sessionSecret);
    if (!verified || verified.email !== record.email) return { authenticated: false };
    return { authenticated: true, email: verified.email };
  } catch {
    return { authenticated: false };
  }
}

export function isHttpsRequest(request?: Request): boolean {
  if (!request) return process.env.VERCEL === "1";
  const proto = request.headers.get("x-forwarded-proto");
  if (proto) return proto.split(",")[0].trim().toLowerCase() === "https";
  return request.url.startsWith("https://");
}

export function sessionCookieOptions(maxAge = SESSION_TTL_SECONDS, secure = false) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure,
    path: "/",
    maxAge,
  };
}
