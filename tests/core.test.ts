import { test } from "node:test";
import assert from "node:assert/strict";
import { DISTRICTS, DIVISIONS, districtsOfDivision, searchDistricts, districtBySlug, findNearestDistrict } from "../src/lib/districts";
import { calculateDayTimes } from "../src/lib/prayer";
import { getSchedule, getCountdown, getProgress, ramadanStart, dhakaToEpoch, getEffectiveNow, dhakaNow, getRamadanDay, getSkyPhase, getSkyCycleMinutes, getSkyPhaseForMinutes, SKY_CYCLE_DURATION_MS, buildDistrictNotification, withSalamGreeting, addDays, diffDays } from "../src/lib/ramadan";
import { bn, formatTimeBn, formatDateBn, formatCountdownBn, formatRemainingBn, formatRamadanDayBn, EN_WEEKDAYS } from "../src/lib/format";
import { APP_THEMES, SKY_MODES, DEFAULT_SITE_STATE, generateDemoScheduleForAllDistricts, sanitizeSiteState } from "../src/lib/site-state";
import { hashPassword, verifyPassword, signSessionToken, verifySessionToken, isHttpsRequest } from "../src/lib/admin-auth";
import { CONFIG } from "../src/lib/config";
import { getMapDayStatus, isDistrictLit, getEastToWestWaveX, IFTAR_WAVE_DURATION_MS } from "../src/components/DistrictMap";
import { getScheduleDayStatus, orderScheduleTodayFirst } from "../src/components/ScheduleView";
import { getCardSourceLabel } from "../src/components/CardsView";
import { arcPosition } from "../src/components/Sky";
import QRCode from "qrcode";
import { getStorageStatus, kvAcquireLock, kvReleaseLock } from "../src/lib/kv-store";
import { OFFICIAL_BARISHAL_DIVISION_TIMES } from "../src/lib/official-barishal-division";
import { OFFICIAL_CHATTOGRAM_DIVISION_TIMES } from "../src/lib/official-chattogram-division";
import { OFFICIAL_DHAKA_DIVISION_TIMES } from "../src/lib/official-dhaka-division";
import { OFFICIAL_KHULNA_DIVISION_TIMES } from "../src/lib/official-khulna-division";
import { OFFICIAL_MYMENSINGH_DIVISION_TIMES } from "../src/lib/official-mymensingh-division";
import { OFFICIAL_RAJSHAHI_DIVISION_TIMES } from "../src/lib/official-rajshahi-division";
import { OFFICIAL_RANGPUR_DIVISION_TIMES } from "../src/lib/official-rangpur-division";
import { OFFICIAL_SYLHET_DIVISION_TIMES } from "../src/lib/official-sylhet-division";
import { getWebPush, isCronAuthorized, isValidPushEndpoint, sanitizePushSubscription, summarizePushSubscriptions } from "../src/lib/push-server";
import { sanitizeVisitorId, isBotUserAgent, recordVisit, getAnalyticsSummary } from "../src/lib/analytics-server";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

test("৬৪টি জেলা, ৮টি বিভাগ", () => {
  assert.equal(DISTRICTS.length, 64);
  assert.equal(DIVISIONS.length, 8);
  assert.equal(new Set(DISTRICTS.map((d) => d.slug)).size, 64);
  const total = DIVISIONS.reduce((n, d) => n + districtsOfDivision(d.slug).length, 0);
  assert.equal(total, 64);
});

test("সার্চ: বাংলা, ইংরেজি, পুরনো বানান", () => {
  assert.equal(searchDistricts("সিলেট")[0]?.slug, "sylhet");
  assert.equal(searchDistricts("Sylhet")[0]?.slug, "sylhet");
  assert.equal(searchDistricts("Chittagong")[0]?.slug, "chattogram");
  assert.equal(searchDistricts("Jessore")[0]?.slug, "jashore");
  assert.equal(searchDistricts("Comilla")[0]?.slug, "cumilla");
});

test("ঢাকার সময় হিসাব যুক্তিসংগত (ফেব্রুয়ারি ২০২৭)", () => {
  const t = calculateDayTimes("2027-02-09", 23.81, 90.41);
  // ফজর ভোর ৫টার আশপাশে, মাগরিব সন্ধ্যা ৫:৪০–৬:১০
  assert.ok(t.fajr > 4.5 * 60 && t.fajr < 6 * 60, `fajr=${t.fajr}`);
  assert.ok(t.maghrib > 17.5 * 60 && t.maghrib < 18.5 * 60, `maghrib=${t.maghrib}`);
  assert.ok(t.fajr < t.sunrise && t.sunrise < t.dhuhr && t.dhuhr < t.asr && t.asr < t.maghrib && t.maghrib < t.isha);
});

test("পূর্বের জেলায় ইফতার আগে (সিলেট < রাজশাহী)", () => {
  const sylhet = calculateDayTimes("2027-02-09", 24.9, 91.87);
  const rajshahi = calculateDayTimes("2027-02-09", 24.37, 88.6);
  assert.ok(sylhet.maghrib < rajshahi.maghrib);
});

test("৩০ দিনের সূচি তৈরি হয়", () => {
  const dhaka = districtBySlug("dhaka")!;
  const schedule = getSchedule(dhaka);
  assert.equal(schedule.length, 30);
  assert.equal(schedule[0].date, ramadanStart);
  for (const day of schedule) assert.ok(day.sehriEnd < day.iftar);
});

test("কাউন্টডাউন ধাপ বদলায়: সেহরি -> ইফতার -> পরের সেহরি", () => {
  const dhaka = districtBySlug("dhaka")!;
  const day1 = getSchedule(dhaka)[0];
  const at = (minutes: number) => new Date(dhakaToEpoch(day1.date, minutes));
  const beforeRamadan = getCountdown(dhaka, new Date("2027-01-01T06:00:00Z"));
  assert.equal(beforeRamadan.phase, "before-ramadan");
  assert.equal(beforeRamadan.label, "রোজা শুরু হতে বাকি");
  const sehri = getCountdown(dhaka, at(day1.sehriEnd - 30));
  const iftarEarly = getCountdown(dhaka, at(day1.sehriEnd + 10));
  const iftarLate = getCountdown(dhaka, at(day1.iftar - 10));
  const afterIftar = getCountdown(dhaka, at(day1.iftar + 30));
  assert.equal(sehri.phase, "sehri");
  assert.equal(sehri.label, "সেহরির সময় শেষ হতে বাকি");
  assert.equal(iftarEarly.phase, "iftar");
  assert.equal(iftarEarly.label, "ইফতারের সময় শুরু হতে বাকি");
  assert.ok(1 - iftarEarly.progress > 1 - iftarLate.progress);
  assert.equal(afterIftar.phase, "after-iftar");
  assert.equal(afterIftar.label, "সেহরির সময় শেষ হতে বাকি");
  assert.equal(afterIftar.ramadanDay, 2);
  assert.equal(afterIftar.today?.day, 2);
});

test("অগ্রগতি: ইফতারের পর রোজা সম্পন্ন", () => {
  const dhaka = districtBySlug("dhaka")!;
  const day5 = getSchedule(dhaka)[4];
  const before = getProgress(dhaka, new Date(dhakaToEpoch(day5.date, day5.iftar - 10)));
  const after = getProgress(dhaka, new Date(dhakaToEpoch(day5.date, day5.iftar + 10)));
  assert.equal(before.completed, 4);
  assert.equal(after.completed, 5);
  assert.equal(after.remaining, 25);
});

test("ইংরেজি সংখ্যা, তারিখ ও সময় ফরম্যাট", () => {
  assert.equal(bn(2027), "2027");
  assert.equal(formatTimeBn(5 * 60 + 19), "5:19 AM");
  assert.equal(formatTimeBn(17 * 60 + 52), "5:52 PM");
  assert.equal(formatCountdownBn(4 * 3600 + 42 * 60 + 46), "04:42:46");
  assert.equal(formatRemainingBn(2 * 3600 + 15 * 60), "2 ঘণ্টা 15 মিনিট");
  const fiveDaysSec = 5 * 86400 + 4 * 3600 + 12 * 60 + 30;
  assert.equal(formatCountdownBn(fiveDaysSec), "5 দিন · 04:12:30");
  assert.equal(formatRemainingBn(fiveDaysSec), "5 দিন 4 ঘণ্টা 12 মিনিট 30 সেকেন্ড");
  const oneMonthFiveDaysSec = 35 * 86400 + 4 * 3600 + 12 * 60 + 30;
  assert.equal(formatCountdownBn(oneMonthFiveDaysSec), "1 মাস 5 দিন · 04:12:30");
  assert.equal(formatRemainingBn(oneMonthFiveDaysSec), "1 মাস 5 দিন 4 ঘণ্টা 12 মিনিট 30 সেকেন্ড");
  assert.equal(formatDateBn("2027-02-09"), "9 February 2027");
  assert.equal(formatDateBn("2027-02-09", false), "9 Feb");
  assert.equal(EN_WEEKDAYS[2], "Tuesday");
  assert.equal(formatRamadanDayBn(1), "1st রোজা");
  assert.equal(formatRamadanDayBn(2), "2nd রোজা");
  assert.equal(formatRamadanDayBn(3), "3rd রোজা");
  assert.equal(formatRamadanDayBn(4), "4th রোজা");
  assert.equal(formatRamadanDayBn(5), "5th রোজা");
  assert.equal(formatRamadanDayBn(11), "11th রোজা");
  assert.equal(formatRamadanDayBn(21), "21st রোজা");
  assert.equal(formatRamadanDayBn(22), "22nd রোজা");
  assert.equal(formatRamadanDayBn(23), "23rd রোজা");
  assert.equal(formatRamadanDayBn(30), "30th রোজা");
});

test("GPS নিকটতম জেলা নির্ণয়", () => {
  assert.equal(findNearestDistrict(24.89, 91.86).slug, "sylhet");
  assert.equal(findNearestDistrict(22.35, 91.78).slug, "chattogram");
});

test("অ্যাডমিন স্টেট স্যানিটাইজ ও ডেমো সূচি জেনারেটর", () => {
  const clean = sanitizeSiteState({
    ramadan: { mode: "demo", ramadanStart: "bad-date", ramadanDays: 29 },
    times: {
      dhaka: { "1": { sehri: "05:14", iftar: "17:48" }, "99": { sehri: "05:00", iftar: "18:00" } },
      invalid_slug: { "1": { sehri: "05:00", iftar: "18:00" } },
    },
  });
  assert.equal(clean.ramadan.ramadanStart, DEFAULT_SITE_STATE.ramadan.ramadanStart);
  assert.equal(clean.ramadan.ramadanDays, 29);
  assert.deepEqual(clean.times.dhaka["1"], { sehri: "05:14", iftar: "17:48" });
  assert.equal(clean.times.dhaka["99"], undefined);
  assert.equal(clean.times.invalid_slug, undefined);

  const allDemo = generateDemoScheduleForAllDistricts("2026-12-10", 30, "05:14", "17:48");
  assert.equal(Object.keys(allDemo).length, 64);
  assert.equal(Object.keys(allDemo.dhaka).length, 30);
});

test("ডেমো ঘড়ি সিমুলেশন", () => {
  const state = sanitizeSiteState({
    ...DEFAULT_SITE_STATE,
    ramadan: { ...DEFAULT_SITE_STATE.ramadan, ramadanStart: "2026-12-10" },
    demo: { clockMode: "preset", presetTime: "17:38", presetDay: 5, skyOverride: "sunset" },
  });
  const simulated = getEffectiveNow(state, new Date("2026-12-14T06:00:00Z"));
  const dh = dhakaNow(simulated);
  assert.equal(dh.date, "2026-12-14");
  assert.ok(Math.floor(dh.minutes) === 17 * 60 + 38);
});

test("ঢাকা-বেসড (+/- মিনিট) ও জেলাভিত্তিক সময় মোড", () => {
  const dhaka = districtBySlug("dhaka")!;
  const sylhet = districtBySlug("sylhet")!;
  const rajshahi = districtBySlug("rajshahi")!;

  const dhakaOffsetState = sanitizeSiteState({
    ...DEFAULT_SITE_STATE,
    ramadan: { ...DEFAULT_SITE_STATE.ramadan, scheduleMethod: "dhaka-offset" },
    districtOffsets: {
      ...DEFAULT_SITE_STATE.districtOffsets,
      sylhet: { sehriOffset: -6, iftarOffset: -7 },
      rajshahi: { sehriOffset: 7, iftarOffset: 6 },
    },
    times: {
      dhaka: { "1": { sehri: "05:14", iftar: "17:48" } },
    },
  });

  const dDay = getRamadanDay(dhaka, 1, dhakaOffsetState);
  const sDay = getRamadanDay(sylhet, 1, dhakaOffsetState);
  const rDay = getRamadanDay(rajshahi, 1, dhakaOffsetState);
  assert.equal(sDay.sehriEnd, dDay.sehriEnd - 6);
  assert.equal(sDay.iftar, dDay.iftar - 7);
  assert.equal(rDay.sehriEnd, dDay.sehriEnd + 7);
  assert.equal(rDay.iftar, dDay.iftar + 6);

  const districtWiseState = sanitizeSiteState({
    ...DEFAULT_SITE_STATE,
    ramadan: { ...DEFAULT_SITE_STATE.ramadan, scheduleMethod: "district-wise" },
    times: {
      dhaka: { "1": { sehri: "05:14", iftar: "17:48" } },
      sylhet: { "1": { sehri: "05:01", iftar: "17:35" } },
    },
  });
  const sCustom = getRamadanDay(sylhet, 1, districtWiseState);
  assert.equal(sCustom.sehriEnd, 5 * 60 + 1);
  assert.equal(sCustom.iftar, 17 * 60 + 35);
});

test("অ্যাডমিন পাসওয়ার্ড হ্যাশিং ও সেশন টোকেন যাচাই", () => {
  const salt = "0123456789abcdef";
  const hash = hashPassword("Ramadan@2026", salt);
  assert.equal(verifyPassword("Ramadan@2026", salt, hash), true);
  assert.equal(verifyPassword("wrong-pass", salt, hash), false);

  const secret = "test-session-secret";
  const now = 1_700_000_000_000;
  const token = signSessionToken("Admin@Ramadan.app", secret, now, 3600);
  assert.deepEqual(verifySessionToken(token, secret, now + 1000), { email: "admin@ramadan.app" });
  assert.equal(verifySessionToken(token, secret, now + 3_700_000), null);
  assert.equal(verifySessionToken(`${token}tampered`, secret, now + 1000), null);
});

test("স্টোরেজ স্ট্যাটাস ডিটেকশন (Local vs Vercel KV)", () => {
  const prevUrl = process.env.KV_REST_API_URL;
  const prevTok = process.env.KV_REST_API_TOKEN;
  const prevVercel = process.env.VERCEL;
  try {
    delete process.env.KV_REST_API_URL;
    delete process.env.KV_REST_API_TOKEN;
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    delete process.env.VERCEL;
    assert.equal(getStorageStatus().backend, "local-file");

    process.env.VERCEL = "1";
    assert.equal(getStorageStatus().isVercelWithoutDb, true);

    process.env.KV_REST_API_URL = "https://example.upstash.io";
    process.env.KV_REST_API_TOKEN = "test-token";
    assert.equal(getStorageStatus().backend, "upstash-redis");
    assert.equal(getStorageStatus().persistent, true);
  } finally {
    if (prevUrl === undefined) delete process.env.KV_REST_API_URL;
    else process.env.KV_REST_API_URL = prevUrl;
    if (prevTok === undefined) delete process.env.KV_REST_API_TOKEN;
    else process.env.KV_REST_API_TOKEN = prevTok;
    if (prevVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = prevVercel;
  }
});

test("কুকি HTTPS ডিটেকশন ও siteUrl বৈধতা", () => {
  assert.doesNotThrow(() => new URL(CONFIG.siteUrl));
  assert.equal(isHttpsRequest(new Request("http://localhost:3000/api/admin/login")), false);
  assert.equal(isHttpsRequest(new Request("https://example.vercel.app/api/admin/login")), true);
  assert.equal(
    isHttpsRequest(
      new Request("http://internal/api/admin/login", {
        headers: { "x-forwarded-proto": "https" },
      }),
    ),
    true,
  );
});

test("ম্যাপে ইফতারে জ্বলে ও সেহরি শেষে নিভে যায়", () => {
  const sehriEnd = 5 * 60 + 14; // ০৫:১৪
  const iftar = 17 * 60 + 48; // ১৭:৪৮
  assert.equal(isDistrictLit(sehriEnd, iftar, 4 * 60 + 50), true);
  assert.equal(isDistrictLit(sehriEnd, iftar, 5 * 60 + 14), false);
  assert.equal(isDistrictLit(sehriEnd, iftar, 14 * 60), false);
  assert.equal(isDistrictLit(sehriEnd, iftar, 17 * 60 + 48), true);
  assert.equal(isDistrictLit(sehriEnd, iftar, 23 * 60 + 30), true);
  assert.equal(getMapDayStatus("2027-02-02", 30, "2026-12-14").isActive, false);
  assert.equal(getMapDayStatus("2027-02-02", 30, "2027-02-02").isActive, true);
  assert.equal(getMapDayStatus("2027-02-02", 30, "2027-03-05").isActive, false);
});

test("সব ৬টি আধুনিক থিম স্যানিটাইজ হয়", () => {
  assert.equal(APP_THEMES.length, 6);
  for (const t of APP_THEMES) {
    const s = sanitizeSiteState({ features: { theme: t.id } });
    assert.equal(s.features.theme, t.id);
  }
  const invalid = sanitizeSiteState({ features: { theme: "unknown" } });
  assert.equal(invalid.features.theme, "emerald");
});

test("সূচিতে আজকের দিন সবার উপরে ও সম্পন্ন/বাকি আলাদা হয়", () => {
  const dhaka = districtBySlug("dhaka")!;
  const schedule = getSchedule(dhaka);
  // ধরা যাক আজ ৫ম রোজা, সময় দুপুর ২টা (ইফতারের আগে)
  const ordered = orderScheduleTodayFirst(schedule, 5, 14 * 60);
  assert.equal(ordered[0].day, 5); // আজ সবার উপরে
  assert.equal(ordered[1].day, 6); // এরপর বাকি দিনগুলো
  assert.equal(ordered[ordered.length - 1].day, 4); // ১-৪ সম্পন্ন নিচে
  assert.equal(getScheduleDayStatus(schedule[3], 5, 14 * 60), "done");
  assert.equal(getScheduleDayStatus(schedule[4], 5, 14 * 60), "today");
  assert.equal(getScheduleDayStatus(schedule[4], 5, 19 * 60), "today-done");
  assert.equal(getScheduleDayStatus(schedule[5], 5, 14 * 60), "upcoming");
});

test("কার্ড QR কোড এবং cardQrUrl স্টেট", () => {
  const qr = QRCode.create("https://example.com/?view=cards", { errorCorrectionLevel: "M" });
  assert.ok(qr.modules.size >= 21);
  const s = sanitizeSiteState({
    branding: {
      cardQrUrl: "https://ramadan.example.com/?view=cards",
      sourceEnabled: false,
      disclaimerEnabled: true,
    },
  });
  assert.equal(s.branding.cardQrUrl, "https://ramadan.example.com/?view=cards");
  assert.equal(s.branding.sourceEnabled, false);
  assert.equal(s.branding.disclaimerEnabled, true);
});

test("আকাশের মোড: স্বয়ংক্রিয় ও প্রতিটি স্থায়ী মোড স্যানিটাইজ ও প্রয়োগ হয়", () => {
  const dhaka = districtBySlug("dhaka")!;
  const noonUtc = new Date("2027-02-15T06:00:00Z"); // ঢাকা দুপুর ১২:০০
  const midnightUtc = new Date("2027-02-15T18:00:00Z"); // ঢাকা রাত ১২:০০

  assert.equal(SKY_MODES.length, 5);
  assert.equal(getSkyPhase(dhaka, noonUtc, sanitizeSiteState({ demo: { skyOverride: "auto" } })), "day");
  assert.equal(getSkyPhase(dhaka, midnightUtc, sanitizeSiteState({ demo: { skyOverride: "auto" } })), "night");

  for (const mode of ["dawn", "day", "sunset", "night"] as const) {
    const locked = sanitizeSiteState({ demo: { skyOverride: mode } });
    assert.equal(locked.demo.skyOverride, mode);
    assert.equal(getSkyPhase(dhaka, noonUtc, locked), mode);
    assert.equal(getSkyPhase(dhaka, midnightUtc, locked), mode);
  }
});

test("সূর্য ও চাঁদ হেডারের নিচ দিয়ে ও কাউন্টডাউন সার্কেলের ওপর দিয়ে ঘোরে", () => {
  const circle = { cx: 195, cy: 310, r: 136, safeTopY: 54 };
  for (let i = 0; i <= 20; i++) {
    const u = i / 20;
    const pos = arcPosition(u, 390, 844, circle);
    assert.ok(
      Math.hypot(pos.x - circle.cx, pos.y - circle.cy) >= circle.r + 23,
      `u=${u} অবস্থানে সার্কেলের ভেতরে ঢুকে পড়েছে`,
    );
    assert.ok(pos.y > circle.safeTopY + 18, `u=${u} অবস্থানে হেডারের ওপর উঠে গেছে`);
    assert.ok(pos.y < circle.cy, `u=${u} অবস্থানে সার্কেলের নিচে নেমে গেছে`);
  }
});

test("৩০ সেকেন্ডের দিন-রাত আকাশ চক্র এবং ১০ সেকেন্ডের ম্যাপ ইফতার ঢেউ ও ডিজেবল টগল", () => {
  assert.equal(SKY_CYCLE_DURATION_MS, 30_000);
  const sunrise = 380;
  const calc = { fajr: 325, sunrise, maghrib: 1074 };
  const dawnMin = getSkyCycleMinutes(0, sunrise);
  const dayMin = getSkyCycleMinutes(SKY_CYCLE_DURATION_MS * 0.25, sunrise);
  const sunsetMin = getSkyCycleMinutes(SKY_CYCLE_DURATION_MS * 0.48, sunrise);
  const nightMin = getSkyCycleMinutes(SKY_CYCLE_DURATION_MS * 0.72, sunrise);

  assert.equal(getSkyPhaseForMinutes(dawnMin, calc), "dawn");
  assert.equal(getSkyPhaseForMinutes(dayMin, calc), "day");
  assert.equal(getSkyPhaseForMinutes(sunsetMin, calc), "sunset");
  assert.equal(getSkyPhaseForMinutes(nightMin, calc), "night");

  const startX = getEastToWestWaveX(40, 420, 0);
  const midX = getEastToWestWaveX(40, 420, IFTAR_WAVE_DURATION_MS / 2);
  const endX = getEastToWestWaveX(40, 420, IFTAR_WAVE_DURATION_MS - 1);
  const sampleXs = [60, 180, 300, 410];
  assert.equal(sampleXs.filter((x) => x >= startX).length, 0);
  assert.ok(sampleXs.filter((x) => x >= midX).length > 0);
  assert.equal(sampleXs.filter((x) => x >= endX).length, sampleXs.length);

  const disabled = sanitizeSiteState({
    features: { skyCycleAnimation: false, mapIftarWaveAnimation: false },
  });
  assert.equal(disabled.features.skyCycleAnimation, false);
  assert.equal(disabled.features.mapIftarWaveAnimation, false);
});

test("পুশ নোটিফিকেশন স্টেট, সাবস্ক্রিপশন ভ্যালিডেশন ও ক্রন অথেনটিকেশন", () => {
  const pushState = sanitizeSiteState({
    push: { enabled: false, notifyPreReminder: true, notifyOnSehriEnd: false, notifyOnIftar: true },
  });
  assert.equal(pushState.push.enabled, false);
  assert.equal(pushState.push.notifyPreReminder, true);
  assert.equal(pushState.push.notifyOnSehriEnd, false);
  assert.equal(pushState.push.notifyOnIftar, true);

  assert.equal(isValidPushEndpoint("https://fcm.googleapis.com/fcm/send/abc123"), true);
  assert.equal(isValidPushEndpoint("http://localhost:3000/push"), false);
  assert.equal(isValidPushEndpoint("http://fcm.googleapis.com/push"), false);

  const validSub = sanitizePushSubscription({
    endpoint: "https://fcm.googleapis.com/fcm/send/sample-token",
    keys: {
      p256dh: "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM",
      auth: "tBHItJI5svbpez7KI4CCXg",
    },
  });
  assert.ok(validSub);
  assert.equal(sanitizePushSubscription({ endpoint: "http://evil.com", keys: { p256dh: "a", auth: "b" } }), null);

  const reqOk = new Request("https://example.com/api/push/cron", {
    headers: { Authorization: "Bearer my-secret-123" },
  });
  const reqQuery = new Request("https://example.com/api/push/cron?secret=my-secret-123");
  const reqBad = new Request("https://example.com/api/push/cron", {
    headers: { Authorization: "Bearer wrong" },
  });
  assert.equal(isCronAuthorized(reqOk, "my-secret-123"), true);
  assert.equal(isCronAuthorized(reqQuery, "my-secret-123"), true);
  assert.equal(isCronAuthorized(reqBad, "my-secret-123"), false);

  const wp = getWebPush();
  const keys = wp.generateVAPIDKeys();
  assert.ok(keys.publicKey.length > 40 && keys.privateKey.length > 20);

  const preIftar = buildDistrictNotification("pre-iftar", "ঢাকা", 17 * 60 + 50, 10);
  const iftarStart = buildDistrictNotification("iftar-start", "ঢাকা", 17 * 60 + 50, 10);
  const preSehri = buildDistrictNotification("pre-sehri", "সিলেট", 5 * 60 + 12, 10);
  const sehriEnd = buildDistrictNotification("sehri-end", "সিলেট", 5 * 60 + 12, 10);

  for (const n of [preIftar, iftarStart, preSehri, sehriEnd]) {
    assert.ok(n.body.startsWith("আসসালামু আলাইকুম।"));
  }
  assert.ok(preIftar.title.includes("ঢাকা") && preIftar.body.includes("ইফতার শুরু হতে 10 মিনিট বাকি"));
  assert.ok(iftarStart.body.includes("ইফতার শুরু হয়েছে") && iftarStart.body.includes("5:50 PM"));
  assert.ok(preSehri.title.includes("সিলেট") && preSehri.body.includes("সেহরির সময় শেষ হতে বাকি 10 মিনিট"));
  assert.ok(sehriEnd.body.includes("সেহরির সময় শেষ হয়েছে") && sehriEnd.body.includes("5:12 AM"));
  assert.equal(withSalamGreeting("টেস্ট বার্তা"), "আসসালামু আলাইকুম। টেস্ট বার্তা");
  assert.equal(withSalamGreeting("আসসালামু আলাইকুম। টেস্ট"), "আসসালামু আলাইকুম। টেস্ট");
});

test("ভিজিটর অ্যানালিটিক্স: ইউনিক ও মোট ভিজিট (দৈনিক ও মাসিক)", async () => {
  assert.equal(sanitizeVisitorId("user_abc-123456"), "user_abc-123456");
  assert.equal(sanitizeVisitorId("short"), null);
  assert.equal(sanitizeVisitorId("bad id with space!"), null);
  assert.equal(isBotUserAgent("Googlebot/2.1 (+http://www.google.com/bot.html)"), true);
  assert.equal(isBotUserAgent("Mozilla/5.0 (Linux; Android 14) Chrome/125.0"), false);

  const dir = mkdtempSync(path.join(tmpdir(), "ramadan-analytics-"));
  const prevFile = process.env.ANALYTICS_LOCAL_FILE;
  const prevUrl = process.env.KV_REST_API_URL;
  const prevToken = process.env.KV_REST_API_TOKEN;
  const prevUpstashUrl = process.env.UPSTASH_REDIS_REST_URL;
  const prevUpstashToken = process.env.UPSTASH_REDIS_REST_TOKEN;
  process.env.ANALYTICS_LOCAL_FILE = path.join(dir, "analytics.json");
  delete process.env.KV_REST_API_URL;
  delete process.env.KV_REST_API_TOKEN;
  delete process.env.UPSTASH_REDIS_REST_URL;
  delete process.env.UPSTASH_REDIS_REST_TOKEN;

  try {
    const day1 = new Date("2027-02-10T10:00:00+06:00");
    const day2 = new Date("2027-02-11T10:00:00+06:00");
    await recordVisit({ visitorId: "visitor-one-1234", now: day1 });
    await recordVisit({ visitorId: "visitor-one-1234", now: day1 });
    await recordVisit({ visitorId: "visitor-two-5678", now: day1 });
    await recordVisit({ visitorId: "visitor-one-1234", now: day2 });

    const summary = await getAnalyticsSummary(day2, { days: 3, months: 2 });
    assert.equal(summary.today.date, "2027-02-11");
    assert.equal(summary.today.unique, 1);
    assert.equal(summary.today.total, 1);
    assert.equal(summary.yesterday.date, "2027-02-10");
    assert.equal(summary.yesterday.unique, 2);
    assert.equal(summary.yesterday.total, 3);
    assert.equal(summary.thisMonth.month, "2027-02");
    assert.equal(summary.thisMonth.unique, 2);
    assert.equal(summary.thisMonth.total, 4);
  } finally {
    if (prevFile !== undefined) process.env.ANALYTICS_LOCAL_FILE = prevFile;
    else delete process.env.ANALYTICS_LOCAL_FILE;
    if (prevUrl !== undefined) process.env.KV_REST_API_URL = prevUrl;
    if (prevToken !== undefined) process.env.KV_REST_API_TOKEN = prevToken;
    if (prevUpstashUrl !== undefined) process.env.UPSTASH_REDIS_REST_URL = prevUpstashUrl;
    if (prevUpstashToken !== undefined) process.env.UPSTASH_REDIS_REST_TOKEN = prevUpstashToken;
    rmSync(dir, { recursive: true, force: true });
  }
});

test("পুশ লক ও ব্যর্থ হলে রিলিজ (রিট্রাই সাপোর্ট)", async () => {
  const lockKey = `test:push_lock:${Date.now()}`;
  try {
    const first = await kvAcquireLock(lockKey, 60, "test-push-lock.json");
    const dup = await kvAcquireLock(lockKey, 60, "test-push-lock.json");
    assert.equal(first, true);
    assert.equal(dup, false);
    await kvReleaseLock(lockKey, "test-push-lock.json");
    const afterRelease = await kvAcquireLock(lockKey, 60, "test-push-lock.json");
    assert.equal(afterRelease, true);
    await kvReleaseLock(lockKey, "test-push-lock.json");
  } finally {
    rmSync(path.join(process.cwd(), "src", "data", "test-push-lock.json"), { force: true });
  }
});

test("ঢাকা বিভাগের ১৩ জেলার অফিসিয়াল ২০২৭ সময়সূচি", () => {
  const dhakaSlugs = districtsOfDivision("dhaka").map((d) => d.slug);
  assert.equal(dhakaSlugs.length, 13);
  for (const slug of dhakaSlugs) {
    const days = OFFICIAL_DHAKA_DIVISION_TIMES[slug];
    assert.ok(days, `${slug} অনুপস্থিত`);
    assert.equal(Object.keys(days).length, 30);
    for (let day = 1; day <= 30; day++) {
      const entry = days[String(day)];
      assert.match(entry.sehri, /^0[45]:\d{2}$/);
      assert.match(entry.iftar, /^1[78]:\d{2}$/);
    }
  }
  assert.deepEqual(OFFICIAL_DHAKA_DIVISION_TIMES.dhaka["1"], { sehri: "05:18", iftar: "17:52" });
  assert.deepEqual(OFFICIAL_DHAKA_DIVISION_TIMES.dhaka["30"], { sehri: "04:57", iftar: "18:07" });
  assert.deepEqual(OFFICIAL_DHAKA_DIVISION_TIMES.narayanganj["17"], { sehri: "05:07", iftar: "17:59" });
  assert.deepEqual(OFFICIAL_DHAKA_DIVISION_TIMES.faridpur["10"], { sehri: "05:14", iftar: "17:59" });
  assert.deepEqual(OFFICIAL_DHAKA_DIVISION_TIMES.rajbari["1"], { sehri: "05:20", iftar: "17:55" });
});

test("খুলনা বিভাগের ১০ জেলার অফিসিয়াল ২০২৭ সময়সূচি", () => {
  const khulnaSlugs = districtsOfDivision("khulna").map((d) => d.slug);
  assert.equal(khulnaSlugs.length, 10);
  for (const slug of khulnaSlugs) {
    const days = OFFICIAL_KHULNA_DIVISION_TIMES[slug];
    assert.ok(days, `${slug} অনুপস্থিত`);
    assert.equal(Object.keys(days).length, 30);
    for (let day = 1; day <= 30; day++) {
      const entry = days[String(day)];
      assert.match(entry.sehri, /^0[45]:\d{2}$/);
      assert.match(entry.iftar, /^1[78]:\d{2}$/);
    }
  }
  assert.deepEqual(OFFICIAL_KHULNA_DIVISION_TIMES.khulna["7"], { sehri: "05:17", iftar: "17:59" });
  assert.deepEqual(OFFICIAL_KHULNA_DIVISION_TIMES.chuadanga["4"], { sehri: "05:22", iftar: "17:59" });
  assert.deepEqual(OFFICIAL_KHULNA_DIVISION_TIMES.jhenaidah["4"], { sehri: "05:21", iftar: "17:59" });
  assert.deepEqual(OFFICIAL_KHULNA_DIVISION_TIMES.magura["8"], { sehri: "05:17", iftar: "17:59" });
  assert.deepEqual(OFFICIAL_KHULNA_DIVISION_TIMES.meherpur["4"], { sehri: "05:23", iftar: "17:59" });
});

test("চট্টগ্রাম বিভাগের ১১ জেলার অফিসিয়াল ২০২৭ সময়সূচি", () => {
  const ctgSlugs = districtsOfDivision("chattogram").map((d) => d.slug);
  assert.equal(ctgSlugs.length, 11);
  for (const slug of ctgSlugs) {
    const days = OFFICIAL_CHATTOGRAM_DIVISION_TIMES[slug];
    assert.ok(days, `${slug} অনুপস্থিত`);
    assert.equal(Object.keys(days).length, 30);
    for (let day = 1; day <= 30; day++) {
      const entry = days[String(day)];
      assert.match(entry.sehri, /^0[45]:\d{2}$/);
      assert.match(entry.iftar, /^1[78]:\d{2}$/);
    }
  }
  assert.deepEqual(OFFICIAL_CHATTOGRAM_DIVISION_TIMES.chattogram["1"], { sehri: "05:10", iftar: "17:48" });
  assert.deepEqual(OFFICIAL_CHATTOGRAM_DIVISION_TIMES.feni["23"], { sehri: "04:59", iftar: "17:59" });
  assert.deepEqual(OFFICIAL_CHATTOGRAM_DIVISION_TIMES.bandarban["30"], { sehri: "04:49", iftar: "17:59" });
  assert.deepEqual(OFFICIAL_CHATTOGRAM_DIVISION_TIMES.lakshmipur["18"], { sehri: "05:05", iftar: "17:59" });
  assert.deepEqual(OFFICIAL_CHATTOGRAM_DIVISION_TIMES.rangamati["1"], { sehri: "05:08", iftar: "17:45" });
});

test("বরিশাল বিভাগের ৬ জেলার অফিসিয়াল ২০২৭ সময়সূচি", () => {
  const barishalSlugs = districtsOfDivision("barishal").map((d) => d.slug);
  assert.equal(barishalSlugs.length, 6);
  for (const slug of barishalSlugs) {
    const days = OFFICIAL_BARISHAL_DIVISION_TIMES[slug];
    assert.ok(days, `${slug} অনুপস্থিত`);
    assert.equal(Object.keys(days).length, 30);
    for (let day = 1; day <= 30; day++) {
      const entry = days[String(day)];
      assert.match(entry.sehri, /^0[45]:\d{2}$/);
      assert.match(entry.iftar, /^1[78]:\d{2}$/);
    }
  }
  assert.deepEqual(OFFICIAL_BARISHAL_DIVISION_TIMES.barishal["1"], { sehri: "05:16", iftar: "17:53" });
  assert.deepEqual(OFFICIAL_BARISHAL_DIVISION_TIMES.jhalokati["12"], { sehri: "05:12", iftar: "17:59" });
  assert.deepEqual(OFFICIAL_BARISHAL_DIVISION_TIMES.bhola["30"], { sehri: "04:55", iftar: "18:05" });
});

test("ময়মনসিংহ বিভাগের ৪ জেলার অফিসিয়াল ২০২৭ সময়সূচি", () => {
  const mymSlugs = districtsOfDivision("mymensingh").map((d) => d.slug);
  assert.equal(mymSlugs.length, 4);
  for (const slug of mymSlugs) {
    const days = OFFICIAL_MYMENSINGH_DIVISION_TIMES[slug];
    assert.ok(days, `${slug} অনুপস্থিত`);
    assert.equal(Object.keys(days).length, 30);
    for (let day = 1; day <= 30; day++) {
      const entry = days[String(day)];
      assert.match(entry.sehri, /^0[45]:\d{2}$/);
      assert.match(entry.iftar, /^1[78]:\d{2}$/);
    }
  }
  assert.deepEqual(OFFICIAL_MYMENSINGH_DIVISION_TIMES.mymensingh["1"], { sehri: "05:17", iftar: "17:50" });
  assert.deepEqual(OFFICIAL_MYMENSINGH_DIVISION_TIMES.sherpur["15"], { sehri: "05:11", iftar: "17:59" });
  assert.deepEqual(OFFICIAL_MYMENSINGH_DIVISION_TIMES.netrokona["30"], { sehri: "04:54", iftar: "18:05" });
});

test("রংপুর বিভাগের ৮ জেলার অফিসিয়াল ২০২৭ সময়সূচি", () => {
  const rngSlugs = districtsOfDivision("rangpur").map((d) => d.slug);
  assert.equal(rngSlugs.length, 8);
  for (const slug of rngSlugs) {
    const days = OFFICIAL_RANGPUR_DIVISION_TIMES[slug];
    assert.ok(days, `${slug} অনুপস্থিত`);
    assert.equal(Object.keys(days).length, 30);
    for (let day = 1; day <= 30; day++) {
      const entry = days[String(day)];
      assert.match(entry.sehri, /^0[45]:\d{2}$/);
      assert.match(entry.iftar, /^1[78]:\d{2}$/);
    }
  }
  assert.deepEqual(OFFICIAL_RANGPUR_DIVISION_TIMES.thakurgaon["15"], { sehri: "05:17", iftar: "18:06" });
  assert.deepEqual(OFFICIAL_RANGPUR_DIVISION_TIMES.thakurgaon["30"], { sehri: "05:04", iftar: "18:14" });
  assert.deepEqual(OFFICIAL_RANGPUR_DIVISION_TIMES.dinajpur["17"], { sehri: "05:13", iftar: "18:06" });
  assert.deepEqual(OFFICIAL_RANGPUR_DIVISION_TIMES.nilphamari["9"], { sehri: "05:20", iftar: "17:59" });
});

test("রাজশাহী বিভাগের ৮ জেলার অফিসিয়াল ২০২৭ সময়সূচি", () => {
  const rajSlugs = districtsOfDivision("rajshahi").map((d) => d.slug);
  assert.equal(rajSlugs.length, 8);
  for (const slug of rajSlugs) {
    const days = OFFICIAL_RAJSHAHI_DIVISION_TIMES[slug];
    assert.ok(days, `${slug} অনুপস্থিত`);
    assert.equal(Object.keys(days).length, 30);
    for (let day = 1; day <= 30; day++) {
      const entry = days[String(day)];
      assert.match(entry.sehri, /^0[45]:\d{2}$/);
      assert.match(entry.iftar, /^1[78]:\d{2}$/);
    }
  }
  assert.deepEqual(OFFICIAL_RAJSHAHI_DIVISION_TIMES.rajshahi["1"], { sehri: "05:24", iftar: "17:58" });
  assert.deepEqual(OFFICIAL_RAJSHAHI_DIVISION_TIMES.rajshahi["30"], { sehri: "05:03", iftar: "18:14" });
  assert.deepEqual(OFFICIAL_RAJSHAHI_DIVISION_TIMES.chapainawabganj["15"], { sehri: "05:18", iftar: "18:07" });
  assert.deepEqual(OFFICIAL_RAJSHAHI_DIVISION_TIMES.joypurhat["9"], { sehri: "05:19", iftar: "18:00" });
  assert.deepEqual(OFFICIAL_RAJSHAHI_DIVISION_TIMES.naogaon["10"], { sehri: "05:19", iftar: "18:03" });
  assert.deepEqual(OFFICIAL_RAJSHAHI_DIVISION_TIMES.natore["20"], { sehri: "05:10", iftar: "18:07" });
  assert.deepEqual(OFFICIAL_RAJSHAHI_DIVISION_TIMES.pabna["8"], { sehri: "05:17", iftar: "18:00" });
  assert.deepEqual(OFFICIAL_RAJSHAHI_DIVISION_TIMES.bogura["14"], { sehri: "05:13", iftar: "18:03" });
  assert.deepEqual(OFFICIAL_RAJSHAHI_DIVISION_TIMES.sirajganj["30"], { sehri: "04:59", iftar: "18:10" });
});

test("সিলেট বিভাগের ৪ জেলার অফিসিয়াল ২০২৭ সময়সূচি", () => {
  const sylSlugs = districtsOfDivision("sylhet").map((d) => d.slug);
  assert.equal(sylSlugs.length, 4);
  for (const slug of sylSlugs) {
    const days = OFFICIAL_SYLHET_DIVISION_TIMES[slug];
    assert.ok(days, `${slug} অনুপস্থিত`);
    assert.equal(Object.keys(days).length, 30);
    for (let day = 1; day <= 30; day++) {
      const entry = days[String(day)];
      assert.match(entry.sehri, /^0[45]:\d{2}$/);
      assert.match(entry.iftar, /^1[78]:\d{2}$/);
    }
  }
  assert.deepEqual(OFFICIAL_SYLHET_DIVISION_TIMES.sylhet["1"], { sehri: "05:11", iftar: "17:44" });
  assert.deepEqual(OFFICIAL_SYLHET_DIVISION_TIMES.sylhet["28"], { sehri: "04:50", iftar: "17:59" });
  assert.deepEqual(OFFICIAL_SYLHET_DIVISION_TIMES.sylhet["30"], { sehri: "04:49", iftar: "18:00" });
  assert.deepEqual(OFFICIAL_SYLHET_DIVISION_TIMES.moulvibazar["1"], { sehri: "05:11", iftar: "17:45" });
  assert.deepEqual(OFFICIAL_SYLHET_DIVISION_TIMES.sunamganj["18"], { sehri: "05:02", iftar: "17:57" });
  assert.deepEqual(OFFICIAL_SYLHET_DIVISION_TIMES.sunamganj["23"], { sehri: "04:58", iftar: "17:59" });
  assert.deepEqual(OFFICIAL_SYLHET_DIVISION_TIMES.habiganj["24"], { sehri: "04:58", iftar: "17:59" });
});

test("কার্ডের Time Source ডিসক্লেইমার অন থাকলেও অফিসিয়াল মোডে ইসলামিক ফাউন্ডেশন দেখায়", () => {
  const officialWithDisclaimer = sanitizeSiteState({
    ...DEFAULT_SITE_STATE,
    ramadan: { ...DEFAULT_SITE_STATE.ramadan, mode: "official" },
    branding: {
      ...DEFAULT_SITE_STATE.branding,
      disclaimerEnabled: true,
      sourceText: "ইসলামিক ফাউন্ডেশন বাংলাদেশ",
    },
  });
  assert.equal(getCardSourceLabel(officialWithDisclaimer), "Time Source: ইসলামিক ফাউন্ডেশন বাংলাদেশ");

  const demoMode = sanitizeSiteState({
    ...DEFAULT_SITE_STATE,
    ramadan: { ...DEFAULT_SITE_STATE.ramadan, mode: "demo" },
  });
  assert.equal(getCardSourceLabel(demoMode), "Time Source: ডেমো সময়সূচি");

  const calcMode = sanitizeSiteState({
    ...DEFAULT_SITE_STATE,
    ramadan: { ...DEFAULT_SITE_STATE.ramadan, mode: "calculated" },
  });
  assert.equal(getCardSourceLabel(calcMode), "Time Source: হিসাবকৃত সময়সূচি");
});

test("পুশ সাবস্ক্রিপশন সামারি জেলাভিত্তিক সংখ্যা ও সর্বশেষ সময় হিসাব করে", () => {
  const summary = summarizePushSubscriptions([
    {
      id: "a",
      endpoint: "https://fcm.googleapis.com/fcm/send/a",
      keys: { p256dh: "p1", auth: "a1" },
      district: "dhaka",
      updatedAt: "2026-12-15T10:00:00.000Z",
    },
    {
      id: "b",
      endpoint: "https://fcm.googleapis.com/fcm/send/b",
      keys: { p256dh: "p2", auth: "a2" },
      district: "sylhet",
      updatedAt: "2026-12-15T12:30:00.000Z",
    },
    {
      id: "c",
      endpoint: "https://fcm.googleapis.com/fcm/send/c",
      keys: { p256dh: "p3", auth: "a3" },
      district: "dhaka",
      updatedAt: "2026-12-15T11:00:00.000Z",
    },
  ]);
  assert.equal(summary.subscriberCount, 3);
  assert.equal(summary.lastSubscribedAt, "2026-12-15T12:30:00.000Z");
  assert.deepEqual(summary.districtCounts, [
    { slug: "dhaka", bn: "ঢাকা", count: 2 },
    { slug: "sylhet", bn: "সিলেট", count: 1 },
  ]);
});

test("অবৈধ তারিখে addDays/diffDays ক্র্যাশ করে না ও ৬৪ জেলার ২০২৭ সূচি পূর্ণাঙ্গ", () => {
  assert.equal(addDays("", 0), CONFIG.estimatedRamadanStart);
  assert.equal(addDays("invalid-date", 5), CONFIG.estimatedRamadanStart);
  assert.equal(diffDays("", "2027-02-09"), 0);

  for (const d of DISTRICTS) {
    const days = DEFAULT_SITE_STATE.times[d.slug];
    assert.ok(days, `${d.slug} অনুপস্থিত`);
    assert.equal(Object.keys(days).length, 30);
    for (let day = 1; day <= 30; day++) {
      const cur = days[String(day)];
      assert.match(cur.sehri, /^0[45]:\d{2}$/);
      assert.match(cur.iftar, /^1[78]:\d{2}$/);
      assert.ok(cur.sehri < cur.iftar);
    }
  }
});
