import { CONFIG } from "./config";
import { DISTRICTS, districtBySlug, type District } from "./districts";
import { OFFICIAL_BARISHAL_DIVISION_TIMES } from "./official-barishal-division";
import { OFFICIAL_CHATTOGRAM_DIVISION_TIMES } from "./official-chattogram-division";
import { OFFICIAL_DHAKA_DIVISION_TIMES } from "./official-dhaka-division";
import { OFFICIAL_KHULNA_DIVISION_TIMES } from "./official-khulna-division";
import { OFFICIAL_MYMENSINGH_DIVISION_TIMES } from "./official-mymensingh-division";
import { OFFICIAL_RAJSHAHI_DIVISION_TIMES } from "./official-rajshahi-division";
import { OFFICIAL_RANGPUR_DIVISION_TIMES } from "./official-rangpur-division";
import { OFFICIAL_SYLHET_DIVISION_TIMES } from "./official-sylhet-division";
import { calculateDayTimes } from "./prayer";

export type TimeMode = "demo" | "calculated" | "official";
export type ScheduleMethod = "dhaka-offset" | "district-wise" | "calculated";
export type ClockMode = "live" | "preset";
export type SkyOverride = "auto" | "dawn" | "day" | "sunset" | "night";
export type AppTheme = "emerald" | "royal" | "midnight" | "obsidian" | "aurora" | "rosewood";

export const APP_THEMES: {
  id: AppTheme;
  label: string;
  primary: string;
  accent: string;
  cardBgTop: string;
  cardBgMid: string;
  cardBgBottom: string;
  cardText: string;
}[] = [
  {
    id: "emerald",
    label: "Emerald Mint",
    primary: "#0e7a5f",
    accent: "#5eead4",
    cardBgTop: "#07231d",
    cardBgMid: "#0b2e2a",
    cardBgBottom: "#11473a",
    cardText: "#f4f7f6",
  },
  {
    id: "royal",
    label: "Ocean Cyan",
    primary: "#0f766e",
    accent: "#7dd3fc",
    cardBgTop: "#061b22",
    cardBgMid: "#0b2931",
    cardBgBottom: "#12404b",
    cardText: "#f2f7fa",
  },
  {
    id: "midnight",
    label: "Midnight",
    primary: "#2563eb",
    accent: "#c4b5fd",
    cardBgTop: "#070d1c",
    cardBgMid: "#0f172a",
    cardBgBottom: "#162547",
    cardText: "#eef2ff",
  },
  {
    id: "obsidian",
    label: "Obsidian",
    primary: "#14b8a6",
    accent: "#99f6e4",
    cardBgTop: "#05070a",
    cardBgMid: "#0b1017",
    cardBgBottom: "#131c26",
    cardText: "#f3f4f6",
  },
  {
    id: "aurora",
    label: "Aurora",
    primary: "#06b6d4",
    accent: "#67e8f9",
    cardBgTop: "#0b0a1a",
    cardBgMid: "#131129",
    cardBgBottom: "#1d1a3d",
    cardText: "#f0f9ff",
  },
  {
    id: "rosewood",
    label: "Rose Velvet",
    primary: "#db2777",
    accent: "#f9a8d4",
    cardBgTop: "#140911",
    cardBgMid: "#1f0e1a",
    cardBgBottom: "#2f1727",
    cardText: "#fdf2f8",
  },
];

export const SKY_MODES: {
  id: SkyOverride;
  label: string;
  hint: string;
  gradient: string;
}[] = [
  {
    id: "auto",
    label: "স্বয়ংক্রিয়",
    hint: "সময় অনুযায়ী নিজে বদলাবে",
    gradient: "linear-gradient(135deg, #0ea5e9, #10b981, #0f172a)",
  },
  {
    id: "dawn",
    label: "ভোর",
    hint: "ফজর ও সূর্যোদয়ের আকাশ",
    gradient: "linear-gradient(135deg, #432844, #d9777b)",
  },
  {
    id: "day",
    label: "দিন",
    hint: "উজ্জ্বল দিনের আকাশ ও সূর্য",
    gradient: "linear-gradient(135deg, #0b4a5e, #38bdf8)",
  },
  {
    id: "sunset",
    label: "সূর্যাস্ত",
    hint: "গোধূলি ও অস্তগামী সূর্য",
    gradient: "linear-gradient(135deg, #2d142c, #c85c32)",
  },
  {
    id: "night",
    label: "রাত",
    hint: "তারার আকাশ ও বাঁকা চাঁদ",
    gradient: "linear-gradient(135deg, #061816, #102a43)",
  },
];

export interface DistrictDayTime {
  sehri: string; // "HH:MM"
  iftar: string; // "HH:MM"
}

export interface DistrictOffset {
  sehriOffset: number; // ঢাকার তুলনায় +/- মিনিট
  iftarOffset: number; // ঢাকার তুলনায় +/- মিনিট
}

export interface SiteState {
  updatedAt: string;
  officialDhakaDiv2027Applied?: boolean;
  officialKhulnaDiv2027Applied?: boolean;
  officialChattogramDiv2027Applied?: boolean;
  officialBarishalDiv2027Applied?: boolean;
  officialMymensinghDiv2027Applied?: boolean;
  officialRajshahiDiv2027Applied?: boolean;
  officialRangpurDiv2027Applied?: boolean;
  officialSylhetDiv2027Applied?: boolean;
  branding: {
    appName: string;
    appNameBn: string;
    subtitle: string;
    developer: string;
    noticeEnabled: boolean;
    noticeText: string;
    sourceEnabled: boolean;
    sourceText: string;
    disclaimerEnabled: boolean;
    disclaimerText: string;
    cardQrUrl: string;
  };
  ramadan: {
    mode: TimeMode;
    scheduleMethod: ScheduleMethod;
    ramadanStart: string; // YYYY-MM-DD
    ramadanDays: 29 | 30;
    sehriEndOffsetMinutes: number;
    iftarOffsetMinutes: number;
    reminderMinutesBefore: number;
  };
  demo: {
    clockMode: ClockMode;
    presetTime: string; // HH:MM
    presetDay: number | null; // 1..ramadanDays or null
    skyOverride: SkyOverride;
  };
  features: {
    showMap: boolean;
    showSchedule: boolean;
    showProgress: boolean;
    showCards: boolean;
    showPrayerTimes: boolean;
    showDuas: boolean;
    showReminder: boolean;
    skyAnimation: boolean;
    skyCycleAnimation: boolean;
    mapIftarWaveAnimation: boolean;
    theme: AppTheme;
  };
  push: {
    enabled: boolean;
    notifyPreReminder: boolean;
    notifyOnSehriEnd: boolean;
    notifyOnIftar: boolean;
  };
  duas: {
    sehriArabic: string;
    sehriPronunciation: string;
    sehriMeaning: string;
    iftarArabic: string;
    iftarPronunciation: string;
    iftarMeaning: string;
  };
  /** ঢাকা-ভিত্তিক মোডে প্রতিটি জেলার (+/- মিনিট) অফসেট */
  districtOffsets: Record<string, DistrictOffset>;
  /** জেলা slug -> দিন ("1".."30") -> সেহরি/ইফতার */
  times: Record<string, Record<string, DistrictDayTime>>;
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const HHMM_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export function isValidIsoDate(value: string): boolean {
  if (!ISO_DATE_RE.test(value)) return false;
  const parsed = Date.parse(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed);
}

export function isValidHHMM(value: string): boolean {
  return HHMM_RE.test(value);
}

export function minutesToHHMM(minutes: number): string {
  const total = ((Math.round(minutes) % 1440) + 1440) % 1440;
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function addIsoDays(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

/**
 * ঢাকার সাথে তুলনা করে প্রতিটি জেলার স্বাভাবিক +/- মিনিট অফসেট তৈরি করে।
 */
export function buildDefaultDistrictOffsets(
  ramadanStart = "2026-12-10",
): Record<string, DistrictOffset> {
  const dhaka = districtBySlug("dhaka")!;
  const dhakaCalc = calculateDayTimes(ramadanStart, dhaka.lat, dhaka.lon);
  const offsets: Record<string, DistrictOffset> = {};
  for (const d of DISTRICTS) {
    if (d.slug === "dhaka") {
      offsets[d.slug] = { sehriOffset: 0, iftarOffset: 0 };
      continue;
    }
    const calc = calculateDayTimes(ramadanStart, d.lat, d.lon);
    offsets[d.slug] = {
      sehriOffset: Math.round(calc.fajr - dhakaCalc.fajr),
      iftarOffset: Math.round(calc.maghrib - dhakaCalc.maghrib),
    };
  }
  return offsets;
}

/**
 * একটি জেলার নির্দিষ্ট দিনের ডেমো সময় তৈরি করে।
 */
export function buildDemoDayTime(
  district: District,
  day: number,
  ramadanStart: string,
  baseSehriMin = 5 * 60 + 14,
  baseIftarMin = 17 * 60 + 48,
): DistrictDayTime {
  const date = addIsoDays(ramadanStart, day - 1);
  const dhakaCalc = calculateDayTimes(date, 23.81, 90.41);
  const distCalc = calculateDayTimes(date, district.lat, district.lon);
  const dayShiftSehri = -(day - 1) * 0.7;
  const dayShiftIftar = (day - 1) * 0.55;
  const sehriDelta = distCalc.fajr - dhakaCalc.fajr;
  const iftarDelta = distCalc.maghrib - dhakaCalc.maghrib;
  return {
    sehri: minutesToHHMM(baseSehriMin + dayShiftSehri + sehriDelta),
    iftar: minutesToHHMM(baseIftarMin + dayShiftIftar + iftarDelta),
  };
}

export function generateDhakaDemoSchedule(
  ramadanStart: string,
  ramadanDays: 29 | 30 = 30,
  baseSehri = "05:14",
  baseIftar = "17:48",
): Record<string, DistrictDayTime> {
  const [sh, sm] = (isValidHHMM(baseSehri) ? baseSehri : "05:14").split(":").map(Number);
  const [ih, im] = (isValidHHMM(baseIftar) ? baseIftar : "17:48").split(":").map(Number);
  const dhaka = districtBySlug("dhaka")!;
  const daysMap: Record<string, DistrictDayTime> = {};
  for (let day = 1; day <= ramadanDays; day++) {
    daysMap[String(day)] = buildDemoDayTime(dhaka, day, ramadanStart, sh * 60 + sm, ih * 60 + im);
  }
  return daysMap;
}

export function generateDemoScheduleForAllDistricts(
  ramadanStart: string,
  ramadanDays: 29 | 30 = 30,
  baseSehri = "05:14",
  baseIftar = "17:48",
): Record<string, Record<string, DistrictDayTime>> {
  const [sh, sm] = (isValidHHMM(baseSehri) ? baseSehri : "05:14").split(":").map(Number);
  const [ih, im] = (isValidHHMM(baseIftar) ? baseIftar : "17:48").split(":").map(Number);
  const baseSehriMin = sh * 60 + sm;
  const baseIftarMin = ih * 60 + im;
  const result: Record<string, Record<string, DistrictDayTime>> = {};
  for (const d of DISTRICTS) {
    const daysMap: Record<string, DistrictDayTime> = {};
    for (let day = 1; day <= ramadanDays; day++) {
      daysMap[String(day)] = buildDemoDayTime(d, day, ramadanStart, baseSehriMin, baseIftarMin);
    }
    result[d.slug] = daysMap;
  }
  return result;
}

export function generateCalculatedScheduleForAllDistricts(
  ramadanStart = "2027-02-09",
  ramadanDays: 29 | 30 = 30,
): Record<string, Record<string, DistrictDayTime>> {
  const result: Record<string, Record<string, DistrictDayTime>> = {};
  for (const d of DISTRICTS) {
    const daysMap: Record<string, DistrictDayTime> = {};
    const official =
      ramadanStart === "2027-02-09"
        ? OFFICIAL_DHAKA_DIVISION_TIMES[d.slug] ??
          OFFICIAL_KHULNA_DIVISION_TIMES[d.slug] ??
          OFFICIAL_CHATTOGRAM_DIVISION_TIMES[d.slug] ??
          OFFICIAL_BARISHAL_DIVISION_TIMES[d.slug] ??
          OFFICIAL_MYMENSINGH_DIVISION_TIMES[d.slug] ??
          OFFICIAL_RAJSHAHI_DIVISION_TIMES[d.slug] ??
          OFFICIAL_RANGPUR_DIVISION_TIMES[d.slug] ??
          OFFICIAL_SYLHET_DIVISION_TIMES[d.slug]
        : undefined;
    for (let day = 1; day <= ramadanDays; day++) {
      const offDay = official?.[String(day)];
      if (offDay) {
        daysMap[String(day)] = { ...offDay };
      } else {
        const date = addIsoDays(ramadanStart, day - 1);
        const calc = calculateDayTimes(date, d.lat, d.lon);
        daysMap[String(day)] = {
          sehri: minutesToHHMM(calc.sehriEnd),
          iftar: minutesToHHMM(calc.iftar),
        };
      }
    }
    result[d.slug] = daysMap;
  }
  return result;
}

export const DEFAULT_SITE_STATE: SiteState = {
  updatedAt: "2026-12-14T00:00:00.000Z",
  officialDhakaDiv2027Applied: true,
  officialKhulnaDiv2027Applied: true,
  officialChattogramDiv2027Applied: true,
  officialBarishalDiv2027Applied: true,
  officialMymensinghDiv2027Applied: true,
  officialRajshahiDiv2027Applied: true,
  officialRangpurDiv2027Applied: true,
  officialSylhetDiv2027Applied: true,
  branding: {
    appName: CONFIG.appName,
    appNameBn: CONFIG.appNameBn,
    subtitle: "বাংলাদেশ · ৬৪ জেলা",
    developer: CONFIG.developer,
    noticeEnabled: false,
    noticeText: "",
    sourceEnabled: true,
    sourceText: "ইসলামিক ফাউন্ডেশন বাংলাদেশ",
    disclaimerEnabled: true,
    disclaimerText:
      "রোজা শুরু হওয়ার তারিখ চাঁদ দেখার ওপর নির্ভরশীল — এটি সম্ভাব্য তারিখ ও সময়সূচি। ইসলামিক ফাউন্ডেশন বাংলাদেশ চূড়ান্ত সময়সূচি প্রকাশ করলে তা আপডেট করা হবে।",
    cardQrUrl: "",
  },
  ramadan: {
    mode: "official",
    scheduleMethod: "district-wise",
    ramadanStart: "2027-02-09",
    ramadanDays: 30,
    sehriEndOffsetMinutes: CONFIG.sehriEndOffsetMinutes,
    iftarOffsetMinutes: CONFIG.iftarOffsetMinutes,
    reminderMinutesBefore: 10,
  },
  demo: {
    clockMode: "live",
    presetTime: "17:15",
    presetDay: null,
    skyOverride: "auto",
  },
  features: {
    showMap: true,
    showSchedule: true,
    showProgress: true,
    showCards: true,
    showPrayerTimes: false,
    showDuas: true,
    showReminder: true,
    skyAnimation: true,
    skyCycleAnimation: false,
    mapIftarWaveAnimation: true,
    theme: "emerald",
  },
  push: {
    enabled: true,
    notifyPreReminder: true,
    notifyOnSehriEnd: true,
    notifyOnIftar: true,
  },
  duas: {
    sehriArabic:
      "نَوَيْتُ أَنْ أَصُومَ غَدًا مِنْ شَهْرِ رَمَضَانَ الْمُبَارَكِ فَرْضًا لَكَ يَا اللَّهُ فَتَقَبَّلْ مِنِّي إِنَّكَ أَنْتَ السَّمِيعُ الْعَلِيمُ",
    sehriPronunciation:
      "নাওয়াইতু আন আসুমা গাদাম মিন শাহরি রমাদানাল মুবারাকি ফারদাল্লাকা ইয়া আল্লাহু ফাতাকাব্বাল মিন্নি ইন্নাকা আনতাস সামিউল আলিম।",
    sehriMeaning:
      "হে আল্লাহ! আমি আগামীকাল পবিত্র রমজানের ফরজ রোজা রাখার নিয়ত করলাম; আমার পক্ষ থেকে কবুল করুন, নিশ্চয় আপনি সর্বশ্রোতা ও সর্বজ্ঞ।",
    iftarArabic: "اللَّهُمَّ لَكَ صُمْتُ وَعَلَى رِزْقِكَ أَفْطَرْتُ",
    iftarPronunciation: "আল্লাহুম্মা লাকা সুমতু ওয়া আলা রিযকিকা আফতারতু।",
    iftarMeaning: "হে আল্লাহ! আমি আপনারই সন্তুষ্টির জন্য রোজা রেখেছি এবং আপনারই দেওয়া রিজিক দিয়ে ইফতার করছি।",
  },
  districtOffsets: buildDefaultDistrictOffsets("2027-02-09"),
  times: generateCalculatedScheduleForAllDistricts("2027-02-09", 30),
};

/**
 * যেকোনো আংশিক/পুরনো JSON ইনপুটকে নিরাপদ ও সম্পূর্ণ SiteState-এ রূপান্তর করে।
 */
export function sanitizeSiteState(input: unknown): SiteState {
  const raw = (typeof input === "object" && input !== null ? input : {}) as Partial<SiteState>;
  const def = DEFAULT_SITE_STATE;

  const brandingRaw = (raw.branding ?? {}) as Partial<SiteState["branding"]>;
  const ramadanRaw = (raw.ramadan ?? {}) as Partial<SiteState["ramadan"]>;
  const demoRaw = (raw.demo ?? {}) as Partial<SiteState["demo"]>;
  const featuresRaw = (raw.features ?? {}) as Partial<SiteState["features"]>;
  const pushRaw = (raw.push ?? {}) as Partial<SiteState["push"]>;
  const duasRaw = (raw.duas ?? {}) as Partial<SiteState["duas"]>;

  const mode: TimeMode =
    ramadanRaw.mode === "demo" || ramadanRaw.mode === "calculated" || ramadanRaw.mode === "official"
      ? ramadanRaw.mode
      : def.ramadan.mode;

  const scheduleMethod: ScheduleMethod =
    ramadanRaw.scheduleMethod === "dhaka-offset" ||
    ramadanRaw.scheduleMethod === "district-wise" ||
    ramadanRaw.scheduleMethod === "calculated"
      ? ramadanRaw.scheduleMethod
      : mode === "calculated"
        ? "calculated"
        : def.ramadan.scheduleMethod;

  const ramadanDays: 29 | 30 = ramadanRaw.ramadanDays === 29 ? 29 : 30;

  const ramadanStart =
    typeof ramadanRaw.ramadanStart === "string" && isValidIsoDate(ramadanRaw.ramadanStart)
      ? ramadanRaw.ramadanStart
      : def.ramadan.ramadanStart;

  const clampNum = (v: unknown, min: number, max: number, fallback: number) =>
    typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : fallback;

  const presetDay =
    typeof demoRaw.presetDay === "number" &&
    Number.isInteger(demoRaw.presetDay) &&
    demoRaw.presetDay >= 1 &&
    demoRaw.presetDay <= ramadanDays
      ? demoRaw.presetDay
      : null;

  const skyOverride: SkyOverride =
    demoRaw.skyOverride === "auto" ||
    demoRaw.skyOverride === "dawn" ||
    demoRaw.skyOverride === "day" ||
    demoRaw.skyOverride === "sunset" ||
    demoRaw.skyOverride === "night"
      ? demoRaw.skyOverride
      : def.demo.skyOverride;

  const validThemes = new Set<AppTheme>(APP_THEMES.map((t) => t.id));
  const theme: AppTheme =
    typeof featuresRaw.theme === "string" && validThemes.has(featuresRaw.theme as AppTheme)
      ? (featuresRaw.theme as AppTheme)
      : def.features.theme;

  const defaultOffsets = buildDefaultDistrictOffsets(ramadanStart);
  const cleanOffsets: Record<string, DistrictOffset> = {};
  const rawOffsets = (raw.districtOffsets ?? {}) as Record<string, Partial<DistrictOffset>>;
  for (const d of DISTRICTS) {
    const o = rawOffsets[d.slug];
    const fb = defaultOffsets[d.slug] ?? { sehriOffset: 0, iftarOffset: 0 };
    cleanOffsets[d.slug] =
      d.slug === "dhaka"
        ? { sehriOffset: 0, iftarOffset: 0 }
        : {
            sehriOffset: clampNum(o?.sehriOffset, -60, 60, fb.sehriOffset),
            iftarOffset: clampNum(o?.iftarOffset, -60, 60, fb.iftarOffset),
          };
  }

  const cleanTimes: Record<string, Record<string, DistrictDayTime>> = {};
  if (raw.times && typeof raw.times === "object") {
    for (const [slug, days] of Object.entries(raw.times)) {
      if (!districtBySlug(slug) || !days || typeof days !== "object") continue;
      const cleanDays: Record<string, DistrictDayTime> = {};
      for (const [dayKey, entry] of Object.entries(days)) {
        const dayNum = Number(dayKey);
        if (!Number.isInteger(dayNum) || dayNum < 1 || dayNum > 30) continue;
        if (entry && typeof entry.sehri === "string" && typeof entry.iftar === "string") {
          if (isValidHHMM(entry.sehri) && isValidHHMM(entry.iftar)) {
            cleanDays[String(dayNum)] = { sehri: entry.sehri, iftar: entry.iftar };
          }
        }
      }
      if (Object.keys(cleanDays).length > 0) {
        cleanTimes[slug] = cleanDays;
      }
    }
  }
  if (!cleanTimes.dhaka) {
    cleanTimes.dhaka = generateDhakaDemoSchedule(ramadanStart, ramadanDays);
  }

  const cleanStr = (v: unknown, fallback: string, maxLen = 280) =>
    typeof v === "string" ? v.trim().slice(0, maxLen) : fallback;

  return {
    updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : new Date().toISOString(),
    branding: {
      appName: cleanStr(brandingRaw.appName, def.branding.appName, 60) || def.branding.appName,
      appNameBn: cleanStr(brandingRaw.appNameBn, def.branding.appNameBn, 60) || def.branding.appNameBn,
      subtitle: cleanStr(brandingRaw.subtitle, def.branding.subtitle, 80),
      developer: cleanStr(brandingRaw.developer, def.branding.developer, 50) || def.branding.developer,
      noticeEnabled:
        typeof brandingRaw.noticeEnabled === "boolean"
          ? brandingRaw.noticeEnabled
          : def.branding.noticeEnabled,
      noticeText: cleanStr(brandingRaw.noticeText, def.branding.noticeText, 180),
      sourceEnabled:
        typeof brandingRaw.sourceEnabled === "boolean"
          ? brandingRaw.sourceEnabled
          : def.branding.sourceEnabled,
      sourceText: cleanStr(brandingRaw.sourceText, def.branding.sourceText, 120),
      disclaimerEnabled:
        typeof brandingRaw.disclaimerEnabled === "boolean"
          ? brandingRaw.disclaimerEnabled
          : def.branding.disclaimerEnabled,
      disclaimerText: cleanStr(brandingRaw.disclaimerText, def.branding.disclaimerText, 240),
      cardQrUrl: cleanStr(brandingRaw.cardQrUrl, def.branding.cardQrUrl, 300),
    },
    ramadan: {
      mode,
      scheduleMethod,
      ramadanStart,
      ramadanDays,
      sehriEndOffsetMinutes: clampNum(
        ramadanRaw.sehriEndOffsetMinutes,
        -30,
        30,
        def.ramadan.sehriEndOffsetMinutes,
      ),
      iftarOffsetMinutes: clampNum(
        ramadanRaw.iftarOffsetMinutes,
        -30,
        30,
        def.ramadan.iftarOffsetMinutes,
      ),
      reminderMinutesBefore: clampNum(
        ramadanRaw.reminderMinutesBefore,
        1,
        60,
        def.ramadan.reminderMinutesBefore,
      ),
    },
    demo: {
      clockMode: demoRaw.clockMode === "preset" ? "preset" : "live",
      presetTime:
        typeof demoRaw.presetTime === "string" && isValidHHMM(demoRaw.presetTime)
          ? demoRaw.presetTime
          : def.demo.presetTime,
      presetDay,
      skyOverride,
    },
    features: {
      showMap: typeof featuresRaw.showMap === "boolean" ? featuresRaw.showMap : def.features.showMap,
      showSchedule:
        typeof featuresRaw.showSchedule === "boolean"
          ? featuresRaw.showSchedule
          : def.features.showSchedule,
      showProgress:
        typeof featuresRaw.showProgress === "boolean"
          ? featuresRaw.showProgress
          : def.features.showProgress,
      showCards:
        typeof featuresRaw.showCards === "boolean" ? featuresRaw.showCards : def.features.showCards,
      showPrayerTimes:
        typeof featuresRaw.showPrayerTimes === "boolean"
          ? featuresRaw.showPrayerTimes
          : def.features.showPrayerTimes,
      showDuas:
        typeof featuresRaw.showDuas === "boolean" ? featuresRaw.showDuas : def.features.showDuas,
      showReminder:
        typeof featuresRaw.showReminder === "boolean"
          ? featuresRaw.showReminder
          : def.features.showReminder,
      skyAnimation:
        typeof featuresRaw.skyAnimation === "boolean"
          ? featuresRaw.skyAnimation
          : def.features.skyAnimation,
      skyCycleAnimation:
        typeof featuresRaw.skyCycleAnimation === "boolean"
          ? featuresRaw.skyCycleAnimation
          : def.features.skyCycleAnimation,
      mapIftarWaveAnimation:
        typeof featuresRaw.mapIftarWaveAnimation === "boolean"
          ? featuresRaw.mapIftarWaveAnimation
          : def.features.mapIftarWaveAnimation,
      theme,
    },
    push: {
      enabled: typeof pushRaw.enabled === "boolean" ? pushRaw.enabled : def.push.enabled,
      notifyPreReminder:
        typeof pushRaw.notifyPreReminder === "boolean"
          ? pushRaw.notifyPreReminder
          : def.push.notifyPreReminder,
      notifyOnSehriEnd:
        typeof pushRaw.notifyOnSehriEnd === "boolean"
          ? pushRaw.notifyOnSehriEnd
          : def.push.notifyOnSehriEnd,
      notifyOnIftar:
        typeof pushRaw.notifyOnIftar === "boolean"
          ? pushRaw.notifyOnIftar
          : def.push.notifyOnIftar,
    },
    duas: {
      sehriArabic: cleanStr(duasRaw.sehriArabic, def.duas.sehriArabic, 400),
      sehriPronunciation: cleanStr(duasRaw.sehriPronunciation, def.duas.sehriPronunciation, 400),
      sehriMeaning: cleanStr(duasRaw.sehriMeaning, def.duas.sehriMeaning, 400),
      iftarArabic: cleanStr(duasRaw.iftarArabic, def.duas.iftarArabic, 400),
      iftarPronunciation: cleanStr(duasRaw.iftarPronunciation, def.duas.iftarPronunciation, 400),
      iftarMeaning: cleanStr(duasRaw.iftarMeaning, def.duas.iftarMeaning, 400),
    },
    districtOffsets: cleanOffsets,
    times: cleanTimes,
    ...(typeof raw.officialDhakaDiv2027Applied === "boolean"
      ? { officialDhakaDiv2027Applied: raw.officialDhakaDiv2027Applied }
      : {}),
    ...(typeof raw.officialKhulnaDiv2027Applied === "boolean"
      ? { officialKhulnaDiv2027Applied: raw.officialKhulnaDiv2027Applied }
      : {}),
    ...(typeof raw.officialChattogramDiv2027Applied === "boolean"
      ? { officialChattogramDiv2027Applied: raw.officialChattogramDiv2027Applied }
      : {}),
    ...(typeof raw.officialBarishalDiv2027Applied === "boolean"
      ? { officialBarishalDiv2027Applied: raw.officialBarishalDiv2027Applied }
      : {}),
    ...(typeof raw.officialMymensinghDiv2027Applied === "boolean"
      ? { officialMymensinghDiv2027Applied: raw.officialMymensinghDiv2027Applied }
      : {}),
    ...(typeof raw.officialRajshahiDiv2027Applied === "boolean"
      ? { officialRajshahiDiv2027Applied: raw.officialRajshahiDiv2027Applied }
      : {}),
    ...(typeof raw.officialRangpurDiv2027Applied === "boolean"
      ? { officialRangpurDiv2027Applied: raw.officialRangpurDiv2027Applied }
      : {}),
    ...(typeof raw.officialSylhetDiv2027Applied === "boolean"
      ? { officialSylhetDiv2027Applied: raw.officialSylhetDiv2027Applied }
      : {}),
  };
}
