import { CONFIG } from "./config";
import { districtBySlug, type District } from "./districts";
import { formatTimeBn } from "./format";
import { calculateDayTimes } from "./prayer";
import {
  buildDemoDayTime,
  DEFAULT_SITE_STATE,
  type SiteState,
} from "./site-state";

/** রমজান শুরুর তারিখ (ডিফল্ট স্টেট বা আনুমানিক তারিখ) */
export const ramadanStart: string =
  DEFAULT_SITE_STATE.ramadan.ramadanStart ?? CONFIG.estimatedRamadanStart;

export interface RamadanDay {
  day: number; // ১..৩০
  date: string; // ISO তারিখ (ঢাকা)
  sehriEnd: number; // মিনিট
  iftar: number; // মিনিট
  fajr: number;
  sunrise: number;
  dhuhr: number;
  asr: number;
  maghrib: number;
  isha: number;
  isOfficial: boolean;
  isDemo: boolean;
}

export const parseHHMM = (s: string): number => {
  const [h, m] = s.split(":").map(Number);
  return h * 60 + m;
};

/** ISO তারিখে দিন যোগ/বিয়োগ */
export function addDays(isoDate: string, days: number): string {
  const parts = typeof isoDate === "string" ? isoDate.split("-").map(Number) : [];
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) {
    return CONFIG.estimatedRamadanStart;
  }
  const [y, m, d] = parts;
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  if (Number.isNaN(dt.getTime())) return CONFIG.estimatedRamadanStart;
  return dt.toISOString().slice(0, 10);
}

/** দুই ISO তারিখের দিনের ব্যবধান (b - a) */
export function diffDays(a: string, b: string): number {
  const msA = Date.parse(`${a}T00:00:00Z`);
  const msB = Date.parse(`${b}T00:00:00Z`);
  if (Number.isNaN(msA) || Number.isNaN(msB)) return 0;
  return Math.round((msB - msA) / 86400000);
}

/** কোনো জেলার নির্দিষ্ট রোজার দিনের সময় */
export function getRamadanDay(
  district: District,
  day: number,
  state: SiteState = DEFAULT_SITE_STATE,
): RamadanDay {
  const start = state.ramadan.ramadanStart || ramadanStart;
  const date = addDays(start, day - 1);
  const calc = calculateDayTimes(date, district.lat, district.lon);
  const mode = state.ramadan.mode;
  const method = state.ramadan.scheduleMethod;

  // ১. ঢাকা মূল + জেলার (+/- মিনিট) অফসেট ভিত্তিক মোড
  if (method === "dhaka-offset") {
    const dhaka = districtBySlug("dhaka")!;
    const dhakaOverride = state.times?.dhaka?.[String(day)];
    const dhakaBase = dhakaOverride ?? buildDemoDayTime(dhaka, day, start);
    const offset = state.districtOffsets?.[district.slug] ?? { sehriOffset: 0, iftarOffset: 0 };
    const sehriEnd =
      parseHHMM(dhakaBase.sehri) +
      (district.slug === "dhaka" ? 0 : offset.sehriOffset) +
      state.ramadan.sehriEndOffsetMinutes;
    const iftar =
      parseHHMM(dhakaBase.iftar) +
      (district.slug === "dhaka" ? 0 : offset.iftarOffset) +
      state.ramadan.iftarOffsetMinutes;
    return {
      day,
      date,
      sehriEnd,
      iftar,
      fajr: calc.fajr,
      sunrise: calc.sunrise,
      dhuhr: calc.dhuhr,
      asr: calc.asr,
      maghrib: calc.maghrib,
      isha: calc.isha,
      isOfficial: mode === "official",
      isDemo: mode === "demo",
    };
  }

  // ২. জেলাভিত্তিক আলাদা সূচি মোড
  if (method === "district-wise") {
    const stateOverride = state.times?.[district.slug]?.[String(day)];
    if (stateOverride) {
      return {
        day,
        date,
        sehriEnd: parseHHMM(stateOverride.sehri) + state.ramadan.sehriEndOffsetMinutes,
        iftar: parseHHMM(stateOverride.iftar) + state.ramadan.iftarOffsetMinutes,
        fajr: calc.fajr,
        sunrise: calc.sunrise,
        dhuhr: calc.dhuhr,
        asr: calc.asr,
        maghrib: calc.maghrib,
        isha: calc.isha,
        isOfficial: mode === "official",
        isDemo: mode === "demo",
      };
    }

    if (mode === "demo") {
      const demo = buildDemoDayTime(district, day, start);
      return {
        day,
        date,
        sehriEnd: parseHHMM(demo.sehri) + state.ramadan.sehriEndOffsetMinutes,
        iftar: parseHHMM(demo.iftar) + state.ramadan.iftarOffsetMinutes,
        fajr: calc.fajr,
        sunrise: calc.sunrise,
        dhuhr: calc.dhuhr,
        asr: calc.asr,
        maghrib: calc.maghrib,
        isha: calc.isha,
        isOfficial: false,
        isDemo: true,
      };
    }
  }

  // ৩. স্বয়ংক্রিয় Karachi হিসাব
  return {
    day,
    date,
    sehriEnd: calc.fajr + state.ramadan.sehriEndOffsetMinutes,
    iftar: calc.maghrib + state.ramadan.iftarOffsetMinutes,
    fajr: calc.fajr,
    sunrise: calc.sunrise,
    dhuhr: calc.dhuhr,
    asr: calc.asr,
    maghrib: calc.maghrib,
    isha: calc.isha,
    isOfficial: false,
    isDemo: false,
  };
}

/** পুরো মাসের সূচি (২৯ বা ৩০ দিন) */
export function getSchedule(
  district: District,
  state: SiteState = DEFAULT_SITE_STATE,
): RamadanDay[] {
  const days = state.ramadan.ramadanDays || CONFIG.ramadanDays;
  return Array.from({ length: days }, (_, i) => getRamadanDay(district, i + 1, state));
}

/* ---------- ঢাকার বর্তমান সময় ---------- */

export interface DhakaNow {
  date: string; // ISO তারিখ ঢাকায়
  minutes: number; // মধ্যরাত থেকে মিনিট (ভগ্নাংশসহ)
  epochMs: number;
}

/** বিশ্বের যেখান থেকেই খুলুক, সবসময় বাংলাদেশের সময় */
export function dhakaNow(now: Date = new Date()): DhakaNow {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: CONFIG.timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  const date = `${get("year")}-${String(get("month")).padStart(2, "0")}-${String(get("day")).padStart(2, "0")}`;
  const minutes = get("hour") * 60 + get("minute") + get("second") / 60;
  return { date, minutes, epochMs: now.getTime() };
}

/** ঢাকার তারিখ+মিনিট -> epoch ms */
export function dhakaToEpoch(date: string, minutes: number): number {
  return Date.parse(`${date}T00:00:00Z`) + (minutes - CONFIG.utcOffsetHours * 60) * 60000;
}

/** অ্যাডমিন ডেমো ঘড়ি সিমুলেশন থাকলে ভার্চুয়াল Date ফেরত দেয় */
export function getEffectiveNow(
  state: SiteState = DEFAULT_SITE_STATE,
  realNow: Date = new Date(),
): Date {
  const hasPresetTime = state.demo.clockMode === "preset";
  const hasPresetDay = state.demo.presetDay !== null;
  if (!hasPresetTime && !hasPresetDay) return realNow;

  const dh = dhakaNow(realNow);
  const targetDate = hasPresetDay
    ? addDays(state.ramadan.ramadanStart, state.demo.presetDay! - 1)
    : dh.date;
  const targetMinutes = hasPresetTime
    ? parseHHMM(state.demo.presetTime) + realNow.getSeconds() / 60
    : dh.minutes;

  return new Date(dhakaToEpoch(targetDate, targetMinutes));
}

/* ---------- কাউন্টডাউন অবস্থা ---------- */

export type CountdownPhase =
  | "before-ramadan"
  | "sehri"
  | "iftar"
  | "after-iftar"
  | "after-ramadan";

export interface CountdownState {
  phase: CountdownPhase;
  ramadanDay: number | null;
  label: string;
  targetEpochMs: number;
  progress: number;
  today: RamadanDay | null;
}

export function getCountdown(
  district: District,
  now: Date = new Date(),
  state: SiteState = DEFAULT_SITE_STATE,
): CountdownState {
  const start = state.ramadan.ramadanStart || ramadanStart;
  const totalDays = state.ramadan.ramadanDays || CONFIG.ramadanDays;
  const dh = dhakaNow(now);
  const dayIndex = diffDays(start, dh.date) + 1;

  if (dayIndex < 1) {
    const first = getRamadanDay(district, 1, state);
    const target = dhakaToEpoch(first.date, first.sehriEnd);
    const span = 24 * 3600 * 1000;
    return {
      phase: "before-ramadan",
      ramadanDay: null,
      label: "রোজা শুরু হতে বাকি",
      targetEpochMs: target,
      progress: Math.min(1, Math.max(0, 1 - (target - dh.epochMs) / span)),
      today: first,
    };
  }

  if (dayIndex > totalDays) {
    return {
      phase: "after-ramadan",
      ramadanDay: null,
      label: "ঈদ মোবারক",
      targetEpochMs: dh.epochMs,
      progress: 1,
      today: null,
    };
  }

  const today = getRamadanDay(district, dayIndex, state);
  const sehriTarget = dhakaToEpoch(today.date, today.sehriEnd);
  const iftarTarget = dhakaToEpoch(today.date, today.iftar);

  if (dh.epochMs < sehriTarget) {
    const spanStart =
      dayIndex > 1
        ? dhakaToEpoch(addDays(today.date, -1), getRamadanDay(district, dayIndex - 1, state).iftar)
        : sehriTarget - 12 * 3600 * 1000;
    return {
      phase: "sehri",
      ramadanDay: dayIndex,
      label: "সেহরির সময় শেষ হতে বাকি",
      targetEpochMs: sehriTarget,
      progress: clamp01((dh.epochMs - spanStart) / (sehriTarget - spanStart)),
      today,
    };
  }

  if (dh.epochMs < iftarTarget) {
    return {
      phase: "iftar",
      ramadanDay: dayIndex,
      label: "ইফতারের সময় শুরু হতে বাকি",
      targetEpochMs: iftarTarget,
      progress: clamp01((dh.epochMs - sehriTarget) / (iftarTarget - sehriTarget)),
      today,
    };
  }

  if (dayIndex >= totalDays) {
    return {
      phase: "after-ramadan",
      ramadanDay: dayIndex,
      label: "ঈদ মোবারক",
      targetEpochMs: dh.epochMs,
      progress: 1,
      today,
    };
  }
  const tomorrow = getRamadanDay(district, dayIndex + 1, state);
  const target = dhakaToEpoch(tomorrow.date, tomorrow.sehriEnd);
  const spanStart = dhakaToEpoch(today.date, today.iftar);
  return {
    phase: "after-iftar",
    ramadanDay: dayIndex + 1,
    label: "সেহরির সময় শেষ হতে বাকি",
    targetEpochMs: target,
    progress: clamp01((dh.epochMs - spanStart) / (target - spanStart)),
    today: tomorrow,
  };
}

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/* ---------- রোজার অগ্রগতি ---------- */

export interface ProgressState {
  completed: number;
  remaining: number;
  todayDay: number | null;
  todayIftarPassed: boolean;
}

export function getProgress(
  district: District,
  now: Date = new Date(),
  state: SiteState = DEFAULT_SITE_STATE,
): ProgressState {
  const start = state.ramadan.ramadanStart || ramadanStart;
  const totalDays = state.ramadan.ramadanDays || CONFIG.ramadanDays;
  const dh = dhakaNow(now);
  const dayIndex = diffDays(start, dh.date) + 1;
  if (dayIndex < 1) {
    return { completed: 0, remaining: totalDays, todayDay: null, todayIftarPassed: false };
  }
  if (dayIndex > totalDays) {
    return { completed: totalDays, remaining: 0, todayDay: null, todayIftarPassed: true };
  }
  const today = getRamadanDay(district, dayIndex, state);
  const passed = dh.minutes >= today.iftar;
  const completed = dayIndex - 1 + (passed ? 1 : 0);
  return {
    completed,
    remaining: totalDays - completed,
    todayDay: dayIndex,
    todayIftarPassed: passed,
  };
}

/* ---------- আকাশের ধরন ---------- */

export type SkyPhase = "dawn" | "day" | "sunset" | "night";

export const SKY_CYCLE_DURATION_MS = 30_000;

/**
 * ৩০ সেকেন্ডের সকাল -> রাত -> সকাল আকাশ চক্রের ভার্চুয়াল মিনিট (0..1440)।
 */
export function getSkyCycleMinutes(nowMs: number, sunriseMinutes: number): number {
  const frac =
    (((nowMs % SKY_CYCLE_DURATION_MS) + SKY_CYCLE_DURATION_MS) % SKY_CYCLE_DURATION_MS) /
    SKY_CYCLE_DURATION_MS;
  const startMin = sunriseMinutes - 25;
  return (((startMin + frac * 1440) % 1440) + 1440) % 1440;
}

export function getSkyPhaseForMinutes(
  minutes: number,
  t: { fajr: number; sunrise: number; maghrib: number },
): SkyPhase {
  if (minutes < t.fajr - 20) return "night";
  if (minutes < t.sunrise + 45) return "dawn";
  if (minutes < t.maghrib - 60) return "day";
  if (minutes < t.maghrib + 35) return "sunset";
  return "night";
}

/** ঢাকার সময় অনুযায়ী আকাশ: ভোর / দিন / সূর্যাস্ত / রাত */
export function getSkyPhase(
  district: District,
  now: Date = new Date(),
  state: SiteState = DEFAULT_SITE_STATE,
): SkyPhase {
  if (state.demo.skyOverride && state.demo.skyOverride !== "auto") {
    return state.demo.skyOverride;
  }
  const dh = dhakaNow(now);
  const t = calculateDayTimes(dh.date, district.lat, district.lon);
  return getSkyPhaseForMinutes(dh.minutes, t);
}

export type DistrictAlertKind = "pre-sehri" | "pre-iftar" | "sehri-end" | "iftar-start";

/** প্রতিটি নোটিফিকেশন যেন 'আসসালামু আলাইকুম' দিয়ে শুরু হয় */
export function withSalamGreeting(text: string): string {
  const clean = text.trim();
  if (!clean) return "আসসালামু আলাইকুম।";
  if (/^(আসসালামু\s*আলাইকুম|assalamualaikum)/i.test(clean)) return clean;
  return `আসসালামু আলাইকুম। ${clean}`;
}

/** জেলা অনুযায়ী সেহরি ও ইফতারের প্রি-রিমাইন্ডার এবং মূল সময়ের নোটিফিকেশন বার্তা */
export function buildDistrictNotification(
  kind: DistrictAlertKind,
  districtBn: string,
  timeMinutes: number,
  leadMinutes = 10,
): { title: string; body: string } {
  const t = formatTimeBn(timeMinutes);
  if (kind === "pre-iftar") {
    return {
      title: `ইফতারের সতর্কতা · ${districtBn} জেলা`,
      body: withSalamGreeting(
        `${districtBn} জেলার ইফতার শুরু হতে ${leadMinutes} মিনিট বাকি (সময় ${t})।`,
      ),
    };
  }
  if (kind === "iftar-start") {
    return {
      title: `ইফতার শুরু হয়েছে · ${districtBn} জেলা`,
      body: withSalamGreeting(`${districtBn} জেলার ইফতার শুরু হয়েছে · সময় ${t}`),
    };
  }
  if (kind === "pre-sehri") {
    return {
      title: `সেহরির সতর্কতা · ${districtBn} জেলা`,
      body: withSalamGreeting(
        `${districtBn} জেলার সেহরির সময় শেষ হতে বাকি ${leadMinutes} মিনিট (সময় ${t})।`,
      ),
    };
  }
  return {
    title: `সেহরির সময় শেষ হয়েছে · ${districtBn} জেলা`,
    body: withSalamGreeting(`${districtBn} জেলার সেহরির সময় শেষ হয়েছে · সময় ${t}`),
  };
}
