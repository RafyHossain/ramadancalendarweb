import { promises as fs } from "node:fs";
import path from "node:path";

export type StorageBackend = "upstash-redis" | "supabase" | "local-file" | "memory-readonly";

export interface StorageStatus {
  backend: StorageBackend;
  label: string;
  persistent: boolean;
  isVercelWithoutDb: boolean;
}

function getRedisConfig(): { url: string; token: string } | null {
  const url =
    process.env.KV_REST_API_URL?.trim() ||
    process.env.UPSTASH_REDIS_REST_URL?.trim() ||
    "";
  const token =
    process.env.KV_REST_API_TOKEN?.trim() ||
    process.env.UPSTASH_REDIS_REST_TOKEN?.trim() ||
    "";
  if (url && token) return { url: url.replace(/\/+$/, ""), token };
  return null;
}

export async function redisPipeline(
  commands: (string | number)[][],
): Promise<unknown[] | null> {
  const redis = getRedisConfig();
  if (!redis || commands.length === 0) return null;
  const res = await fetch(`${redis.url}/pipeline`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${redis.token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(commands),
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(`Redis pipeline failed: ${res.status}`);
  }
  const data = (await res.json()) as Array<{ result?: unknown; error?: string }>;
  return data.map((entry) => {
    if (entry.error) {
      throw new Error(`Redis command error: ${entry.error}`);
    }
    return entry.result ?? null;
  });
}

function getSupabaseConfig(): { url: string; key: string } | null {
  const url = process.env.SUPABASE_URL?.trim() || process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || "";
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || "";
  if (url && key) return { url: url.replace(/\/+$/, ""), key };
  return null;
}

export function getStorageStatus(): StorageStatus {
  if (getRedisConfig()) {
    return {
      backend: "upstash-redis",
      label: "Vercel KV / Upstash Redis (Cloud)",
      persistent: true,
      isVercelWithoutDb: false,
    };
  }
  if (getSupabaseConfig()) {
    return {
      backend: "supabase",
      label: "Supabase Postgres (Cloud)",
      persistent: true,
      isVercelWithoutDb: false,
    };
  }
  const onVercel = process.env.VERCEL === "1";
  return {
    backend: onVercel ? "memory-readonly" : "local-file",
    label: onVercel ? "Vercel (DB সংযুক্ত নয়)" : "লোকাল ফাইল স্টোরেজ (Dev)",
    persistent: !onVercel,
    isVercelWithoutDb: onVercel,
  };
}

/**
 * কী-ভ্যালু আকারে JSON ডেটা পড়ে (Upstash Redis / Vercel KV -> Supabase -> Local File)।
 */
export async function kvGet<T>(key: string, localFilename: string): Promise<T | null> {
  const redis = getRedisConfig();
  if (redis) {
    const res = await fetch(redis.url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${redis.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(["GET", key]),
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`Redis GET failed: ${res.status}`);
    const body = (await res.json()) as { result: string | null };
    if (!body.result) return null;
    return JSON.parse(body.result) as T;
  }

  const supa = getSupabaseConfig();
  if (supa) {
    const res = await fetch(
      `${supa.url}/rest/v1/app_kv?key=eq.${encodeURIComponent(key)}&select=value`,
      {
        headers: {
          apikey: supa.key,
          Authorization: `Bearer ${supa.key}`,
        },
        cache: "no-store",
      },
    );
    if (!res.ok) throw new Error(`Supabase GET failed: ${res.status}`);
    const rows = (await res.json()) as { value: T }[];
    return rows[0]?.value ?? null;
  }

  const filePath = path.join(process.cwd(), "src", "data", localFilename);
  try {
    const raw = await fs.readFile(filePath, "utf8");
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

/**
 * কী-ভ্যালু আকারে JSON ডেটা সরাসরি সেভ করে।
 */
export async function kvSet<T>(key: string, value: T, localFilename: string): Promise<void> {
  const redis = getRedisConfig();
  if (redis) {
    const res = await fetch(redis.url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${redis.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(["SET", key, JSON.stringify(value)]),
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`Redis SET failed: ${res.status}`);
    return;
  }

  const supa = getSupabaseConfig();
  if (supa) {
    const res = await fetch(`${supa.url}/rest/v1/app_kv`, {
      method: "POST",
      headers: {
        apikey: supa.key,
        Authorization: `Bearer ${supa.key}`,
        "Content-Type": "application/json",
        Prefer: "resolution=merge-duplicates",
      },
      body: JSON.stringify({
        key,
        value,
        updated_at: new Date().toISOString(),
      }),
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`Supabase SET failed: ${res.status}`);
    return;
  }

  if (process.env.VERCEL === "1") {
    throw new Error(
      "Vercel-এ সরাসরি সেভ করতে Storage থেকে Upstash Redis / Vercel KV যোগ করুন।",
    );
  }

  const filePath = path.join(process.cwd(), "src", "data", localFilename);
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(value, null, 2), "utf8");
  await fs.rename(tmp, filePath);
}

const localLockCache = new Set<string>();

/**
 * অ্যাটমিক ডেলিভারি লক: কী আগে না থাকলে সেট করে true দেয়, থাকলে false (ডুপ্লিকেট রোধে)।
 */
export async function kvAcquireLock(
  key: string,
  ttlSeconds: number,
  localFilename: string,
): Promise<boolean> {
  const redis = getRedisConfig();
  if (redis) {
    const res = await fetch(redis.url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${redis.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(["SET", key, String(Date.now()), "EX", String(ttlSeconds), "NX"]),
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`Redis LOCK failed: ${res.status}`);
    const body = (await res.json()) as { result: string | null };
    return body.result === "OK";
  }

  if (localLockCache.has(key)) return false;
  localLockCache.add(key);

  const existing = (await kvGet<Record<string, number>>(key, localFilename).catch(() => null)) ?? {};
  const now = Date.now();
  if (existing[key] && now - existing[key] < ttlSeconds * 1000) {
    return false;
  }
  const cutoff = now - ttlSeconds * 1000;
  for (const [k, ts] of Object.entries(existing)) {
    if (ts < cutoff) delete existing[k];
  }
  existing[key] = now;
  await kvSet(key, existing, localFilename).catch(() => {});
  return true;
}

export async function kvReleaseLock(
  key: string,
  localFilename: string,
): Promise<void> {
  const redis = getRedisConfig();
  if (redis) {
    await fetch(redis.url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${redis.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(["DEL", key]),
      cache: "no-store",
    }).catch(() => {});
    return;
  }

  localLockCache.delete(key);
  const existing = (await kvGet<Record<string, number>>(key, localFilename).catch(() => null)) ?? {};
  if (key in existing) {
    delete existing[key];
    await kvSet(key, existing, localFilename).catch(() => {});
  }
}
