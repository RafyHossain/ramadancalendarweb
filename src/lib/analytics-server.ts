import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { redisPipeline } from "./kv-store";
import { dhakaNow } from "./ramadan";

export type DailyStat = {
  date: string;
  unique: number;
  total: number;
};

export type MonthlyStat = {
  month: string;
  unique: number;
  total: number;
};

export type AnalyticsSummary = {
  today: DailyStat;
  yesterday: DailyStat;
  thisMonth: MonthlyStat;
  lastMonth: MonthlyStat;
  daily: DailyStat[];
  monthly: MonthlyStat[];
  backend: "redis" | "local";
};

type LocalBucket = {
  total: number;
  visitors: string[];
};

type LocalAnalyticsStore = {
  daily: Record<string, LocalBucket>;
  monthly: Record<string, LocalBucket>;
};

const DATA_DIR = path.join(process.cwd(), "src", "data");
const LOCAL_ANALYTICS_FILE = path.join(DATA_DIR, "analytics.json");

const DAILY_TTL_SECONDS = 60 * 60 * 24 * 65; // 65 days
const MONTHLY_TTL_SECONDS = 60 * 60 * 24 * 400; // ~13 months

export function sanitizeVisitorId(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!/^[a-zA-Z0-9_-]{8,80}$/.test(trimmed)) return null;
  return trimmed;
}

export function isBotUserAgent(ua: string | null | undefined): boolean {
  if (!ua) return false;
  return /bot|crawl|spider|slurp|headless|lighthouse|preview|curl|wget|python-requests/i.test(
    ua,
  );
}

function shiftDateYmd(ymd: string, deltaDays: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

function shiftMonthYm(ym: string, deltaMonths: number): string {
  const [y, m] = ym.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + deltaMonths, 1));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  return `${yy}-${mm}`;
}

function getLocalFilePath(): string {
  return process.env.ANALYTICS_LOCAL_FILE?.trim() || LOCAL_ANALYTICS_FILE;
}

async function readLocalStore(): Promise<LocalAnalyticsStore> {
  try {
    const raw = await readFile(/*turbopackIgnore: true*/ getLocalFilePath(), "utf8");
    const parsed = JSON.parse(raw) as Partial<LocalAnalyticsStore>;
    return {
      daily: parsed.daily && typeof parsed.daily === "object" ? parsed.daily : {},
      monthly:
        parsed.monthly && typeof parsed.monthly === "object" ? parsed.monthly : {},
    };
  } catch {
    return { daily: {}, monthly: {} };
  }
}

async function writeLocalStore(store: LocalAnalyticsStore): Promise<void> {
  const filePath = getLocalFilePath();
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(/*turbopackIgnore: true*/ filePath, JSON.stringify(store), "utf8");
}

function buildFallbackMember(fallbackIpUa?: string): string {
  const secret = process.env.ADMIN_SESSION_SECRET?.trim() || "ramadan-analytics";
  return createHash("sha256")
    .update(`${secret}:${fallbackIpUa || "anonymous"}`)
    .digest("hex")
    .slice(0, 32);
}

export async function recordVisit(params: {
  visitorId?: unknown;
  fallbackIpUa?: string;
  now?: Date;
}): Promise<{ recorded: boolean; date: string; month: string }> {
  const { date } = dhakaNow(params.now);
  const month = date.slice(0, 7);
  const member =
    sanitizeVisitorId(params.visitorId) ??
    buildFallbackMember(params.fallbackIpUa);

  const dailyUniqueKey = `analytics:uv:d:${date}`;
  const dailyTotalKey = `analytics:pv:d:${date}`;
  const monthlyUniqueKey = `analytics:uv:m:${month}`;
  const monthlyTotalKey = `analytics:pv:m:${month}`;

  const redisRes = await redisPipeline([
    ["PFADD", dailyUniqueKey, member],
    ["EXPIRE", dailyUniqueKey, DAILY_TTL_SECONDS],
    ["INCR", dailyTotalKey],
    ["EXPIRE", dailyTotalKey, DAILY_TTL_SECONDS],
    ["PFADD", monthlyUniqueKey, member],
    ["EXPIRE", monthlyUniqueKey, MONTHLY_TTL_SECONDS],
    ["INCR", monthlyTotalKey],
    ["EXPIRE", monthlyTotalKey, MONTHLY_TTL_SECONDS],
  ]);

  if (redisRes !== null) {
    return { recorded: true, date, month };
  }

  if (process.env.VERCEL === "1" && !process.env.ANALYTICS_LOCAL_FILE) {
    return { recorded: false, date, month };
  }

  const store = await readLocalStore();
  const dBucket = store.daily[date] ?? { total: 0, visitors: [] };
  dBucket.total += 1;
  if (!dBucket.visitors.includes(member)) {
    dBucket.visitors.push(member);
  }
  store.daily[date] = dBucket;

  const mBucket = store.monthly[month] ?? { total: 0, visitors: [] };
  mBucket.total += 1;
  if (!mBucket.visitors.includes(member)) {
    mBucket.visitors.push(member);
  }
  store.monthly[month] = mBucket;

  // Prune old local buckets to keep file compact
  const minDay = shiftDateYmd(date, -45);
  for (const k of Object.keys(store.daily)) {
    if (k < minDay) delete store.daily[k];
  }
  const minMonth = shiftMonthYm(month, -13);
  for (const k of Object.keys(store.monthly)) {
    if (k < minMonth) delete store.monthly[k];
  }

  await writeLocalStore(store);
  return { recorded: true, date, month };
}

export async function getAnalyticsSummary(
  now?: Date,
  options?: { days?: number; months?: number },
): Promise<AnalyticsSummary> {
  const daysCount = Math.max(2, Math.min(31, options?.days ?? 14));
  const monthsCount = Math.max(2, Math.min(12, options?.months ?? 6));

  const { date: todayDate } = dhakaNow(now);
  const thisMonth = todayDate.slice(0, 7);

  const dayKeys = Array.from({ length: daysCount }, (_, i) =>
    shiftDateYmd(todayDate, -i),
  );
  const monthKeys = Array.from({ length: monthsCount }, (_, i) =>
    shiftMonthYm(thisMonth, -i),
  );

  const commands: (string | number)[][] = [];
  for (const d of dayKeys) {
    commands.push(["PFCOUNT", `analytics:uv:d:${d}`]);
    commands.push(["GET", `analytics:pv:d:${d}`]);
  }
  for (const m of monthKeys) {
    commands.push(["PFCOUNT", `analytics:uv:m:${m}`]);
    commands.push(["GET", `analytics:pv:m:${m}`]);
  }

  const redisRes = await redisPipeline(commands);

  if (redisRes !== null) {
    let idx = 0;
    const daily: DailyStat[] = dayKeys.map((d) => {
      const unique = Number(redisRes[idx++]) || 0;
      const total = Number(redisRes[idx++]) || 0;
      return { date: d, unique, total };
    });
    const monthly: MonthlyStat[] = monthKeys.map((m) => {
      const unique = Number(redisRes[idx++]) || 0;
      const total = Number(redisRes[idx++]) || 0;
      return { month: m, unique, total };
    });

    return {
      today: daily[0],
      yesterday: daily[1],
      thisMonth: monthly[0],
      lastMonth: monthly[1],
      daily,
      monthly,
      backend: "redis",
    };
  }

  const store = await readLocalStore();
  const daily: DailyStat[] = dayKeys.map((d) => {
    const b = store.daily[d];
    return {
      date: d,
      unique: b ? b.visitors.length : 0,
      total: b ? b.total : 0,
    };
  });
  const monthly: MonthlyStat[] = monthKeys.map((m) => {
    const b = store.monthly[m];
    return {
      month: m,
      unique: b ? b.visitors.length : 0,
      total: b ? b.total : 0,
    };
  });

  return {
    today: daily[0],
    yesterday: daily[1],
    thisMonth: monthly[0],
    lastMonth: monthly[1],
    daily,
    monthly,
    backend: "local",
  };
}
