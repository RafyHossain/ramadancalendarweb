"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { districtBySlug, type District } from "@/lib/districts";
import {
  dhakaNow,
  diffDays,
  getCountdown,
  getRamadanDay,
  getSkyPhase,
} from "@/lib/ramadan";
import { bn, formatCountdownBn, formatDateBn, formatRamadanDayBn, formatRemainingBn, formatTimeBn, getCountdownParts } from "@/lib/format";
import { DEFAULT_SITE_STATE, sanitizeSiteState, type SiteState } from "@/lib/site-state";
import Sky from "./Sky";
import BottomNav, { type View } from "./BottomNav";
import SettingsSheet from "./SettingsSheet";
import DistrictMap from "./DistrictMap";
import ScheduleView from "./ScheduleView";
import ProgressView from "./ProgressView";
import CardsView from "./CardsView";

const STORAGE_KEY = "ramadan-calendar-district";
const DISTRICT_COOKIE = "ramadan-district";
const REMINDER_KEY = "ramadan-calendar-reminder";

function persistDistrictCookie(slug: string) {
  document.cookie = `${DISTRICT_COOKIE}=${encodeURIComponent(slug)}; path=/; max-age=31536000; SameSite=Lax`;
}

function SiteFooter({ state }: { state: SiteState }) {
  const showSource = state.branding.sourceEnabled && Boolean(state.branding.sourceText.trim());
  const showDisclaimer =
    state.branding.disclaimerEnabled && Boolean(state.branding.disclaimerText.trim());
  if (!showSource && !showDisclaimer) return null;
  return (
    <footer className="mt-4 w-full rounded-2xl border border-white/10 bg-black/20 px-4 py-3 text-center text-[11px] leading-relaxed text-[var(--cream-dim)] backdrop-blur-sm">
      {showSource && (
        <p className="font-medium text-[var(--cream)]">
          Time Source:{" "}
          <span className="text-[var(--gold-soft)]">{state.branding.sourceText}</span>
        </p>
      )}
      {showDisclaimer && (
        <p className={showSource ? "mt-1 opacity-85" : "opacity-90"}>
          {state.branding.disclaimerText}
        </p>
      )}
    </footer>
  );
}

export default function App({
  initialDistrictSlug = "dhaka",
  initialState = DEFAULT_SITE_STATE,
  initialNowMs,
}: {
  initialDistrictSlug?: string;
  initialState?: SiteState;
  initialNowMs?: number;
}) {
  const [state, setState] = useState<SiteState>(() => sanitizeSiteState(initialState));
  const [view, setView] = useState<View>("home");
  const [duaTab, setDuaTab] = useState<"sehri" | "iftar">(() => {
    const baseNow = initialNowMs ? new Date(initialNowMs) : new Date();
    const d = districtBySlug(initialDistrictSlug) ?? districtBySlug("dhaka")!;
    return getCountdown(d, baseNow, sanitizeSiteState(initialState)).phase === "iftar" ? "iftar" : "sehri";
  });
  const [district, setDistrict] = useState<District>(
    () => districtBySlug(initialDistrictSlug) ?? districtBySlug("dhaka")!,
  );
  const [settingsOpen, setSettingsOpen] = useState(false);
  const countdownRingRef = useRef<HTMLDivElement>(null);
  const [now, setNow] = useState(() => (initialNowMs ? new Date(initialNowMs) : new Date()));
  const [reminderOn, setReminderOn] = useState(false);
  const notifiedRef = useRef<Set<string>>(new Set());

  const effectiveNow = now;
  const dhNow = useMemo(() => dhakaNow(effectiveNow), [effectiveNow]);
  const todayIndex = Math.min(
    state.ramadan.ramadanDays,
    Math.max(1, diffDays(state.ramadan.ramadanStart, dhNow.date) + 1),
  );
  const [selectedDay, setSelectedDay] = useState(todayIndex);

  useEffect(() => {
    setSelectedDay(todayIndex);
  }, [todayIndex]);

  useEffect(() => {
    if (view === "map" && !state.features.showMap) setView("home");
    if (view === "schedule" && !state.features.showSchedule) setView("home");
    if (view === "progress" && !state.features.showProgress) setView("home");
    if (view === "cards" && !state.features.showCards) setView("home");
  }, [view, state.features]);

  useEffect(() => {
    document.documentElement.dataset.theme = state.features.theme;
  }, [state.features.theme]);

  const refreshState = useCallback(async () => {
    try {
      const res = await fetch(`/api/state?t=${Date.now()}`, { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as unknown;
        setState(sanitizeSiteState(data));
      }
    } catch {
      // অফলাইনে আগের স্টেট থাকবে
    }
  }, []);

  useEffect(() => {
    void refreshState();
    const onFocus = () => void refreshState();
    window.addEventListener("focus", onFocus);

    const pollTimer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void refreshState();
      }
    }, 15000);

    let channel: BroadcastChannel | null = null;
    if ("BroadcastChannel" in window) {
      channel = new BroadcastChannel("ramadan-state");
      channel.onmessage = (ev) => {
        if (ev.data) setState(sanitizeSiteState(ev.data));
        else void refreshState();
      };
    }

    return () => {
      window.removeEventListener("focus", onFocus);
      window.clearInterval(pollTimer);
      channel?.close();
    };
  }, [refreshState]);

  useEffect(() => {
    const paramView = new URLSearchParams(window.location.search).get("view");
    if (
      paramView === "map" ||
      paramView === "schedule" ||
      paramView === "progress" ||
      paramView === "cards"
    ) {
      setView(paramView);
    }
    if (initialDistrictSlug === "dhaka") {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      const d = saved ? districtBySlug(saved) : undefined;
      if (d) {
        setDistrict(d);
        persistDistrictCookie(d.slug);
      }
    }
    setReminderOn(window.localStorage.getItem(REMINDER_KEY) === "on");
  }, [initialDistrictSlug]);

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    if (process.env.NODE_ENV === "production") {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    } else {
      navigator.serviceWorker
        .getRegistrations()
        .then((regs) => regs.forEach((r) => void r.unregister()))
        .catch(() => {});
      if ("caches" in window) {
        caches
          .keys()
          .then((keys) => keys.forEach((k) => void caches.delete(k)))
          .catch(() => {});
      }
    }
  }, []);

  const selectDistrict = (d: District) => {
    setDistrict(d);
    window.localStorage.setItem(STORAGE_KEY, d.slug);
    persistDistrictCookie(d.slug);
  };

  const countdown = useMemo(() => getCountdown(district, effectiveNow, state), [district, effectiveNow, state]);
  const skyPhase = useMemo(() => getSkyPhase(district, effectiveNow, state), [district, effectiveNow, state]);
  const today = countdown.today ?? getRamadanDay(district, todayIndex, state);
  const remainingSeconds = Math.max(0, (countdown.targetEpochMs - effectiveNow.getTime()) / 1000);
  const remainingParts = getCountdownParts(remainingSeconds);
  const isMultiDayCountdown = remainingParts.totalDays > 0;

  useEffect(() => {
    if (countdown.phase === "iftar") {
      setDuaTab("iftar");
    } else if (
      countdown.phase === "sehri" ||
      countdown.phase === "after-iftar" ||
      countdown.phase === "before-ramadan"
    ) {
      setDuaTab("sehri");
    }
  }, [countdown.phase]);

  const toggleReminder = async () => {
    if (reminderOn) {
      setReminderOn(false);
      window.localStorage.setItem(REMINDER_KEY, "off");
      return;
    }
    if (!("Notification" in window)) {
      alert("এই ব্রাউজারে নোটিফিকেশন সাপোর্ট করে না।");
      return;
    }
    const permission = await Notification.requestPermission();
    if (permission !== "granted") {
      alert("নোটিফিকেশনের অনুমতি দেওয়া হয়নি। ব্রাউজার সেটিংস থেকে অনুমতি দিন।");
      return;
    }
    setReminderOn(true);
    window.localStorage.setItem(REMINDER_KEY, "on");
  };

  useEffect(() => {
    if (!state.features.showReminder) return;
    if (!reminderOn || !("Notification" in window) || Notification.permission !== "granted") return;
    const lead = state.ramadan.reminderMinutesBefore;
    const day = getRamadanDay(district, todayIndex, state);
    const checks: [string, number, string][] = [
      ["sehri", day.sehriEnd, `সেহরি শেষ হতে ${bn(lead)} মিনিট বাকি (${district.bn})`],
      ["iftar", day.iftar, `ইফতারের আর ${bn(lead)} মিনিট বাকি (${district.bn})`],
    ];
    for (const [key, minutes, body] of checks) {
      const id = `${day.date}-${key}-${lead}`;
      const diff = minutes - dhNow.minutes;
      if (diff > lead - 0.5 && diff <= lead + 0.5 && !notifiedRef.current.has(id)) {
        notifiedRef.current.add(id);
        navigator.serviceWorker?.ready
          .then((reg) => reg.showNotification(state.branding.appName, { body, icon: "/icons/icon-192.png" }))
          .catch(() => new Notification(state.branding.appName, { body }));
      }
    }
  }, [dhNow.minutes, reminderOn, district, todayIndex, state]);

  const ringR = 90;
  const circumference = 2 * Math.PI * ringR;
  // রিসেট হলে লাইন পূর্ণ (১) থাকে; সময় যত কম বাকি, লাইনও তত কমতে থাকে (০-এর দিকে)
  const remainingFraction =
    countdown.phase === "after-ramadan" ? 0 : Math.max(0, Math.min(1, 1 - countdown.progress));
  const secAngle = ((effectiveNow.getSeconds() * 6 - 90) * Math.PI) / 180;
  const secX = (100 + 80.5 * Math.cos(secAngle)).toFixed(2);
  const secY = (100 + 80.5 * Math.sin(secAngle)).toFixed(2);
  const secInnerX = (100 + 73.5 * Math.cos(secAngle)).toFixed(2);
  const secInnerY = (100 + 73.5 * Math.sin(secAngle)).toFixed(2);

  const watchTicks = useMemo(
    () =>
      Array.from({ length: 60 }, (_, i) => {
        const isMajor = i % 5 === 0;
        const isCardinal = i % 15 === 0;
        const angle = ((i * 6 - 90) * Math.PI) / 180;
        const r1 = isMajor ? 77.5 : 80.5;
        const r2 = 83.5;
        return {
          i,
          isMajor,
          isCardinal,
          x1: (100 + r1 * Math.cos(angle)).toFixed(2),
          y1: (100 + r1 * Math.sin(angle)).toFixed(2),
          x2: (100 + r2 * Math.cos(angle)).toFixed(2),
          y2: (100 + r2 * Math.sin(angle)).toFixed(2),
        };
      }),
    [],
  );

  return (
    <div className="app-shell" data-theme={state.features.theme}>
      {/* ---------- হোম ---------- */}
      {view === "home" && (
        <header className={`sky sky-${skyPhase} flex min-h-dvh flex-col`}>
          {state.features.skyAnimation && (
            <Sky
              phase={skyPhase}
              skyOverride={state.demo.skyOverride}
              minutes={dhNow.minutes}
              sunrise={today.sunrise}
              maghrib={today.maghrib}
              avoidRef={countdownRingRef}
            />
          )}

          {/* ক্লিন ব্র্যান্ড ও জেলা হেডার */}
          <div className="relative z-10 mx-auto flex w-full max-w-md items-center justify-between gap-2 px-4 pt-4">
            <div className="flex min-w-0 items-center gap-2">
              <img
                src="/icons/icon-192.png"
                alt={state.branding.appName}
                width={36}
                height={36}
                className="h-9 w-9 shrink-0 rounded-xl border border-white/20 object-cover shadow-md"
              />
              <span className="truncate text-sm font-bold tracking-wide">{state.branding.appName}</span>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <button
                onClick={() => setSettingsOpen(true)}
                className="district-badge flex h-9.5 items-center gap-1 rounded-full px-3 text-xs font-semibold transition active:scale-95"
                aria-label="জেলা পরিবর্তন করুন"
              >
                <span>📍 {district.bn}</span>
                <span className="text-[10px] opacity-75">▾</span>
              </button>

              {state.features.showReminder && (
                <button
                  onClick={toggleReminder}
                  aria-pressed={reminderOn}
                  aria-label={reminderOn ? "রিমাইন্ডার বন্ধ করুন" : "রিমাইন্ডার চালু করুন"}
                  title={`${bn(state.ramadan.reminderMinutesBefore)} মিনিট আগে রিমাইন্ডার`}
                  className={`flex h-9.5 w-9.5 items-center justify-center rounded-full border text-sm backdrop-blur-md transition active:scale-95 ${
                    reminderOn
                      ? "border-[var(--gold)] bg-[var(--gold)] text-[#042f2e]"
                      : "border-white/25 bg-black/25 text-white"
                  }`}
                >
                  {reminderOn ? "🔔" : "🔕"}
                </button>
              )}
            </div>
          </div>

          <main className="relative z-10 mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center px-4 pb-28 pt-2 text-center">
            {state.branding.noticeEnabled && state.branding.noticeText && (
              <div className="mb-3 w-full rounded-2xl border border-[var(--gold-soft)]/35 bg-black/30 px-3.5 py-2 text-xs text-[var(--gold-soft)] backdrop-blur-md">
                {state.branding.noticeText}
              </div>
            )}

            <p className="hero-muted text-sm font-medium opacity-90">
              {countdown.phase === "after-iftar" && countdown.ramadanDay
                ? `আগামী ${formatRamadanDayBn(countdown.ramadanDay)} · ${formatDateBn(today.date)}`
                : countdown.ramadanDay
                  ? `${formatRamadanDayBn(countdown.ramadanDay)} · ${formatDateBn(today.date)}`
                  : countdown.phase === "before-ramadan"
                    ? `${formatRamadanDayBn(1)} · ${formatDateBn(today.date)}`
                    : formatDateBn(today.date)}
            </p>

            {/* অ্যানালগ ঘড়ি-স্টাইল স্বচ্ছ কাউন্টডাউন রিং */}
            <div
              ref={countdownRingRef}
              className="relative mt-3"
              style={{ width: "min(308px, 80vw)", aspectRatio: "1" }}
              role="timer"
              aria-label={`${countdown.label} ${formatRemainingBn(remainingSeconds)}`}
            >
              <svg viewBox="0 0 200 200" className="h-full w-full">
                {/* ৬০টি সূক্ষ্ম ঘড়ির দাগ (মাঝখান সম্পূর্ণ স্বচ্ছ যাতে আকাশ দেখা যায়) */}
                {watchTicks.map((t) => (
                  <line
                    key={t.i}
                    x1={t.x1}
                    y1={t.y1}
                    x2={t.x2}
                    y2={t.y2}
                    stroke={
                      t.isCardinal
                        ? "rgba(244,247,246,0.58)"
                        : t.isMajor
                          ? "rgba(244,247,246,0.34)"
                          : "rgba(244,247,246,0.14)"
                    }
                    strokeWidth={t.isCardinal ? 1.8 : t.isMajor ? 1.3 : 0.9}
                    strokeLinecap="round"
                  />
                ))}

                {/* চলমান অ্যানালগ সেকেন্ড মার্কার */}
                <line
                  x1={secInnerX}
                  y1={secInnerY}
                  x2={secX}
                  y2={secY}
                  stroke="var(--gold-soft)"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  opacity="0.75"
                  suppressHydrationWarning
                />
                <circle
                  cx={secX}
                  cy={secY}
                  r="2.4"
                  fill="var(--gold-soft)"
                  opacity="0.9"
                  suppressHydrationWarning
                />

                {/* মূল অগ্রগতি রিং */}
                <g transform="rotate(-90 100 100)">
                  <circle cx="100" cy="100" r={ringR} fill="none" stroke="rgba(244,247,246,0.14)" strokeWidth="6" />
                  <circle
                    cx="100"
                    cy="100"
                    r={ringR}
                    fill="none"
                    stroke="url(#ringRgb)"
                    strokeWidth="6.5"
                    strokeLinecap="round"
                    strokeDasharray={circumference}
                    strokeDashoffset={circumference * (1 - remainingFraction)}
                    style={{ transition: "stroke-dashoffset 1s linear" }}
                  />
                </g>
                <defs>
                  <linearGradient id="ringRgb" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#22d3ee" />
                    <stop offset="30%" stopColor="#3b82f6" />
                    <stop offset="60%" stopColor="#a855f7" />
                    <stop offset="85%" stopColor="#ec4899" />
                    <stop offset="100%" stopColor="#10b981" />
                  </linearGradient>
                </defs>
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center px-7">
                <p className="text-center text-xs font-medium opacity-85 sm:text-[13px]">
                  {countdown.label}
                </p>
                {countdown.phase === "after-ramadan" ? (
                  <p className="countdown-time mt-1.5 text-[2.2rem] font-bold leading-none sm:text-4xl" suppressHydrationWarning>
                    ঈদ মোবারক
                  </p>
                ) : isMultiDayCountdown ? (
                  <>
                    <p className="mt-1.5 text-lg font-bold text-[var(--gold-soft)] sm:text-xl" suppressHydrationWarning>
                      {remainingParts.months > 0
                        ? `${remainingParts.months} মাস ${remainingParts.days} দিন`
                        : `${remainingParts.days} দিন`}
                    </p>
                    <p className="countdown-time mt-1 text-[1.85rem] font-bold leading-none sm:text-[2.15rem]" suppressHydrationWarning>
                      {`${String(remainingParts.hours).padStart(2, "0")}:${String(remainingParts.minutes).padStart(2, "0")}:${String(remainingParts.seconds).padStart(2, "0")}`}
                    </p>
                    <p className="mt-2 max-w-[215px] text-center text-[11px] leading-snug opacity-85" suppressHydrationWarning>
                      আর {formatRemainingBn(remainingSeconds)}
                    </p>
                  </>
                ) : (
                  <>
                    <p className="countdown-time mt-1 text-[2.5rem] font-bold leading-none sm:text-5xl" suppressHydrationWarning>
                      {formatCountdownBn(remainingSeconds)}
                    </p>
                    <p className="mt-2 text-xs opacity-80" suppressHydrationWarning>
                      আর {formatRemainingBn(remainingSeconds)}
                    </p>
                  </>
                )}
              </div>
            </div>

            {/* সেহরি / ইফতার */}
            <div className="mt-5 grid w-full grid-cols-2 gap-3">
              <div className="time-tile rounded-3xl px-4 py-3.5">
                <p className="text-xs opacity-75">সেহরি শেষ</p>
                <p className="mt-0.5 text-2xl font-bold">{formatTimeBn(today.sehriEnd)}</p>
              </div>
              <div className="time-tile rounded-3xl px-4 py-3.5">
                <p className="text-xs opacity-75">ইফতার</p>
                <p className="mt-0.5 text-2xl font-bold text-[var(--gold-soft)]">{formatTimeBn(today.iftar)}</p>
              </div>
            </div>

            {/* সবসময় এক্সপ্যান্ডেড সেহরি ও ইফতারের দোয়া */}
            {state.features.showDuas && (
              <div className="time-tile mt-3 w-full rounded-2xl px-4 py-3.5 text-left">
                <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-2.5">
                  <span className="text-xs font-bold">সেহরি ও ইফতারের দোয়া</span>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => setDuaTab("sehri")}
                      className={`rounded-full px-3 py-1 text-[11px] font-semibold transition ${
                        duaTab === "sehri" ? "bg-[var(--gold)] text-[#042f2e]" : "bg-black/25 text-white/80"
                      }`}
                    >
                      সেহরি
                    </button>
                    <button
                      type="button"
                      onClick={() => setDuaTab("iftar")}
                      className={`rounded-full px-3 py-1 text-[11px] font-semibold transition ${
                        duaTab === "iftar" ? "bg-[var(--gold)] text-[#042f2e]" : "bg-black/25 text-white/80"
                      }`}
                    >
                      ইফতার
                    </button>
                  </div>
                </div>
                <p className="mt-2.5 text-right text-base font-semibold leading-relaxed" dir="rtl">
                  {duaTab === "sehri" ? state.duas.sehriArabic : state.duas.iftarArabic}
                </p>
                <p className="mt-1.5 text-xs opacity-95">
                  {duaTab === "sehri" ? state.duas.sehriPronunciation : state.duas.iftarPronunciation}
                </p>
                <p className="mt-1 text-[11px] leading-relaxed opacity-75">
                  {duaTab === "sehri" ? state.duas.sehriMeaning : state.duas.iftarMeaning}
                </p>
              </div>
            )}

            <SiteFooter state={state} />
          </main>
        </header>
      )}

      {/* ---------- অন্য ভিউ ---------- */}
      {view !== "home" && (
        <>
          <div className="mx-auto flex w-full max-w-md items-center justify-between px-4 pb-2 pt-4">
            <div className="flex items-center gap-2.5">
              <img
                src="/icons/icon-192.png"
                alt={state.branding.appName}
                width={34}
                height={34}
                className="h-8.5 w-8.5 rounded-xl border border-[var(--line)] object-cover"
              />
              <h1 className="text-base font-bold">
                {view === "map" && "ইফতার ম্যাপ"}
                {view === "schedule" && "রমজান সূচি"}
                {view === "progress" && "রোজার অগ্রগতি"}
                {view === "cards" && "শেয়ার কার্ড"}
              </h1>
            </div>
            <button
              onClick={() => setSettingsOpen(true)}
              className="chip flex items-center gap-1"
              aria-label="জেলা পরিবর্তন করুন"
            >
              <span>📍 {district.bn}</span>
              <span className="text-[10px]">▾</span>
            </button>
          </div>

          {view === "map" && state.features.showMap && (
            <DistrictMap district={district} now={effectiveNow} state={state} />
          )}
          {view === "schedule" && state.features.showSchedule && (
            <ScheduleView
              district={district}
              selectedDay={selectedDay}
              now={effectiveNow}
              state={state}
              onSelectDay={setSelectedDay}
            />
          )}
          {view === "progress" && state.features.showProgress && (
            <ProgressView district={district} now={effectiveNow} state={state} />
          )}
          {view === "cards" && state.features.showCards && (
            <CardsView
              district={district}
              selectedDay={selectedDay}
              now={effectiveNow}
              state={state}
              onSelectDay={setSelectedDay}
            />
          )}

          <div className="mx-auto w-full max-w-md px-4 pb-28">
            <SiteFooter state={state} />
          </div>
        </>
      )}

      <BottomNav
        view={view}
        onChange={setView}
        features={state.features}
        developer={state.branding.developer}
      />
      <SettingsSheet
        open={settingsOpen}
        district={district}
        onClose={() => setSettingsOpen(false)}
        onSelect={selectDistrict}
      />
    </div>
  );
}
