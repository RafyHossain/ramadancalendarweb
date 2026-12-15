"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { districtBySlug, type District } from "@/lib/districts";
import {
  SKY_CYCLE_DURATION_MS,
  buildDistrictNotification,
  dhakaNow,
  diffDays,
  getCountdown,
  getEffectiveNow,
  getRamadanDay,
  getSkyCycleMinutes,
  getSkyPhase,
  getSkyPhaseForMinutes,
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
const STATE_CACHE_KEY = "ramadan-calendar-state-cache";

function readCachedState(): SiteState | null {
  try {
    const raw = window.localStorage.getItem(STATE_CACHE_KEY);
    if (!raw) return null;
    return sanitizeSiteState(JSON.parse(raw));
  } catch {
    return null;
  }
}

function saveCachedState(next: SiteState) {
  try {
    window.localStorage.setItem(STATE_CACHE_KEY, JSON.stringify(next));
  } catch {
    // স্টোরেজ কোটা/প্রাইভেট মোডে উপেক্ষা
  }
}

function persistDistrictCookie(slug: string) {
  document.cookie = `${DISTRICT_COOKIE}=${encodeURIComponent(slug)}; path=/; max-age=31536000; SameSite=Lax`;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(base64);
  const buffer = new ArrayBuffer(raw.length);
  const out = new Uint8Array(buffer);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function sameAppServerKey(
  existingKey: ArrayBuffer | null | undefined,
  expected: Uint8Array<ArrayBuffer>,
): boolean {
  if (!existingKey) return true;
  const view = new Uint8Array(existingKey);
  if (view.length !== expected.length) return false;
  for (let i = 0; i < view.length; i++) {
    if (view[i] !== expected[i]) return false;
  }
  return true;
}

const SW_URL = process.env.NODE_ENV === "production" ? "/sw.js" : "/sw.js?dev=1";

let pushSubscribeInFlight: Promise<boolean> | null = null;

async function waitForServiceWorkerActive(reg: ServiceWorkerRegistration): Promise<ServiceWorkerRegistration> {
  if (reg.active) return reg;
  const sw = reg.installing || reg.waiting;
  if (sw) {
    await new Promise<void>((resolve) => {
      const done = () => resolve();
      const timer = window.setTimeout(done, 10000);
      sw.addEventListener("statechange", () => {
        if (sw.state === "activated" || sw.state === "redundant") {
          window.clearTimeout(timer);
          done();
        }
      });
    });
    if (reg.active) return reg;
  }
  const readyReg = await Promise.race([
    navigator.serviceWorker.ready,
    new Promise<ServiceWorkerRegistration>((resolve) => window.setTimeout(() => resolve(reg), 8000)),
  ]).catch(() => reg);
  return readyReg;
}

async function subscribeDevicePush(districtSlug: string): Promise<boolean> {
  if (pushSubscribeInFlight) {
    return pushSubscribeInFlight;
  }
  const run = async (): Promise<boolean> => {
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) return false;
    const res = await fetch("/api/push/config", { cache: "no-store" });
    if (!res.ok) return false;
    const cfg = (await res.json()) as { enabled?: boolean; publicKey?: string | null };
    if (!cfg.enabled || !cfg.publicKey) return false;

    let reg = await navigator.serviceWorker.getRegistration();
    if (!reg || (process.env.NODE_ENV !== "production" && !reg.active?.scriptURL.includes("dev=1"))) {
      reg = await navigator.serviceWorker.register(SW_URL);
    }
    if (!reg) return false;
    const readyReg = await waitForServiceWorkerActive(reg);
    if (!readyReg?.pushManager) return false;

    const appServerKey = urlBase64ToUint8Array(cfg.publicKey);
    let sub = await readyReg.pushManager.getSubscription();
    if (sub && !sameAppServerKey(sub.options?.applicationServerKey, appServerKey)) {
      await sub.unsubscribe().catch(() => {});
      sub = null;
    }
    if (!sub) {
      try {
        sub = await readyReg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: appServerKey,
        });
      } catch {
        const stale = await readyReg.pushManager.getSubscription().catch(() => null);
        if (stale) await stale.unsubscribe().catch(() => {});
        sub = await readyReg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: appServerKey,
        });
      }
    }
    const json = sub.toJSON();
    if (!json?.endpoint || !json?.keys?.p256dh || !json?.keys?.auth) {
      return false;
    }
    const subRes = await fetch("/api/push/subscribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ subscription: json, district: districtSlug }),
    });
    return subRes.ok;
  };

  pushSubscribeInFlight = run().finally(() => {
    pushSubscribeInFlight = null;
  });
  return pushSubscribeInFlight;
}

async function unsubscribeDevicePush(): Promise<void> {
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) return;
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager?.getSubscription();
  if (!sub) return;
  await fetch("/api/push/subscribe", {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ endpoint: sub.endpoint }),
  }).catch(() => {});
  await sub.unsubscribe().catch(() => {});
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
  initialAppVersion = "",
}: {
  initialDistrictSlug?: string;
  initialState?: SiteState;
  initialNowMs?: number;
  initialAppVersion?: string;
}) {
  const [state, setState] = useState<SiteState>(() => sanitizeSiteState(initialState));
  const deployVersionRef = useRef<string | null>(initialAppVersion || null);
  const swReloadingRef = useRef(false);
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
  const topBarRef = useRef<HTMLDivElement>(null);
  const [skyCycleElapsedMs, setSkyCycleElapsedMs] = useState<number | null>(null);
  const [now, setNow] = useState(() => (initialNowMs ? new Date(initialNowMs) : new Date()));
  const [reminderOn, setReminderOn] = useState(false);
  const notifiedRef = useRef<Set<string>>(new Set());
  const pushSubscribedRef = useRef(false);

  const effectiveNow = useMemo(() => getEffectiveNow(state, now), [state, now]);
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
      if (!res.ok) return;
      const nextVer = res.headers.get("x-app-version")?.trim() ?? "";
      if (nextVer) {
        if (deployVersionRef.current && deployVersionRef.current !== nextVer) {
          if (!swReloadingRef.current) {
            swReloadingRef.current = true;
            window.location.reload();
          }
          return;
        }
        deployVersionRef.current = nextVer;
      }
      const data = (await res.json()) as unknown;
      const clean = sanitizeSiteState(data);
      setState(clean);
      saveCachedState(clean);
    } catch {
      // অফলাইনে আগের স্টেট থাকবে
    }
  }, []);

  useEffect(() => {
    const cached = readCachedState();
    const ssrTime = Date.parse(initialState.updatedAt) || 0;
    const cachedTime = cached ? Date.parse(cached.updatedAt) || 0 : 0;
    if (cached && cachedTime > ssrTime) {
      setState(cached);
    } else {
      saveCachedState(sanitizeSiteState(initialState));
    }

    try {
      const VISIT_PING_KEY = "ramadan-last-visit-ping";
      const VISITOR_ID_KEY = "ramadan-visitor-id";
      const nowMs = Date.now();
      const lastPing = Number(window.sessionStorage.getItem(VISIT_PING_KEY) || "0");
      if (!Number.isFinite(lastPing) || nowMs - lastPing >= 30 * 60 * 1000) {
        let vid = window.localStorage.getItem(VISITOR_ID_KEY) || "";
        if (!/^[a-zA-Z0-9_-]{8,80}$/.test(vid)) {
          vid =
            typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
              ? crypto.randomUUID()
              : `${nowMs.toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
          window.localStorage.setItem(VISITOR_ID_KEY, vid);
        }
        window.sessionStorage.setItem(VISIT_PING_KEY, String(nowMs));
        void fetch("/api/analytics/visit", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ visitorId: vid }),
          keepalive: true,
        }).catch(() => {});
      }
    } catch {
      // ignore storage errors
    }

    const syncAll = () => {
      void refreshState();
      if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
        navigator.serviceWorker
          .getRegistration()
          .then((reg) => reg?.update())
          .catch(() => {});
      }
    };

    syncAll();
    const onVisibility = () => {
      if (document.visibilityState === "visible") syncAll();
    };
    window.addEventListener("focus", syncAll);
    window.addEventListener("online", syncAll);
    document.addEventListener("visibilitychange", onVisibility);

    const pollTimer = window.setInterval(() => {
      if (document.visibilityState === "visible" && navigator.onLine) {
        void refreshState();
      }
    }, 15000);

    let channel: BroadcastChannel | null = null;
    if ("BroadcastChannel" in window) {
      channel = new BroadcastChannel("ramadan-state");
      channel.onmessage = (ev) => {
        if (ev.data) {
          const clean = sanitizeSiteState(ev.data);
          setState(clean);
          saveCachedState(clean);
        } else {
          void refreshState();
        }
      };
    }

    return () => {
      window.removeEventListener("focus", syncAll);
      window.removeEventListener("online", syncAll);
      document.removeEventListener("visibilitychange", onVisibility);
      window.clearInterval(pollTimer);
      channel?.close();
    };
  }, [initialState, refreshState]);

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
    const savedReminder = window.localStorage.getItem(REMINDER_KEY) === "on";
    const permissionOk = !("Notification" in window) || Notification.permission === "granted";
    if (savedReminder && !permissionOk) {
      window.localStorage.setItem(REMINDER_KEY, "off");
      setReminderOn(false);
    } else {
      setReminderOn(savedReminder);
    }
  }, [initialDistrictSlug]);

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    if (process.env.NODE_ENV === "production") {
      const hadController = Boolean(navigator.serviceWorker.controller);
      const onControllerChange = () => {
        if (hadController && !swReloadingRef.current) {
          swReloadingRef.current = true;
          window.location.reload();
        }
      };
      navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);
      navigator.serviceWorker
        .register(SW_URL)
        .then((reg) => {
          void reg.update();
        })
        .catch(() => {});
      return () => {
        navigator.serviceWorker.removeEventListener("controllerchange", onControllerChange);
      };
    } else {
      navigator.serviceWorker
        .register(SW_URL)
        .then((reg) => {
          void reg.update();
        })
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
    if (reminderOn && state.push.enabled) {
      void subscribeDevicePush(d.slug).catch(() => {});
    }
  };

  const countdown = useMemo(() => getCountdown(district, effectiveNow, state), [district, effectiveNow, state]);
  const today = countdown.today ?? getRamadanDay(district, todayIndex, state);
  const skyCyclePlaying =
    state.features.skyAnimation && state.features.skyCycleAnimation && skyCycleElapsedMs !== null;
  const skyCycleMinutes = useMemo(
    () => (skyCyclePlaying ? getSkyCycleMinutes(skyCycleElapsedMs, today.sunrise) : dhNow.minutes),
    [skyCyclePlaying, skyCycleElapsedMs, today.sunrise, dhNow.minutes],
  );
  const skyPhase = useMemo(() => {
    if (skyCyclePlaying) {
      return getSkyPhaseForMinutes(skyCycleMinutes, today);
    }
    return getSkyPhase(district, effectiveNow, state);
  }, [district, effectiveNow, skyCyclePlaying, skyCycleMinutes, state, today]);

  useEffect(() => {
    if (!state.features.skyAnimation || !state.features.skyCycleAnimation) {
      setSkyCycleElapsedMs(null);
    }
  }, [state.features.skyAnimation, state.features.skyCycleAnimation]);

  const isSkyCycling = skyCycleElapsedMs !== null;
  useEffect(() => {
    if (!isSkyCycling) return;
    const startedAt = performance.now();
    let raf = 0;
    let lastUpdate = 0;
    const tick = (t: number) => {
      const elapsed = t - startedAt;
      if (elapsed >= SKY_CYCLE_DURATION_MS) {
        setSkyCycleElapsedMs(null);
        return;
      }
      if (t - lastUpdate >= 40) {
        lastUpdate = t;
        setSkyCycleElapsedMs(elapsed);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [isSkyCycling]);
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
      pushSubscribedRef.current = false;
      window.localStorage.setItem(REMINDER_KEY, "off");
      void unsubscribeDevicePush();
      return;
    }
    if (!state.push.enabled) {
      alert("অ্যাডমিন প্যানেল থেকে পুশ নোটিফিকেশন সাময়িকভাবে বন্ধ রাখা হয়েছে।");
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
    try {
      const ok = await subscribeDevicePush(district.slug);
      pushSubscribedRef.current = ok;
      if (!ok) {
        setReminderOn(false);
        window.localStorage.setItem(REMINDER_KEY, "off");
        alert(
          "এই ব্রাউজার বা ডিভাইসে পুশ সাবস্ক্রিপশন সেভ করা যায়নি। iPhone হলে Safari থেকে Add to Home Screen করে অ্যাপটি ওপেন করুন অথবা পেজ রিলোড দিয়ে আবার চেষ্টা করুন।",
        );
      }
    } catch {
      pushSubscribedRef.current = false;
      setReminderOn(false);
      window.localStorage.setItem(REMINDER_KEY, "off");
      alert("পুশ নোটিফিকেশন সাবস্ক্রাইব করতে সমস্যা হয়েছে। আবার চেষ্টা করুন।");
    }
  };

  // আগে থেকেই 🔔 চালু ও পারমিশন দেওয়া থাকলে সার্ভারে সাবস্ক্রিপশন ও জেলা অটো-সিঙ্ক রাখা
  useEffect(() => {
    if (!state.push.enabled || !reminderOn) return;
    if (!("Notification" in window) || Notification.permission !== "granted") return;
    void subscribeDevicePush(district.slug)
      .then((ok) => {
        pushSubscribedRef.current = ok;
      })
      .catch(() => {});
  }, [state.push.enabled, reminderOn, district.slug]);

  useEffect(() => {
    if (!state.features.showReminder || !state.push.enabled) return;
    if (!reminderOn || !("Notification" in window) || Notification.permission !== "granted") return;
    // ডিভাইস Web Push সাবস্ক্রাইব করা থাকলে সার্ভার পুশ-ই পাঠাবে (ডাবল নোটিফিকেশন এড়াতে)
    if (pushSubscribedRef.current) return;
    const rawDayIndex = diffDays(state.ramadan.ramadanStart, dhNow.date) + 1;
    if (rawDayIndex < 1 || rawDayIndex > state.ramadan.ramadanDays) return;
    const lead = state.ramadan.reminderMinutesBefore;
    const day = getRamadanDay(district, rawDayIndex, state);
    const sehriKeyMin = Math.round(day.sehriEnd);
    const iftarKeyMin = Math.round(day.iftar);
    const checks: {
      id: string;
      tag: string;
      targetMin: number;
      exact?: boolean;
      title: string;
      body: string;
    }[] = [];
    if (state.push.notifyPreReminder && lead > 0) {
      checks.push(
        {
          id: `${day.date}-${district.slug}-pre-sehri-${lead}-${sehriKeyMin}`,
          tag: `ramadan-${day.date}-${district.slug}-pre-sehri-${sehriKeyMin}`,
          targetMin: day.sehriEnd - lead,
          ...buildDistrictNotification("pre-sehri", district.bn, day.sehriEnd, lead),
        },
        {
          id: `${day.date}-${district.slug}-pre-iftar-${lead}-${iftarKeyMin}`,
          tag: `ramadan-${day.date}-${district.slug}-pre-iftar-${iftarKeyMin}`,
          targetMin: day.iftar - lead,
          ...buildDistrictNotification("pre-iftar", district.bn, day.iftar, lead),
        },
      );
    }
    if (state.push.notifyOnSehriEnd) {
      checks.push({
        id: `${day.date}-${district.slug}-sehri-end-${sehriKeyMin}`,
        tag: `ramadan-${day.date}-${district.slug}-sehri-end-${sehriKeyMin}`,
        targetMin: day.sehriEnd,
        exact: true,
        ...buildDistrictNotification("sehri-end", district.bn, day.sehriEnd, lead),
      });
    }
    if (state.push.notifyOnIftar) {
      checks.push({
        id: `${day.date}-${district.slug}-iftar-start-${iftarKeyMin}`,
        tag: `ramadan-${day.date}-${district.slug}-iftar-start-${iftarKeyMin}`,
        targetMin: day.iftar,
        exact: true,
        ...buildDistrictNotification("iftar-start", district.bn, day.iftar, lead),
      });
    }
    for (const item of checks) {
      const delta = dhNow.minutes - item.targetMin;
      const minDelta = item.exact ? 0 : -0.25;
      if (delta >= minDelta && delta < 0.75 && !notifiedRef.current.has(item.id)) {
        notifiedRef.current.add(item.id);
        navigator.serviceWorker?.ready
          .then((reg) =>
            reg.showNotification(item.title, {
              body: item.body,
              icon: "/icons/icon-192.png?v=2",
              tag: item.tag,
            }),
          )
          .catch(() => new Notification(item.title, { body: item.body, tag: item.tag }));
      }
    }
  }, [dhNow.date, dhNow.minutes, reminderOn, district, state]);

  const ringR = 90;
  const circumference = 2 * Math.PI * ringR;
  // রিসেট হলে লাইন পূর্ণ (১) থাকে; সময় যত কম বাকি, লাইনও তত কমতে থাকে (০-এর দিকে)
  const remainingFraction =
    countdown.phase === "after-ramadan" ? 0 : Math.max(0, Math.min(1, 1 - countdown.progress));
  const secValue = effectiveNow.getSeconds();
  const secDeg = secValue * 6;
  const secAngle = ((secDeg - 90) * Math.PI) / 180;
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
              skyOverride={skyCyclePlaying ? "auto" : state.demo.skyOverride}
              minutes={skyCycleMinutes}
              sunrise={today.sunrise}
              maghrib={today.maghrib}
              avoidRef={countdownRingRef}
              headerRef={topBarRef}
            />
          )}

          {/* ক্লিন ব্র্যান্ড ও জেলা হেডার */}
          <div
            ref={topBarRef}
            className="relative z-10 mx-auto flex w-full max-w-md items-center justify-between gap-2 px-4 pt-4"
          >
            <div className="flex min-w-0 items-center gap-2">
              <img
                src="/icons/icon-192.png?v=2"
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

              {state.features.showReminder && state.push.enabled && (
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

          <main className="relative z-10 mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center px-4 pb-24 pt-10 text-center">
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
              className="relative mt-2.5"
              style={{ width: "min(272px, 73vw)", aspectRatio: "1" }}
              role="timer"
              aria-label={`${district.bn} জেলা · ${countdown.label} ${formatRemainingBn(remainingSeconds)}`}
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
                  <circle cx="100" cy="100" r={ringR} fill="none" stroke="rgba(255,255,255,0.10)" strokeWidth="6" />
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
                    style={{
                      transition: "stroke-dashoffset 1s linear",
                      filter: "drop-shadow(0 0 6px rgba(56, 189, 248, 0.35))",
                    }}
                  />
                </g>
                <defs>
                  <linearGradient
                    id="ringRgb"
                    gradientUnits="userSpaceOnUse"
                    x1="10"
                    y1="10"
                    x2="190"
                    y2="190"
                  >
                    <animateTransform
                      attributeName="gradientTransform"
                      type="rotate"
                      from="0 100 100"
                      to="360 100 100"
                      dur="8s"
                      repeatCount="indefinite"
                    />
                    <stop offset="0%" stopColor="#5eead4">
                      <animate
                        attributeName="stop-color"
                        values="#5eead4;#38bdf8;#a78bfa;#5eead4"
                        dur="6s"
                        repeatCount="indefinite"
                      />
                    </stop>
                    <stop offset="35%" stopColor="#38bdf8">
                      <animate
                        attributeName="stop-color"
                        values="#38bdf8;#818cf8;#f472b6;#38bdf8"
                        dur="6s"
                        repeatCount="indefinite"
                      />
                    </stop>
                    <stop offset="70%" stopColor="#818cf8">
                      <animate
                        attributeName="stop-color"
                        values="#818cf8;#fbbf24;#34d399;#818cf8"
                        dur="6s"
                        repeatCount="indefinite"
                      />
                    </stop>
                    <stop offset="100%" stopColor="#fbbf24">
                      <animate
                        attributeName="stop-color"
                        values="#fbbf24;#5eead4;#38bdf8;#fbbf24"
                        dur="6s"
                        repeatCount="indefinite"
                      />
                    </stop>
                  </linearGradient>
                </defs>
              </svg>
              <div className="pointer-events-none absolute inset-0 flex select-none flex-col items-center justify-center px-6">
                <p className="rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-semibold tracking-wide text-[var(--gold-soft)]">
                  {district.bn} জেলা
                </p>
                <p className="mt-1 text-center text-[11px] font-medium opacity-85 sm:text-xs">
                  {countdown.label}
                </p>
                {countdown.phase === "after-ramadan" ? (
                  <p className="countdown-time mt-1.5 text-[2rem] font-bold leading-none sm:text-3xl" suppressHydrationWarning>
                    ঈদ মোবারক
                  </p>
                ) : isMultiDayCountdown ? (
                  <>
                    <p className="mt-1 text-base font-bold text-[var(--gold-soft)] sm:text-lg" suppressHydrationWarning>
                      {remainingParts.months > 0
                        ? `${remainingParts.months} মাস ${remainingParts.days} দিন`
                        : `${remainingParts.days} দিন`}
                    </p>
                    <p className="countdown-time mt-1 text-[1.7rem] font-bold leading-none sm:text-[1.95rem]" suppressHydrationWarning>
                      {`${String(remainingParts.hours).padStart(2, "0")}:${String(remainingParts.minutes).padStart(2, "0")}:${String(remainingParts.seconds).padStart(2, "0")}`}
                    </p>
                  </>
                ) : (
                  <p className="countdown-time mt-1.5 text-[2.2rem] font-bold leading-none sm:text-[2.6rem]" suppressHydrationWarning>
                    {formatCountdownBn(remainingSeconds)}
                  </p>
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

            {state.features.skyAnimation && state.features.skyCycleAnimation && (
              <div className="mt-3 flex justify-center">
                <button
                  type="button"
                  onClick={() =>
                    setSkyCycleElapsedMs((prev) => (prev === null ? 0 : null))
                  }
                  className="btn-ghost !min-h-0 !rounded-full !px-3.5 !py-1.5 text-[11px] font-semibold"
                >
                  {skyCyclePlaying
                    ? `⏹ থামান · ${Math.min(30, Math.floor((skyCycleElapsedMs ?? 0) / 1000))}s / 30s`
                    : "▶ ৩০ সেকেন্ডের দিন-রাত আকাশ দেখুন"}
                </button>
              </div>
            )}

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
                src="/icons/icon-192.png?v=2"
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
