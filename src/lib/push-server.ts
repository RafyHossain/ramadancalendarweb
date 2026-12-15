import crypto from "node:crypto";
import * as webpushNs from "web-push";

type WebPushApi = typeof import("web-push");
export function getWebPush(): WebPushApi {
  const mod = webpushNs as unknown as WebPushApi & { default?: WebPushApi };
  return mod.default ?? mod;
}
import { districtBySlug } from "./districts";
import { kvAcquireLock, kvGet, kvReleaseLock, kvSet } from "./kv-store";
import {
  buildDistrictNotification,
  dhakaNow,
  diffDays,
  getRamadanDay,
  withSalamGreeting,
} from "./ramadan";
import { readSiteState } from "./state-server";

const VAPID_KEY = "ramadan:vapid_keys";
const VAPID_FILE = "vapid-keys.json";
const SUBS_KEY = "ramadan:push_subs";
const SUBS_FILE = "push-subscriptions.json";
const SENT_KEY = "ramadan:push_sent";
const SENT_FILE = "push-sent.json";

export interface VapidConfig {
  publicKey: string;
  privateKey: string;
  subject: string;
  cronSecret: string;
}

export interface PushSubscriptionInput {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
}

export interface PushSubscriptionRecord extends PushSubscriptionInput {
  id: string;
  district: string;
  updatedAt: string;
}

export interface PushPayload {
  title: string;
  body: string;
  tag?: string;
  url?: string;
}

export function hashEndpoint(endpoint: string): string {
  return crypto.createHash("sha256").update(endpoint).digest("hex").slice(0, 24);
}

export function isValidPushEndpoint(endpoint: string): boolean {
  if (!endpoint || endpoint.length > 1024) return false;
  try {
    const parsed = new URL(endpoint);
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    if (!host || host === "localhost" || host === "127.0.0.1" || host === "::1") return false;
    return true;
  } catch {
    return false;
  }
}

export function sanitizePushSubscription(raw: unknown): PushSubscriptionInput | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };
  if (typeof obj.endpoint !== "string" || !isValidPushEndpoint(obj.endpoint)) return null;
  const p256dh = typeof obj.keys?.p256dh === "string" ? obj.keys.p256dh.trim() : "";
  const auth = typeof obj.keys?.auth === "string" ? obj.keys.auth.trim() : "";
  if (p256dh.length < 16 || p256dh.length > 512) return null;
  if (auth.length < 8 || auth.length > 256) return null;
  return {
    endpoint: obj.endpoint.trim(),
    keys: { p256dh, auth },
  };
}

export async function getOrCreateVapidConfig(): Promise<VapidConfig> {
  const envPublic = process.env.VAPID_PUBLIC_KEY?.trim() || "";
  const envPrivate = process.env.VAPID_PRIVATE_KEY?.trim() || "";
  const envSubject = process.env.VAPID_SUBJECT?.trim() || "mailto:admin@ramadan.app";
  const envCron = process.env.CRON_SECRET?.trim() || "";

  if (envPublic && envPrivate && envCron) {
    return {
      publicKey: envPublic,
      privateKey: envPrivate,
      subject: envSubject,
      cronSecret: envCron,
    };
  }

  let stored: Partial<VapidConfig> | null = null;
  try {
    stored = await kvGet<Partial<VapidConfig>>(VAPID_KEY, VAPID_FILE);
  } catch {
    stored = null;
  }

  const publicKey = envPublic || stored?.publicKey || "";
  const privateKey = envPrivate || stored?.privateKey || "";
  const subject = envSubject || stored?.subject || "mailto:admin@ramadan.app";
  const cronSecret = envCron || stored?.cronSecret || "";

  if (publicKey && privateKey && cronSecret) {
    return { publicKey, privateKey, subject, cronSecret };
  }

  const generated =
    publicKey && privateKey ? { publicKey, privateKey } : getWebPush().generateVAPIDKeys();
  const next: VapidConfig = {
    publicKey: generated.publicKey,
    privateKey: generated.privateKey,
    subject,
    cronSecret: cronSecret || crypto.randomBytes(24).toString("hex"),
  };
  await kvSet(VAPID_KEY, next, VAPID_FILE);
  return next;
}

export async function listPushSubscriptions(): Promise<PushSubscriptionRecord[]> {
  try {
    const map = await kvGet<Record<string, PushSubscriptionRecord>>(SUBS_KEY, SUBS_FILE);
    if (!map || typeof map !== "object") return [];
    return Object.values(map).filter(
      (item) => item && typeof item.endpoint === "string" && item.keys?.p256dh && item.keys?.auth,
    );
  } catch {
    return [];
  }
}

export function summarizePushSubscriptions(subs: PushSubscriptionRecord[]): {
  subscriberCount: number;
  districtCounts: { slug: string; bn: string; count: number }[];
  lastSubscribedAt: string | null;
} {
  const counts = new Map<string, number>();
  let lastSubscribedAt: string | null = null;
  for (const sub of subs) {
    counts.set(sub.district, (counts.get(sub.district) ?? 0) + 1);
    if (sub.updatedAt && (!lastSubscribedAt || sub.updatedAt > lastSubscribedAt)) {
      lastSubscribedAt = sub.updatedAt;
    }
  }
  const districtCounts = Array.from(counts.entries())
    .map(([slug, count]) => ({
      slug,
      bn: districtBySlug(slug)?.bn ?? slug,
      count,
    }))
    .sort((a, b) => b.count - a.count || a.slug.localeCompare(b.slug));
  return {
    subscriberCount: subs.length,
    districtCounts,
    lastSubscribedAt,
  };
}

export async function upsertPushSubscription(
  rawSub: unknown,
  districtSlug: string,
): Promise<PushSubscriptionRecord> {
  const clean = sanitizePushSubscription(rawSub);
  if (!clean) {
    throw new Error("বৈধ Push Subscription পাওয়া যায়নি।");
  }
  const dist = districtBySlug(districtSlug);
  if (!dist) {
    throw new Error("বৈধ জেলা পাওয়া যায়নি।");
  }
  const existing = await kvGet<Record<string, PushSubscriptionRecord>>(SUBS_KEY, SUBS_FILE);
  const map = existing && typeof existing === "object" ? { ...existing } : {};
  const id = hashEndpoint(clean.endpoint);
  const record: PushSubscriptionRecord = {
    id,
    ...clean,
    district: dist.slug,
    updatedAt: new Date().toISOString(),
  };
  map[id] = record;
  await kvSet(SUBS_KEY, map, SUBS_FILE);
  return record;
}

export async function removePushSubscription(endpoint: string): Promise<boolean> {
  if (!endpoint) return false;
  const existing = await kvGet<Record<string, PushSubscriptionRecord>>(SUBS_KEY, SUBS_FILE);
  if (!existing || typeof existing !== "object") return false;
  const map = { ...existing };
  const id = hashEndpoint(endpoint);
  if (!(id in map)) return false;
  delete map[id];
  await kvSet(SUBS_KEY, map, SUBS_FILE);
  return true;
}

export async function sendPushToRecords(
  records: PushSubscriptionRecord[],
  payload: PushPayload,
  vapid?: VapidConfig,
): Promise<{ sent: number; failed: number; removed: number }> {
  if (records.length === 0) return { sent: 0, failed: 0, removed: 0 };
  const cfg = vapid ?? (await getOrCreateVapidConfig());
  const wp = getWebPush();
  wp.setVapidDetails(cfg.subject, cfg.publicKey, cfg.privateKey);

  const bodyStr = JSON.stringify({
    title: payload.title,
    body: withSalamGreeting(payload.body),
    tag: payload.tag ?? "ramadan-push",
    url: payload.url ?? "/",
  });

  let sent = 0;
  let failed = 0;
  const deadIds: string[] = [];
  const batchSize = 25;

  for (let i = 0; i < records.length; i += batchSize) {
    const chunk = records.slice(i, i + batchSize);
    const results = await Promise.allSettled(
      chunk.map((sub) =>
        wp.sendNotification(
          { endpoint: sub.endpoint, keys: sub.keys },
          bodyStr,
          { TTL: 1800, urgency: "high" },
        ),
      ),
    );
    results.forEach((res, idx) => {
      if (res.status === "fulfilled") {
        sent++;
      } else {
        failed++;
        const statusCode = (res.reason as { statusCode?: number } | undefined)?.statusCode;
        if (statusCode === 404 || statusCode === 410) {
          deadIds.push(chunk[idx].id);
        }
      }
    });
  }

  if (deadIds.length > 0) {
    try {
      const existing = await kvGet<Record<string, PushSubscriptionRecord>>(SUBS_KEY, SUBS_FILE);
      if (existing && typeof existing === "object") {
        const map = { ...existing };
        for (const id of deadIds) delete map[id];
        await kvSet(SUBS_KEY, map, SUBS_FILE);
      }
    } catch {
      // ignore cleanup errors
    }
  }

  return { sent, failed, removed: deadIds.length };
}

export function isCronAuthorized(request: Request, expectedSecret: string): boolean {
  if (!expectedSecret) return false;
  const authHeader = request.headers.get("authorization") || "";
  const bearer = authHeader.toLowerCase().startsWith("bearer ")
    ? authHeader.slice(7).trim()
    : "";
  const headerSecret = request.headers.get("x-cron-secret")?.trim() || "";
  const querySecret = new URL(request.url).searchParams.get("secret")?.trim() || "";
  const candidate = bearer || headerSecret || querySecret;
  if (!candidate) return false;
  const a = Buffer.from(candidate);
  const b = Buffer.from(expectedSecret);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/**
 * মিনিটে-মিনিটে ক্রন রানে যেসব জেলায় প্রি-রিমাইন্ডার, সেহরি শেষ বা ইফতার শুরু হয়েছে সেখানে পুশ পাঠায়।
 */
export async function runScheduledPushCheck(now: Date = new Date()): Promise<{
  ok: boolean;
  sent: number;
  failed: number;
  removed: number;
  skipped?: string;
}> {
  const state = await readSiteState();
  if (!state.push.enabled) {
    return { ok: true, sent: 0, failed: 0, removed: 0, skipped: "disabled" };
  }

  const dh = dhakaNow(now);
  const rawDayIndex = diffDays(state.ramadan.ramadanStart, dh.date) + 1;
  if (rawDayIndex < 1 || rawDayIndex > state.ramadan.ramadanDays) {
    return { ok: true, sent: 0, failed: 0, removed: 0, skipped: "outside-ramadan" };
  }

  const subs = await listPushSubscriptions();
  if (subs.length === 0) {
    return { ok: true, sent: 0, failed: 0, removed: 0, skipped: "no-subscribers" };
  }

  const vapid = await getOrCreateVapidConfig();
  const byDistrict = new Map<string, PushSubscriptionRecord[]>();
  for (const sub of subs) {
    const arr = byDistrict.get(sub.district) ?? [];
    arr.push(sub);
    byDistrict.set(sub.district, arr);
  }

  let totalSent = 0;
  let totalFailed = 0;
  let totalRemoved = 0;
  const lead = state.ramadan.reminderMinutesBefore;
  const districtEntries = Array.from(byDistrict.entries());
  const districtChunkSize = 8;

  for (let i = 0; i < districtEntries.length; i += districtChunkSize) {
    const chunk = districtEntries.slice(i, i + districtChunkSize);
    await Promise.all(
      chunk.map(async ([slug, group]) => {
        const dist = districtBySlug(slug);
        if (!dist) return;
        const day = getRamadanDay(dist, rawDayIndex, state);
        const sehriKeyMin = Math.round(day.sehriEnd);
        const iftarKeyMin = Math.round(day.iftar);
        const triggers: { key: string; min: number; exact?: boolean; payload: PushPayload }[] = [];

        if (state.push.notifyPreReminder && lead > 0) {
          triggers.push({
            key: `${day.date}:${slug}:pre-sehri:${lead}:${sehriKeyMin}`,
            min: day.sehriEnd - lead,
            payload: {
              ...buildDistrictNotification("pre-sehri", dist.bn, day.sehriEnd, lead),
              tag: `ramadan-${day.date}-${slug}-pre-sehri-${sehriKeyMin}`,
              url: `/${slug}`,
            },
          });
          triggers.push({
            key: `${day.date}:${slug}:pre-iftar:${lead}:${iftarKeyMin}`,
            min: day.iftar - lead,
            payload: {
              ...buildDistrictNotification("pre-iftar", dist.bn, day.iftar, lead),
              tag: `ramadan-${day.date}-${slug}-pre-iftar-${iftarKeyMin}`,
              url: `/${slug}`,
            },
          });
        }

        if (state.push.notifyOnSehriEnd) {
          triggers.push({
            key: `${day.date}:${slug}:sehri-end:${sehriKeyMin}`,
            min: day.sehriEnd,
            exact: true,
            payload: {
              ...buildDistrictNotification("sehri-end", dist.bn, day.sehriEnd, lead),
              tag: `ramadan-${day.date}-${slug}-sehri-end-${sehriKeyMin}`,
              url: `/${slug}`,
            },
          });
        }

        if (state.push.notifyOnIftar) {
          triggers.push({
            key: `${day.date}:${slug}:iftar-start:${iftarKeyMin}`,
            min: day.iftar,
            exact: true,
            payload: {
              ...buildDistrictNotification("iftar-start", dist.bn, day.iftar, lead),
              tag: `ramadan-${day.date}-${slug}-iftar-start-${iftarKeyMin}`,
              url: `/${slug}`,
            },
          });
        }

        for (const trig of triggers) {
          const delta = dh.minutes - trig.min;
          // ঠিক সেহরি শেষ বা ইফতার শুরু সময়ের আগে যেন নোটিফিকেশন না যায় (delta >= 0)
          const minDelta = trig.exact ? 0 : -0.25;
          if (delta >= minDelta && delta < 4.5) {
            const lockKey = `ramadan:push_lock:${trig.key}`;
            const acquired = await kvAcquireLock(lockKey, 129600, SENT_FILE);
            if (!acquired) continue;
            const res = await sendPushToRecords(group, trig.payload, vapid);
            if (res.sent === 0 && res.failed > 0 && res.removed < group.length) {
              await kvReleaseLock(lockKey, SENT_FILE);
            }
            totalSent += res.sent;
            totalFailed += res.failed;
            totalRemoved += res.removed;
          }
        }
      }),
    );
  }

  return { ok: true, sent: totalSent, failed: totalFailed, removed: totalRemoved };
}
