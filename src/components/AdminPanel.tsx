"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { DISTRICTS, DIVISIONS, districtBySlug, districtsOfDivision } from "@/lib/districts";
import {
  SKY_CYCLE_DURATION_MS,
  getRamadanDay,
  getSkyCycleMinutes,
  getSkyPhaseForMinutes,
} from "@/lib/ramadan";
import { formatDateBn, formatTimeBn } from "@/lib/format";
import type { StorageStatus } from "@/lib/kv-store";
import type { AnalyticsSummary } from "@/lib/analytics-server";
import Sky from "./Sky";
import {
  APP_THEMES,
  SKY_MODES,
  isValidHHMM,
  isValidIsoDate,
  minutesToHHMM,
  sanitizeSiteState,
  type ScheduleMethod,
  type SiteState,
} from "@/lib/site-state";

type AdminTab = "overview" | "times" | "clock" | "features" | "security";

interface ConfirmRequest {
  title: string;
  description: string;
  details?: string[];
  confirmLabel: string;
  tone?: "gold" | "danger";
  onConfirm: () => Promise<void> | void;
}

function Toggle({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-black/20 px-3.5 py-3">
      <div className="min-w-0">
        <p className="text-sm font-semibold">{label}</p>
        {hint && <p className="text-[11px] text-[var(--cream-dim)]">{hint}</p>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className={`toggle-switch ${checked ? "on" : ""}`}
      >
        <span />
      </button>
    </div>
  );
}

function shiftHHMM(hhmm: string, deltaMinutes: number): string {
  if (!isValidHHMM(hhmm)) return hhmm;
  const [h, m] = hhmm.split(":").map(Number);
  return minutesToHHMM(h * 60 + m + deltaMinutes);
}

function getChangedSections(saved: SiteState, draft: SiteState): string[] {
  const changes: string[] = [];
  if (
    saved.ramadan.scheduleMethod !== draft.ramadan.scheduleMethod ||
    JSON.stringify(saved.times) !== JSON.stringify(draft.times)
  ) {
    changes.push("জেলাভিত্তিক সেহরি ও ইফতার সময়");
  }
  if (
    saved.ramadan.mode !== draft.ramadan.mode ||
    saved.ramadan.ramadanStart !== draft.ramadan.ramadanStart ||
    saved.ramadan.ramadanDays !== draft.ramadan.ramadanDays ||
    saved.ramadan.reminderMinutesBefore !== draft.ramadan.reminderMinutesBefore ||
    saved.ramadan.sehriEndOffsetMinutes !== draft.ramadan.sehriEndOffsetMinutes ||
    saved.ramadan.iftarOffsetMinutes !== draft.ramadan.iftarOffsetMinutes
  ) {
    changes.push("রমজান ক্যালেন্ডার ও মোড");
  }
  if (JSON.stringify(saved.features) !== JSON.stringify(draft.features)) {
    changes.push("থিম ও ফিচার টগল");
  }
  if (saved.demo.skyOverride !== draft.demo.skyOverride) {
    changes.push("আকাশের মোড");
  }
  if (JSON.stringify(saved.branding) !== JSON.stringify(draft.branding)) {
    changes.push("ব্র্যান্ডিং, নোটিশ ও QR লিংক");
  }
  if (JSON.stringify(saved.duas) !== JSON.stringify(draft.duas)) {
    changes.push("সেহরি ও ইফতারের দোয়া");
  }
  if (JSON.stringify(saved.push) !== JSON.stringify(draft.push)) {
    changes.push("পুশ নোটিফিকেশন সেটিংস");
  }
  return changes;
}

export default function AdminPanel({
  initialState,
  adminEmail,
  storageStatus,
  initialPushStats = null,
  initialPushError = "",
  initialAnalytics = null,
}: {
  initialState: SiteState;
  adminEmail: string;
  storageStatus: StorageStatus;
  initialPushStats?: {
    subscriberCount: number;
    districtCounts?: { slug: string; bn: string; count: number }[];
    lastSubscribedAt?: string | null;
    cronSecret: string;
    vapidConfigured: boolean;
  } | null;
  initialPushError?: string;
  initialAnalytics?: AnalyticsSummary | null;
}) {
  const router = useRouter();
  const [savedState, setSavedState] = useState<SiteState>(() => sanitizeSiteState(initialState));
  const [draft, setDraft] = useState<SiteState>(() => sanitizeSiteState(initialState));
  const [tab, setTab] = useState<AdminTab>("overview");
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [pendingConfirm, setPendingConfirm] = useState<ConfirmRequest | null>(null);
  const [skyPreviewPlaying, setSkyPreviewPlaying] = useState(false);
  const [skyPreviewElapsedMs, setSkyPreviewElapsedMs] = useState(0);

  useEffect(() => {
    if (!skyPreviewPlaying) return;
    const start = Date.now() - skyPreviewElapsedMs;
    const timer = window.setInterval(() => {
      setSkyPreviewElapsedMs((Date.now() - start) % SKY_CYCLE_DURATION_MS);
    }, 40);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [skyPreviewPlaying]);

  // সময় ও জেলা এডিটর (আগে বিভাগ, তারপর ওই বিভাগের জেলা)
  const [editDivisionSlug, setEditDivisionSlug] = useState("dhaka");
  const [editDistrictSlug, setEditDistrictSlug] = useState("dhaka");

  // নিরাপত্তা (ইমেইল ও পাসওয়ার্ড পরিবর্তন)
  const [currentPassword, setCurrentPassword] = useState("");
  const [currentAdminEmail, setCurrentAdminEmail] = useState(adminEmail);
  const [nextEmail, setNextEmail] = useState(adminEmail);
  const [nextPassword, setNextPassword] = useState("");

  // পুশ নোটিফিকেশন কন্ট্রোল ও টেস্ট
  const [pushStats, setPushStats] = useState<{
    subscriberCount: number;
    districtCounts?: { slug: string; bn: string; count: number }[];
    lastSubscribedAt?: string | null;
    cronSecret: string;
    vapidConfigured: boolean;
  } | null>(initialPushStats);
  const [pushError, setPushError] = useState(initialPushError);
  const [pushSending, setPushSending] = useState(false);
  const [pushTitle, setPushTitle] = useState("Ramadan Calendar");
  const [pushBody, setPushBody] = useState("আসসালামু আলাইকুম। সেহরি ও ইফতারের সময়সূচি লাইভ আছে!");

  // ভিজিটর অ্যানালিটিক্স
  const [analytics, setAnalytics] = useState<AnalyticsSummary | null>(initialAnalytics);
  const [analyticsView, setAnalyticsView] = useState<"daily" | "monthly">("daily");
  const [analyticsLoading, setAnalyticsLoading] = useState(false);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3400);
  }, []);

  const broadcast = useCallback((saved: SiteState) => {
    if ("BroadcastChannel" in window) {
      const ch = new BroadcastChannel("ramadan-state");
      ch.postMessage(saved);
      ch.close();
    }
  }, []);

  const changedSections = useMemo(
    () => getChangedSections(savedState, draft),
    [savedState, draft],
  );
  const hasUnsavedChanges = changedSections.length > 0;

  useEffect(() => {
    if (!hasUnsavedChanges) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [hasUnsavedChanges]);

  // অন্য ট্যাব বা ফাইল থেকে স্টেট আপডেট হলে অসংরক্ষিত ড্রাফট না থাকলে সিঙ্ক রাখা
  useEffect(() => {
    const syncLatest = async () => {
      if (hasUnsavedChanges) return;
      try {
        const res = await fetch(`/api/state?t=${Date.now()}`, { cache: "no-store" });
        if (!res.ok) return;
        const fresh = sanitizeSiteState(await res.json());
        setSavedState(fresh);
        setDraft(fresh);
      } catch {
        // ignore network errors
      }
    };
    window.addEventListener("focus", syncLatest);
    return () => window.removeEventListener("focus", syncLatest);
  }, [hasUnsavedChanges]);

  const loadPushStats = useCallback(async () => {
    try {
      const res = await fetch(`/api/push/admin?t=${Date.now()}`, { cache: "no-store" });
      const data = (await res.json().catch(() => ({}))) as {
        subscriberCount?: number;
        districtCounts?: { slug: string; bn: string; count: number }[];
        lastSubscribedAt?: string | null;
        cronSecret?: string;
        vapidConfigured?: boolean;
        error?: string;
      };
      if (!res.ok) {
        if (data.error) setPushError(data.error);
        return;
      }
      setPushError("");
      setPushStats({
        subscriberCount: Number(data.subscriberCount ?? 0),
        districtCounts: Array.isArray(data.districtCounts) ? data.districtCounts : [],
        lastSubscribedAt: data.lastSubscribedAt ?? null,
        cronSecret: String(data.cronSecret ?? ""),
        vapidConfigured: Boolean(data.vapidConfigured),
      });
    } catch {
      // ignore network error
    }
  }, []);

  useEffect(() => {
    void loadPushStats();
  }, [loadPushStats]);

  useEffect(() => {
    if (tab === "overview" || tab === "clock") {
      void loadPushStats();
    }
    const onFocusOrVisible = () => {
      if (document.visibilityState === "visible") {
        void loadPushStats();
      }
    };
    window.addEventListener("focus", onFocusOrVisible);
    document.addEventListener("visibilitychange", onFocusOrVisible);
    const timer =
      tab === "clock"
        ? window.setInterval(() => {
            if (document.visibilityState === "visible") void loadPushStats();
          }, 10000)
        : null;
    return () => {
      window.removeEventListener("focus", onFocusOrVisible);
      document.removeEventListener("visibilitychange", onFocusOrVisible);
      if (timer !== null) window.clearInterval(timer);
    };
  }, [tab, loadPushStats]);

  const loadAnalytics = useCallback(async () => {
    setAnalyticsLoading(true);
    try {
      const res = await fetch(`/api/analytics/admin?t=${Date.now()}`, {
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = (await res.json()) as AnalyticsSummary;
      setAnalytics(data);
    } catch {
      // ignore network error
    } finally {
      setAnalyticsLoading(false);
    }
  }, []);

  const requestSendPush = () => {
    setPendingConfirm({
      title: "সাবস্ক্রাইবারদের পুশ নোটিফিকেশন পাঠাবেন?",
      description: `মোট ${pushStats?.subscriberCount ?? 0}টি ডিভাইসে "${pushTitle}" নোটিফিকেশন পাঠানো হবে।`,
      confirmLabel: "এখনই পাঠান",
      tone: "gold",
      onConfirm: async () => {
        setPushSending(true);
        try {
          const res = await fetch("/api/push/admin", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ title: pushTitle, body: pushBody, url: "/" }),
          });
          const data = (await res.json()) as {
            sent?: number;
            failed?: number;
            removed?: number;
            error?: string;
          };
          if (!res.ok) {
            showToast(data.error ?? "পুশ পাঠানো যায়নি");
            return;
          }
          showToast(
            `সফল: ${data.sent ?? 0}টি ডিভাইসে পাঠানো হয়েছে${data.removed ? ` (${data.removed}টি মেয়াদোত্তীর্ণ মুছে ফেলা হয়েছে)` : ""}`,
          );
          void loadPushStats();
        } catch {
          showToast("পুশ পাঠাতে সমস্যা হয়েছে");
        } finally {
          setPushSending(false);
        }
      },
    });
  };

  const updateDraft = useCallback((updater: (prev: SiteState) => SiteState) => {
    setDraft((prev) => updater(prev));
  }, []);

  const persistDraftNow = useCallback(
    async (payload: SiteState, successMsg = "সব পরিবর্তন সেভ ও লাইভ হয়েছে") => {
      setSaving(true);
      try {
        const cleanPayload: SiteState = {
          ...payload,
          ramadan: { ...payload.ramadan, mode: "official" },
          demo: {
            clockMode: "live",
            presetTime: "17:15",
            presetDay: null,
            skyOverride: payload.demo.skyOverride,
          },
        };
        const res = await fetch("/api/state", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(cleanPayload),
        });
        if (res.status === 401) {
          router.refresh();
          return;
        }
        if (!res.ok) {
          const errData = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(errData.error ?? "সেভ করতে সমস্যা হয়েছে");
        }
        const saved = sanitizeSiteState(await res.json());
        setSavedState(saved);
        setDraft(saved);
        broadcast(saved);
        showToast(successMsg);
      } catch (err) {
        showToast(err instanceof Error ? err.message : "সেভ করতে সমস্যা হয়েছে — আবার চেষ্টা করুন");
      } finally {
        setSaving(false);
      }
    },
    [broadcast, router, showToast],
  );

  const runAction = async (action: string, extra?: Record<string, unknown>, msg?: string) => {
    setSaving(true);
    try {
      const res = await fetch("/api/state", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, ...extra }),
      });
      if (res.status === 401) {
        router.refresh();
        return;
      }
      if (!res.ok) {
        const errData = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errData.error ?? "অ্যাকশন সম্পন্ন করা যায়নি");
      }
      const saved = sanitizeSiteState(await res.json());
      setSavedState(saved);
      setDraft(saved);
      broadcast(saved);
      if (msg) showToast(msg);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "অ্যাকশন সম্পন্ন করা যায়নি");
    } finally {
      setSaving(false);
    }
  };

  const requestSaveDraft = () => {
    if (!hasUnsavedChanges) return;
    setPendingConfirm({
      title: "পরিবর্তনগুলো সেভ করবেন?",
      description: "নিচের সেকশনগুলোর পরিবর্তন এখন লাইভ অ্যাপে আপডেট হবে।",
      details: changedSections,
      confirmLabel: "নিশ্চিত ও সেভ করুন",
      tone: "gold",
      onConfirm: () => persistDraftNow(draft),
    });
  };

  const requestDiscardDraft = () => {
    if (!hasUnsavedChanges) return;
    setPendingConfirm({
      title: "অসংরক্ষিত পরিবর্তন বাতিল করবেন?",
      description: "সর্বশেষ সেভ করা অবস্থায় ফিরে যাবে এবং ড্রাফটের পরিবর্তন মুছে যাবে।",
      details: changedSections,
      confirmLabel: "হ্যাঁ, বাতিল করুন",
      tone: "danger",
      onConfirm: () => {
        setDraft(savedState);
        showToast("অসংরক্ষিত পরিবর্তন বাতিল করা হয়েছে");
      },
    });
  };

  const logout = () => {
    setPendingConfirm({
      title: "অ্যাডমিন থেকে লগআউট করবেন?",
      description: hasUnsavedChanges
        ? "আপনার অসংরক্ষিত পরিবর্তন রয়েছে — লগআউট করলে সেগুলো সেভ হবে না।"
        : "আপনি আবার ইমেইল ও পাসওয়ার্ড দিয়ে লগইন করতে পারবেন।",
      confirmLabel: "লগআউট করুন",
      tone: "danger",
      onConfirm: async () => {
        await fetch("/api/admin/logout", { method: "POST" });
        router.refresh();
      },
    });
  };

  const handleCredentialsSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (nextPassword && nextPassword.length < 6) {
      showToast("নতুন পাসওয়ার্ড কমপক্ষে 6 অক্ষরের হতে হবে");
      return;
    }
    setPendingConfirm({
      title: "লগইন তথ্য আপডেট করবেন?",
      description: `অ্যাডমিন ইমেইল "${nextEmail}"${nextPassword ? " এবং নতুন পাসওয়ার্ড" : ""} সেট করা হবে।`,
      confirmLabel: "আপডেট নিশ্চিত করুন",
      tone: "gold",
      onConfirm: async () => {
        setSaving(true);
        try {
          const res = await fetch("/api/admin/credentials", {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ currentPassword, nextEmail, nextPassword }),
          });
          const data = (await res.json()) as { error?: string; email?: string };
          if (!res.ok) {
            showToast(data.error ?? "আপডেট ব্যর্থ হয়েছে");
            return;
          }
          setCurrentPassword("");
          setNextPassword("");
          if (data.email) {
            setCurrentAdminEmail(data.email);
            setNextEmail(data.email);
          }
          router.refresh();
          showToast("অ্যাডমিন ইমেইল ও পাসওয়ার্ড আপডেট হয়েছে");
        } catch {
          showToast("সার্ভার সংযোগে সমস্যা হয়েছে");
        } finally {
          setSaving(false);
        }
      },
    });
  };

  const activeDistrictForTimes = districtBySlug(editDistrictSlug) ?? DISTRICTS[0];

  const dayRows = useMemo(() => {
    return Array.from({ length: draft.ramadan.ramadanDays }, (_, i) => {
      const day = i + 1;
      const override = draft.times?.[activeDistrictForTimes.slug]?.[String(day)];
      const effective = getRamadanDay(activeDistrictForTimes, day, draft);
      return {
        day,
        date: effective.date,
        sehri: override?.sehri ?? minutesToHHMM(effective.sehriEnd),
        iftar: override?.iftar ?? minutesToHHMM(effective.iftar),
        isOverridden: Boolean(override),
      };
    });
  }, [activeDistrictForTimes, draft]);

  const setDistrictDayTime = (day: number, field: "sehri" | "iftar", value: string) => {
    if (!isValidHHMM(value)) return;
    const slug = activeDistrictForTimes.slug;
    updateDraft((prev) => {
      const existingDistrict = prev.times[slug] ?? {};
      const row = dayRows[day - 1];
      const currentEntry = existingDistrict[String(day)] ?? {
        sehri: row.sehri,
        iftar: row.iftar,
      };
      return {
        ...prev,
        ramadan: {
          ...prev.ramadan,
          scheduleMethod: "district-wise",
        },
        times: {
          ...prev.times,
          [slug]: {
            ...existingDistrict,
            [String(day)]: {
              ...currentEntry,
              [field]: value,
            },
          },
        },
      };
    });
  };

  const nudgeDistrictDayTime = (day: number, field: "sehri" | "iftar", deltaMinutes: number) => {
    const row = dayRows[day - 1];
    if (!row) return;
    setDistrictDayTime(day, field, shiftHHMM(row[field], deltaMinutes));
  };

  const requestSaveDistrictSchedule = () => {
    const slug = activeDistrictForTimes.slug;
    const fullDistrictDays: SiteState["times"][string] = {};
    for (const row of dayRows) {
      fullDistrictDays[String(row.day)] = { sehri: row.sehri, iftar: row.iftar };
    }
    const nextPayload: SiteState = {
      ...draft,
      ramadan: {
        ...draft.ramadan,
        scheduleMethod: "district-wise",
      },
      times: {
        ...draft.times,
        [slug]: fullDistrictDays,
      },
    };
    setPendingConfirm({
      title: `${activeDistrictForTimes.bn} জেলার সময়সূচি সেভ করবেন?`,
      description: `${activeDistrictForTimes.bn} জেলার সব ${draft.ramadan.ramadanDays} দিনের সেহরি ও ইফতারের সময় সরাসরি সেভ হবে।`,
      confirmLabel: "নিশ্চিত ও সেভ করুন",
      tone: "gold",
      onConfirm: () =>
        persistDraftNow(
          nextPayload,
          `${activeDistrictForTimes.bn} জেলার ${draft.ramadan.ramadanDays} দিনের সময় সেভ হয়েছে`,
        ),
    });
  };

  const divisionDistricts = useMemo(
    () => districtsOfDivision(editDivisionSlug),
    [editDivisionSlug],
  );

  const handleDivisionChange = (divSlug: string) => {
    setEditDivisionSlug(divSlug);
    const list = districtsOfDivision(divSlug);
    if (list.length > 0 && !list.some((d) => d.slug === editDistrictSlug)) {
      const preferred = list.find((d) => d.slug === divSlug) ?? list[0];
      setEditDistrictSlug(preferred.slug);
    }
  };

  const activeDivision = DIVISIONS.find((v) => v.slug === editDivisionSlug) ?? DIVISIONS[0];

  const dhakaDay1 = getRamadanDay(districtBySlug("dhaka")!, 1, draft);

  const todayIso = () => {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Dhaka",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(new Date());
    const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "01";
    return `${get("year")}-${get("month")}-${get("day")}`;
  };

  const shiftStartDate = (daysAgo: number) => {
    const [y, m, d] = todayIso().split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d - daysAgo));
    const iso = dt.toISOString().slice(0, 10);
    updateDraft((prev) => ({
      ...prev,
      ramadan: { ...prev.ramadan, ramadanStart: iso },
    }));
    showToast("তারিখ প্রিভিউয়ে এসেছে — নিচে সেভ করুন");
  };

  const downloadBackup = () => {
    const blob = new Blob([JSON.stringify(savedState, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "ramadan-site-state.json";
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  const methodLabel =
    draft.ramadan.scheduleMethod === "calculated" ? "স্বয়ংক্রিয়" : "জেলা ভিত্তিক";

  const activeThemeObj = APP_THEMES.find((t) => t.id === draft.features.theme) ?? APP_THEMES[0];
  const activeSkyObj = SKY_MODES.find((s) => s.id === draft.demo.skyOverride) ?? SKY_MODES[0];

  return (
    <div className="app-shell pb-32" data-theme={draft.features.theme}>
      {/* স্টিকি অ্যাডমিন হেডার */}
      <header className="sticky top-0 z-30 border-b border-[var(--line)] bg-[var(--emerald-deep)]/95 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-2xl items-center justify-between gap-2 px-4 py-3">
          <a href="/" className="btn-ghost !min-h-0 !px-3 !py-1.5 text-xs">
            ← অ্যাপ
          </a>

          <div className="text-center">
            <h1 className="text-sm font-bold sm:text-base">অ্যাডমিন কন্ট্রোল প্যানেল</h1>
            <p className="text-[11px]">
              {saving ? (
                <span className="text-[var(--gold-soft)]">⏳ সেভ হচ্ছে...</span>
              ) : hasUnsavedChanges ? (
                <span className="font-semibold text-amber-300">
                  ● {changedSections.length}টি পরিবর্তন সেভ বাকি
                </span>
              ) : (
                <span className="text-[var(--cream-dim)]">✓ সব সেটিংস সেভ করা আছে</span>
              )}
            </p>
          </div>

          <div className="flex items-center gap-1.5">
            {hasUnsavedChanges && (
              <button
                type="button"
                onClick={requestSaveDraft}
                disabled={saving}
                className="btn-gold !min-h-0 !px-3 !py-1.5 text-xs"
              >
                সেভ
              </button>
            )}
            <button
              type="button"
              onClick={logout}
              className="btn-ghost !min-h-0 border-red-400/35 !px-3 !py-1.5 text-xs text-red-200"
            >
              লগআউট
            </button>
          </div>
        </div>

        {/* ৫টি পরিচ্ছন্ন নেভিগেশন ট্যাব */}
        <div className="no-scrollbar mx-auto flex w-full max-w-2xl gap-2 overflow-x-auto px-4 pb-3">
          {(
            [
              ["overview", "ওভারভিউ"],
              ["times", "সময় ও জেলা"],
              ["clock", "ক্যালেন্ডার"],
              ["features", "থিম ও ফিচার"],
              ["security", "দোয়া ও নিরাপত্তা"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`pill-tab whitespace-nowrap ${tab === id ? "active" : ""}`}
            >
              {label}
            </button>
          ))}
        </div>
      </header>

      {toast && (
        <div className="fixed left-1/2 top-24 z-50 w-[min(440px,calc(100%-24px))] -translate-x-1/2 rounded-2xl border border-[var(--gold)] bg-[var(--emerald-deep)] px-4 py-3 text-center text-xs font-semibold text-[var(--gold-soft)] shadow-2xl">
          {toast}
        </div>
      )}

      <main className="mx-auto w-full max-w-2xl space-y-4 px-4 pt-4">
        {/* স্টোরেজ স্ট্যাটাস */}
        <div
          className={`flex items-center justify-between gap-2 rounded-2xl border px-3.5 py-2.5 text-xs ${
            storageStatus.isVercelWithoutDb
              ? "border-amber-400/50 bg-amber-500/15 text-amber-100"
              : "border-[var(--line)] bg-black/25 text-[var(--cream-dim)]"
          }`}
        >
          <span>
            {storageStatus.isVercelWithoutDb
              ? "⚠ Vercel-এ স্থায়ীভাবে সেভ করতে Storage → Upstash Redis যুক্ত করুন"
              : `স্টোরেজ: ${storageStatus.label}`}
          </span>
          <span className="chip">{storageStatus.persistent ? "সক্রিয়" : "সেটআপ বাকি"}</span>
        </div>

        {/* ---------- ট্যাব ০: ওভারভিউ ও দ্রুত কন্ট্রোল ---------- */}
        {tab === "overview" && (
          <>
            <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <button
                type="button"
                onClick={() => setTab("times")}
                className="panel p-3.5 text-left transition hover:border-[var(--gold)]/50"
              >
                <p className="text-[11px] text-[var(--cream-dim)]">সময় পদ্ধতি</p>
                <p className="mt-1 text-sm font-bold text-[var(--gold-soft)]">{methodLabel}</p>
                <p className="mt-0.5 text-[10px] text-[var(--cream-dim)]">
                  ঢাকা: {formatTimeBn(dhakaDay1.sehriEnd).replace(" AM", "")} /{" "}
                  {formatTimeBn(dhakaDay1.iftar).replace(" PM", "")}
                </p>
              </button>

              <button
                type="button"
                onClick={() => setTab("clock")}
                className="panel p-3.5 text-left transition hover:border-[var(--gold)]/50"
              >
                <p className="text-[11px] text-[var(--cream-dim)]">১ম রমজান</p>
                <p className="mt-1 text-sm font-bold">{formatDateBn(draft.ramadan.ramadanStart)}</p>
                <p className="mt-0.5 text-[10px] text-[var(--cream-dim)]">
                  মোট {draft.ramadan.ramadanDays} দিন
                </p>
              </button>

              <button
                type="button"
                onClick={() => setTab("clock")}
                className="panel p-3.5 text-left transition hover:border-[var(--gold)]/50"
              >
                <p className="text-[11px] text-[var(--cream-dim)]">রিমাইন্ডার</p>
                <p className="mt-1 text-sm font-bold">
                  {draft.ramadan.reminderMinutesBefore} মিনিট আগে
                </p>
                <p className="mt-0.5 text-[10px] text-[var(--cream-dim)]">
                  পুশ সাবস্ক্রাইবার: {pushStats?.subscriberCount ?? 0} জন
                </p>
              </button>

              <button
                type="button"
                onClick={() => setTab("features")}
                className="panel p-3.5 text-left transition hover:border-[var(--gold)]/50"
              >
                <p className="text-[11px] text-[var(--cream-dim)]">অ্যাপ থিম</p>
                <p className="mt-1 text-sm font-bold text-[var(--gold-soft)]">
                  {activeThemeObj.label}
                </p>
                <p className="mt-0.5 text-[10px] text-[var(--cream-dim)]">
                  আকাশ: {activeSkyObj.label} · নোটিশ: {draft.branding.noticeEnabled ? "চালু" : "বন্ধ"}
                </p>
              </button>
            </section>

            <section className="panel space-y-3 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold">📊 ভিজিটর অ্যানালিটিক্স (দৈনিক ও মাসিক)</h2>
                  <p className="text-xs text-[var(--cream-dim)]">
                    অ্যানোনিমাস ইউনিক ভিজিটর ও ৩০-মিনিট সেশন মোট ভিজিট ({analytics?.backend === "redis" ? "Redis লাইভ" : "লোকাল স্টোর"})
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setAnalyticsView("daily")}
                    className={`chip text-xs ${analyticsView === "daily" ? "border-[var(--gold)] bg-[var(--gold)]/15 text-[var(--gold-soft)]" : ""}`}
                  >
                    দৈনিক (১৪ দিন)
                  </button>
                  <button
                    type="button"
                    onClick={() => setAnalyticsView("monthly")}
                    className={`chip text-xs ${analyticsView === "monthly" ? "border-[var(--gold)] bg-[var(--gold)]/15 text-[var(--gold-soft)]" : ""}`}
                  >
                    মাসিক (৬ মাস)
                  </button>
                  <button
                    type="button"
                    onClick={() => void loadAnalytics()}
                    disabled={analyticsLoading}
                    className="chip text-xs"
                    title="রিফ্রেশ করুন"
                  >
                    {analyticsLoading ? "..." : "↻"}
                  </button>
                </div>
              </div>

              {analytics ? (
                <>
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                    <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
                      <p className="text-[11px] text-[var(--cream-dim)]">আজ (ইউনিক)</p>
                      <p className="mt-0.5 text-lg font-bold text-[var(--gold-soft)]">
                        {analytics.today.unique}
                      </p>
                      <p className="text-[10px] text-[var(--cream-dim)]">
                        মোট ভিজিট: {analytics.today.total}
                      </p>
                    </div>
                    <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
                      <p className="text-[11px] text-[var(--cream-dim)]">গতকাল (ইউনিক)</p>
                      <p className="mt-0.5 text-lg font-bold">{analytics.yesterday.unique}</p>
                      <p className="text-[10px] text-[var(--cream-dim)]">
                        মোট ভিজিট: {analytics.yesterday.total}
                      </p>
                    </div>
                    <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
                      <p className="text-[11px] text-[var(--cream-dim)]">এই মাস (ইউনিক)</p>
                      <p className="mt-0.5 text-lg font-bold text-emerald-300">
                        {analytics.thisMonth.unique}
                      </p>
                      <p className="text-[10px] text-[var(--cream-dim)]">
                        মোট ভিজিট: {analytics.thisMonth.total}
                      </p>
                    </div>
                    <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
                      <p className="text-[11px] text-[var(--cream-dim)]">গত মাস (ইউনিক)</p>
                      <p className="mt-0.5 text-lg font-bold">{analytics.lastMonth.unique}</p>
                      <p className="text-[10px] text-[var(--cream-dim)]">
                        মোট ভিজিট: {analytics.lastMonth.total}
                      </p>
                    </div>
                  </div>

                  <div className="max-h-56 overflow-y-auto rounded-xl border border-white/10 bg-black/20">
                    <table className="w-full text-left text-xs">
                      <thead className="sticky top-0 bg-black/60 text-[11px] text-[var(--cream-dim)] backdrop-blur">
                        <tr>
                          <th className="px-3 py-2 font-medium">
                            {analyticsView === "daily" ? "তারিখ (ঢাকা)" : "মাস"}
                          </th>
                          <th className="px-3 py-2 text-right font-medium">ইউনিক ভিজিটর</th>
                          <th className="px-3 py-2 text-right font-medium">মোট ভিজিট</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5">
                        {analyticsView === "daily"
                          ? analytics.daily.map((row) => (
                              <tr key={row.date} className="hover:bg-white/[0.03]">
                                <td className="px-3 py-1.5 font-medium">
                                  {formatDateBn(row.date)}
                                  <span className="ml-1.5 text-[10px] text-[var(--cream-dim)]">
                                    ({row.date})
                                  </span>
                                </td>
                                <td className="px-3 py-1.5 text-right font-semibold text-[var(--gold-soft)]">
                                  {row.unique}
                                </td>
                                <td className="px-3 py-1.5 text-right text-[var(--cream-dim)]">
                                  {row.total}
                                </td>
                              </tr>
                            ))
                          : analytics.monthly.map((row) => (
                              <tr key={row.month} className="hover:bg-white/[0.03]">
                                <td className="px-3 py-1.5 font-medium">{row.month}</td>
                                <td className="px-3 py-1.5 text-right font-semibold text-emerald-300">
                                  {row.unique}
                                </td>
                                <td className="px-3 py-1.5 text-right text-[var(--cream-dim)]">
                                  {row.total}
                                </td>
                              </tr>
                            ))}
                      </tbody>
                    </table>
                  </div>
                </>
              ) : (
                <p className="text-xs text-[var(--cream-dim)]">
                  অ্যানালিটিক্স ডেটা লোড করা যায়নি। রিফ্রেশ বাটনে ক্লিক করুন।
                </p>
              )}
            </section>

            <section className="panel space-y-3 p-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-bold">দ্রুত মডিউল কন্ট্রোল</h2>
                  <p className="text-xs text-[var(--cream-dim)]">
                    যেকোনো পরিবর্তন করার পর নিচে সেভ ও কনফার্ম করতে হবে
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setTab("features")}
                  className="chip"
                >
                  সব দেখুন →
                </button>
              </div>
              <div className="grid gap-2.5 sm:grid-cols-2">
                <Toggle
                  label="ইফতার ঢেউ ম্যাপ"
                  checked={draft.features.showMap}
                  onChange={(v) =>
                    updateDraft((p) => ({ ...p, features: { ...p.features, showMap: v } }))
                  }
                />
                <Toggle
                  label="৩০ দিনের সূচি"
                  checked={draft.features.showSchedule}
                  onChange={(v) =>
                    updateDraft((p) => ({ ...p, features: { ...p.features, showSchedule: v } }))
                  }
                />
                <Toggle
                  label="রোজার অগ্রগতি"
                  checked={draft.features.showProgress}
                  onChange={(v) =>
                    updateDraft((p) => ({ ...p, features: { ...p.features, showProgress: v } }))
                  }
                />
                <Toggle
                  label="কার্ড জেনারেটর"
                  checked={draft.features.showCards}
                  onChange={(v) =>
                    updateDraft((p) => ({ ...p, features: { ...p.features, showCards: v } }))
                  }
                />
                <Toggle
                  label="জীবন্ত আকাশ অ্যানিমেশন"
                  checked={draft.features.skyAnimation}
                  onChange={(v) =>
                    updateDraft((p) => ({ ...p, features: { ...p.features, skyAnimation: v } }))
                  }
                />
                <Toggle
                  label="৩০ সেকেন্ডের আকাশ অ্যানিমেশন বাটন (হোম)"
                  checked={draft.features.skyCycleAnimation}
                  onChange={(v) =>
                    updateDraft((p) => ({
                      ...p,
                      features: { ...p.features, skyCycleAnimation: v },
                    }))
                  }
                />
                <Toggle
                  label="১০ সেকেন্ড ইফতার ঢেউ বাটন (ম্যাপ)"
                  checked={draft.features.mapIftarWaveAnimation}
                  onChange={(v) =>
                    updateDraft((p) => ({
                      ...p,
                      features: { ...p.features, mapIftarWaveAnimation: v },
                    }))
                  }
                />
                <Toggle
                  label="হোম নোটিশ ব্যানার"
                  checked={draft.branding.noticeEnabled}
                  onChange={(v) =>
                    updateDraft((p) => ({
                      ...p,
                      branding: { ...p.branding, noticeEnabled: v },
                    }))
                  }
                />
                <Toggle
                  label="পুশ নোটিফিকেশন চালু"
                  checked={draft.push.enabled}
                  onChange={(v) =>
                    updateDraft((p) => ({ ...p, push: { ...p.push, enabled: v } }))
                  }
                />
              </div>
            </section>

            <section className="panel space-y-2.5 p-4">
              <h2 className="text-base font-bold">দ্রুত শর্টকাট</h2>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <button
                  type="button"
                  onClick={() => setTab("times")}
                  className="btn-ghost !py-2.5 text-xs"
                >
                  ⏰ সময় এডিট
                </button>
                <button
                  type="button"
                  onClick={() => setTab("clock")}
                  className="btn-ghost !py-2.5 text-xs"
                >
                  📅 ক্যালেন্ডার
                </button>
                <button
                  type="button"
                  onClick={downloadBackup}
                  className="btn-ghost !py-2.5 text-xs"
                >
                  ⬇ JSON ব্যাকআপ
                </button>
                <button
                  type="button"
                  onClick={() => setTab("security")}
                  className="btn-ghost !py-2.5 text-xs"
                >
                  🔐 পাসওয়ার্ড
                </button>
              </div>
            </section>
          </>
        )}

        {/* ---------- ট্যাব ১: সময় ও জেলা ---------- */}
        {tab === "times" && (
          <>
            <section className="panel space-y-3 p-4">
              <div>
                <h2 className="text-base font-bold">সময় নির্ধারণ পদ্ধতি</h2>
                <p className="text-xs text-[var(--cream-dim)]">
                  পছন্দের পদ্ধতি বেছে নিয়ে নিচে সেভ নিশ্চিত করুন
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    ["district-wise", "জেলা ভিত্তিক (সরাসরি সময়)", "প্রতিটি জেলার ইফতার ও সেহরি সরাসরি সেট করুন"],
                    ["calculated", "স্বয়ংক্রিয় হিসাব", "Karachi পদ্ধতিতে অটো হিসাব"],
                  ] as [ScheduleMethod, string, string][]
                ).map(([m, title, sub]) => {
                  const isActive =
                    m === "calculated"
                      ? draft.ramadan.scheduleMethod === "calculated"
                      : draft.ramadan.scheduleMethod !== "calculated";
                  return (
                    <button
                      key={m}
                      type="button"
                      onClick={() =>
                        updateDraft((p) => ({
                          ...p,
                          ramadan: {
                            ...p.ramadan,
                            scheduleMethod: m,
                          },
                        }))
                      }
                      className={`rounded-2xl border p-3 text-left transition ${
                        isActive
                          ? "border-[var(--gold)] bg-[var(--emerald)]/35"
                          : "border-white/10 bg-black/20 hover:border-white/25"
                      }`}
                    >
                      <p className="text-xs font-bold">{title}</p>
                      <p className="mt-0.5 text-[11px] text-[var(--cream-dim)]">{sub}</p>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* জেলা ভিত্তিক সরাসরি সময় সেট (সব ৬৪ জেলার জন্য) */}
            {draft.ramadan.scheduleMethod !== "calculated" && (
              <section className="panel space-y-3.5 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-bold">
                      {activeDistrictForTimes.bn} জেলার {draft.ramadan.ramadanDays} দিনের সূচি
                    </h2>
                    <p className="text-[11px] text-[var(--cream-dim)]">
                      আগে বিভাগ ও জেলা বেছে নিন, তারপর সময় বা - / + দিয়ে ঠিক করে সেভ করুন
                    </p>
                  </div>
                  <span className="chip">
                    সেট করা: {dayRows.filter((r) => r.isOverridden).length}/{draft.ramadan.ramadanDays}
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="admin-division-select"
                      className="mb-1 block text-[11px] font-semibold text-[var(--cream-dim)]"
                    >
                      ১. বিভাগ নির্বাচন ({DIVISIONS.length}টি)
                    </label>
                    <select
                      id="admin-division-select"
                      className="field !py-2 text-sm"
                      value={activeDivision.slug}
                      onChange={(e) => handleDivisionChange(e.target.value)}
                    >
                      {DIVISIONS.map((v) => (
                        <option key={v.slug} value={v.slug}>
                          {v.bn} বিভাগ ({districtsOfDivision(v.slug).length})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="admin-district-select"
                      className="mb-1 block text-[11px] font-semibold text-[var(--cream-dim)]"
                    >
                      ২. {activeDivision.bn} বিভাগের জেলা ({divisionDistricts.length}টি)
                    </label>
                    <select
                      id="admin-district-select"
                      className="field !py-2 text-sm"
                      value={activeDistrictForTimes.slug}
                      onChange={(e) => setEditDistrictSlug(e.target.value)}
                    >
                      {divisionDistricts.map((d) => (
                        <option key={d.slug} value={d.slug}>
                          {d.bn} ({d.en})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="max-h-[28rem] space-y-2.5 overflow-y-auto pr-1">
                  {dayRows.map((row) => (
                    <div
                      key={row.day}
                      className={`rounded-2xl border p-3 ${
                        row.isOverridden
                          ? "border-[var(--gold)]/50 bg-[var(--emerald)]/20"
                          : "border-white/10 bg-black/20"
                      }`}
                    >
                      <div className="mb-2 flex items-center justify-between text-xs">
                        <span className="font-bold">
                          {row.day} রোজা{" "}
                          <span className="font-normal text-[var(--cream-dim)]">
                            ({row.date.slice(5)})
                          </span>
                        </span>
                        {row.isOverridden && (
                          <span className="text-[10px] font-semibold text-[var(--gold-soft)]">
                            সেট করা আছে
                          </span>
                        )}
                      </div>

                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <div>
                          <label className="mb-1 block text-[10px] text-[var(--cream-dim)]">
                            সেহরি শেষ
                          </label>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              aria-label={`${row.day} রোজার সেহরি ১ মিনিট কমান`}
                              onClick={() => nudgeDistrictDayTime(row.day, "sehri", -1)}
                              className="btn-ghost !min-h-0 !rounded-xl !px-2.5 !py-1.5 text-sm font-bold"
                            >
                              -
                            </button>
                            <input
                              type="time"
                              className="field min-w-0 flex-1 !rounded-xl !px-2 !py-1 text-center text-xs"
                              value={row.sehri}
                              onChange={(e) => setDistrictDayTime(row.day, "sehri", e.target.value)}
                            />
                            <button
                              type="button"
                              aria-label={`${row.day} রোজার সেহরি ১ মিনিট বাড়ান`}
                              onClick={() => nudgeDistrictDayTime(row.day, "sehri", 1)}
                              className="btn-ghost !min-h-0 !rounded-xl !px-2.5 !py-1.5 text-sm font-bold"
                            >
                              +
                            </button>
                          </div>
                        </div>

                        <div>
                          <label className="mb-1 block text-[10px] text-[var(--cream-dim)]">
                            ইফতার
                          </label>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              aria-label={`${row.day} রোজার ইফতার ১ মিনিট কমান`}
                              onClick={() => nudgeDistrictDayTime(row.day, "iftar", -1)}
                              className="btn-ghost !min-h-0 !rounded-xl !px-2.5 !py-1.5 text-sm font-bold"
                            >
                              -
                            </button>
                            <input
                              type="time"
                              className="field min-w-0 flex-1 !rounded-xl !px-2 !py-1 text-center text-xs"
                              value={row.iftar}
                              onChange={(e) => setDistrictDayTime(row.day, "iftar", e.target.value)}
                            />
                            <button
                              type="button"
                              aria-label={`${row.day} রোজার ইফতার ১ মিনিট বাড়ান`}
                              onClick={() => nudgeDistrictDayTime(row.day, "iftar", 1)}
                              className="btn-ghost !min-h-0 !rounded-xl !px-2.5 !py-1.5 text-sm font-bold"
                            >
                              +
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={requestSaveDistrictSchedule}
                  disabled={saving}
                  className="btn-gold w-full text-xs"
                >
                  ✓ {activeDistrictForTimes.bn} জেলার সময়সূচি সেভ ও কনফার্ম করুন
                </button>
              </section>
            )}

            {draft.ramadan.scheduleMethod === "calculated" && (
              <section className="panel p-4 text-xs leading-relaxed text-[var(--cream-dim)]">
                স্বয়ংক্রিয় Karachi পদ্ধতি চালু আছে — প্রতিটি জেলার অক্ষাংশ ও দ্রাঘিমাংশ অনুযায়ী সময় হিসাব হচ্ছে।
                প্রতিটি জেলার ইফতার ও সেহরি সরাসরি সেট করতে উপরের &quot;জেলা ভিত্তিক&quot; কার্ড বেছে নিয়ে সেভ করুন।
              </section>
            )}
          </>
        )}

        {/* ---------- ট্যাব ২: ক্যালেন্ডার ও রিমাইন্ডার ---------- */}
        {tab === "clock" && (
          <>
            <section className="panel space-y-3 p-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-bold">রমজান ক্যালেন্ডার ও রিমাইন্ডার</h2>
                <span className="chip">অরিজিনাল সময়</span>
              </div>
              <div>
                <label className="block text-xs text-[var(--cream-dim)]">১ম রমজানের তারিখ</label>
                <input
                  type="date"
                  className="field mt-1"
                  value={draft.ramadan.ramadanStart}
                  onChange={(e) => {
                    if (!isValidIsoDate(e.target.value)) return;
                    updateDraft((p) => ({
                      ...p,
                      ramadan: { ...p.ramadan, ramadanStart: e.target.value },
                    }));
                  }}
                />
                <div className="mt-2 flex gap-2">
                  <button type="button" onClick={() => shiftStartDate(0)} className="pill-tab">
                    আজ ১ম রোজা
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-[var(--cream-dim)]">মোট দিন</label>
                  <select
                    className="field mt-1"
                    value={draft.ramadan.ramadanDays}
                    onChange={(e) => {
                      const nextDays = Number(e.target.value) === 29 ? 29 : 30;
                      updateDraft((p) => ({
                        ...p,
                        ramadan: { ...p.ramadan, ramadanDays: nextDays },
                      }));
                    }}
                  >
                    <option value={30}>30 দিন</option>
                    <option value={29}>29 দিন</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-[var(--cream-dim)]">রিমাইন্ডার (মিনিট আগে)</label>
                  <input
                    type="number"
                    min={1}
                    max={60}
                    className="field mt-1"
                    value={draft.ramadan.reminderMinutesBefore}
                    onChange={(e) =>
                      updateDraft((p) => ({
                        ...p,
                        ramadan: {
                          ...p.ramadan,
                          reminderMinutesBefore: Number(e.target.value) || 10,
                        },
                      }))
                    }
                  />
                </div>
              </div>
            </section>

            {/* ---------- পুশ নোটিফিকেশন কন্ট্রোল ---------- */}
            <section className="panel space-y-3 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold">🔔 পুশ নোটিফিকেশন কন্ট্রোল</h2>
                  <p className="text-[11px] text-[var(--cream-dim)]">
                    অ্যাপ বন্ধ থাকলেও জেলা অনুযায়ী সেহরি ও ইফতারের পুশ অ্যালার্ট
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="chip">সাবস্ক্রাইবার: {pushStats?.subscriberCount ?? 0}</span>
                  <button
                    type="button"
                    onClick={() => void loadPushStats()}
                    className="btn-ghost !min-h-0 !px-2.5 !py-1 text-[11px]"
                    title="রিফ্রেশ করুন"
                  >
                    ↻
                  </button>
                </div>
              </div>

              {pushStats?.districtCounts && pushStats.districtCounts.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-white/10 bg-black/20 px-3 py-2 text-[11px]">
                  <span className="text-[var(--cream-dim)]">জেলাভিত্তিক:</span>
                  {pushStats.districtCounts.map((d) => (
                    <span key={d.slug} className="chip">
                      {d.bn}: {d.count}
                    </span>
                  ))}
                </div>
              )}

              <div className="grid gap-2.5 sm:grid-cols-2">
                <Toggle
                  label="পুশ নোটিফিকেশন চালু রাখুন"
                  hint="বন্ধ করলে হোমের 🔔 বাটন ও অটো পুশ বন্ধ থাকবে"
                  checked={draft.push.enabled}
                  onChange={(v) =>
                    updateDraft((p) => ({ ...p, push: { ...p.push, enabled: v } }))
                  }
                />
                <Toggle
                  label="আগাম রিমাইন্ডার পুশ"
                  hint={`${draft.ramadan.reminderMinutesBefore} মিনিট আগে সতর্কতা পাঠাবে`}
                  checked={draft.push.notifyPreReminder}
                  onChange={(v) =>
                    updateDraft((p) => ({ ...p, push: { ...p.push, notifyPreReminder: v } }))
                  }
                />
                <Toggle
                  label="সেহরি শেষ হওয়ার পুশ"
                  hint="ঠিক সেহরি শেষের সময় নোটিফিকেশন যাবে"
                  checked={draft.push.notifyOnSehriEnd}
                  onChange={(v) =>
                    updateDraft((p) => ({ ...p, push: { ...p.push, notifyOnSehriEnd: v } }))
                  }
                />
                <Toggle
                  label="ইফতার শুরু হওয়ার পুশ"
                  hint="ঠিক ইফতার শুরু হলে নোটিফিকেশন যাবে"
                  checked={draft.push.notifyOnIftar}
                  onChange={(v) =>
                    updateDraft((p) => ({ ...p, push: { ...p.push, notifyOnIftar: v } }))
                  }
                />
              </div>

              <div className="space-y-2 rounded-2xl border border-white/10 bg-black/20 p-3">
                <p className="text-xs font-bold">কাস্টম / টেস্ট পুশ পাঠান</p>
                <input
                  className="field !py-2 text-xs"
                  placeholder="শিরোনাম (Title)"
                  value={pushTitle}
                  maxLength={80}
                  onChange={(e) => setPushTitle(e.target.value)}
                />
                <input
                  className="field !py-2 text-xs"
                  placeholder="বার্তা (Message)"
                  value={pushBody}
                  maxLength={200}
                  onChange={(e) => setPushBody(e.target.value)}
                />
                <button
                  type="button"
                  onClick={requestSendPush}
                  disabled={pushSending}
                  className="btn-gold w-full text-xs"
                >
                  {pushSending ? "পাঠানো হচ্ছে..." : "📤 সব সাবস্ক্রাইবারকে টেস্ট/কাস্টম পুশ পাঠান"}
                </button>
              </div>

              {pushError && (
                <p className="rounded-xl border border-red-400/40 bg-red-500/15 px-3 py-2 text-[11px] text-red-200">
                  {pushError}
                </p>
              )}

              {pushStats?.cronSecret && (
                <div className="space-y-1.5 rounded-2xl border border-white/10 bg-black/20 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-[var(--gold-soft)]">
                      অটো-পুশ Cron URL (প্রতি ১ মিনিটে সেট করুন)
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const url = `${window.location.origin}/api/push/cron?secret=${pushStats.cronSecret}`;
                        void navigator.clipboard?.writeText(url);
                        showToast("Cron URL কপি হয়েছে");
                      }}
                      className="chip"
                    >
                      কপি করুন
                    </button>
                  </div>
                  <p className="break-all rounded-xl bg-black/30 px-2.5 py-1.5 font-mono text-[10px] text-[var(--cream-dim)]">
                    {typeof window !== "undefined"
                      ? `${window.location.origin}/api/push/cron?secret=${pushStats.cronSecret}`
                      : `/api/push/cron?secret=${pushStats.cronSecret}`}
                  </p>
                  <p className="text-[10.5px] leading-relaxed text-[var(--cream-dim)]">
                    অ্যাপ বন্ধ থাকলেও অটো পুশ পাঠাতে ফ্রি cron-job.org বা Upstash QStash-এ এই লিংকটি প্রতি ১ মিনিটে হিট করুন।
                  </p>
                </div>
              )}
            </section>
          </>
        )}

        {/* ---------- ট্যাব ৩: থিম, ফিচার ও ব্র্যান্ডিং ---------- */}
        {tab === "features" && (
          <>
            <section className="panel space-y-3 p-4">
              <h2 className="text-base font-bold">অ্যাপ থিম ({APP_THEMES.length}টি আধুনিক থিম)</h2>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                {APP_THEMES.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() =>
                      updateDraft((p) => ({ ...p, features: { ...p.features, theme: t.id } }))
                    }
                    className={`rounded-2xl border p-2.5 text-center transition ${
                      draft.features.theme === t.id
                        ? "border-[var(--gold)] bg-white/10"
                        : "border-white/10 bg-black/20 hover:border-white/25"
                    }`}
                  >
                    <span
                      className="mx-auto block h-6 w-6 rounded-full border border-white/40"
                      style={{
                        background: `linear-gradient(135deg, ${t.accent}, ${t.primary})`,
                      }}
                    />
                    <span className="mt-1.5 block text-[11px] font-semibold">{t.label}</span>
                  </button>
                ))}
              </div>
            </section>

            <section className="panel space-y-3 p-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold">আকাশের মোড (স্বয়ংক্রিয় বা স্থায়ী)</h2>
                  <p className="text-xs text-[var(--cream-dim)]">
                    স্বয়ংক্রিয় রাখলে সময়ের সাথে বদলাবে, অথবা নির্দিষ্ট মোড ফিক্স করে দিন
                  </p>
                </div>
                <span className="chip">{activeSkyObj.label}</span>
              </div>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
                {SKY_MODES.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() =>
                      updateDraft((p) => ({ ...p, demo: { ...p.demo, skyOverride: m.id } }))
                    }
                    className={`rounded-2xl border p-2.5 text-center transition ${
                      draft.demo.skyOverride === m.id
                        ? "border-[var(--gold)] bg-white/10"
                        : "border-white/10 bg-black/20 hover:border-white/25"
                    }`}
                  >
                    <span
                      className="mx-auto block h-6 w-6 rounded-full border border-white/40"
                      style={{ background: m.gradient }}
                    />
                    <span className="mt-1.5 block text-[11px] font-semibold">{m.label}</span>
                    <span className="mt-0.5 block text-[9px] text-[var(--cream-dim)]">{m.hint}</span>
                  </button>
                ))}
              </div>

              {/* ৩০ সেকেন্ডের সকাল -> রাত -> সকাল লাইভ প্রিভিউ ও টগল */}
              {(() => {
                const pMin = getSkyCycleMinutes(skyPreviewElapsedMs, 380);
                const pPhase = getSkyPhaseForMinutes(pMin, { fajr: 325, sunrise: 380, maghrib: 1074 });
                const pLabel =
                  pPhase === "dawn"
                    ? "ভোর"
                    : pPhase === "day"
                      ? "দিন"
                      : pPhase === "sunset"
                        ? "সূর্যাস্ত"
                        : "রাত";
                const sec = Math.floor(skyPreviewElapsedMs / 1000);
                const pct = Math.round((skyPreviewElapsedMs / SKY_CYCLE_DURATION_MS) * 100);
                return (
                  <div className="mt-2 space-y-2.5 rounded-2xl border border-white/15 bg-black/25 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-bold">৩০ সেকেন্ডের দিন-রাত আকাশ অ্যানিমেশন</p>
                        <p className="text-[10.5px] text-[var(--cream-dim)]">
                          সকাল → রাত → সকাল সম্পূর্ণ পরিবর্তন (৩০ সেকেন্ড)
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSkyPreviewPlaying((s) => !s)}
                        className="btn-gold !min-h-0 !px-3 !py-1.5 text-[11px]"
                      >
                        {skyPreviewPlaying ? "⏸ থামান" : "▶ ৩০ সেকেন্ডের প্রিভিউ"}
                      </button>
                    </div>

                    <div className={`sky sky-${pPhase} relative h-36 overflow-hidden rounded-xl border border-white/15`}>
                      <Sky
                        phase={pPhase}
                        skyOverride="auto"
                        minutes={pMin}
                        sunrise={380}
                        maghrib={1074}
                      />
                      <div className="relative z-10 flex h-full flex-col justify-between p-2.5 text-[11px]">
                        <div className="flex items-center justify-between">
                          <span className="chip">{pLabel}</span>
                          <span className="chip">{sec}s / 30s</span>
                        </div>
                        <div className="h-1.5 overflow-hidden rounded-full bg-black/35">
                          <div
                            className="h-full rounded-full bg-[var(--gold)] transition-all duration-150"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    </div>

                    <Toggle
                      label="হোম UI-তে ৩০ সেকেন্ডের দিন-রাত বাটন দেখান"
                      checked={draft.features.skyCycleAnimation}
                      onChange={(v) =>
                        updateDraft((p) => ({
                          ...p,
                          features: { ...p.features, skyCycleAnimation: v },
                        }))
                      }
                    />
                  </div>
                );
              })()}
            </section>

            <section className="panel space-y-2.5 p-4">
              <h2 className="text-base font-bold">মডিউল ও ফিচার কন্ট্রোল</h2>
              <div className="grid gap-2.5 sm:grid-cols-2">
                <Toggle
                  label="ইফতার ঢেউ লাইভ ম্যাপ"
                  checked={draft.features.showMap}
                  onChange={(v) =>
                    updateDraft((p) => ({ ...p, features: { ...p.features, showMap: v } }))
                  }
                />
                <Toggle
                  label="৩০ দিনের সূচি ট্যাব"
                  checked={draft.features.showSchedule}
                  onChange={(v) =>
                    updateDraft((p) => ({ ...p, features: { ...p.features, showSchedule: v } }))
                  }
                />
                <Toggle
                  label="রোজার অগ্রগতি"
                  checked={draft.features.showProgress}
                  onChange={(v) =>
                    updateDraft((p) => ({ ...p, features: { ...p.features, showProgress: v } }))
                  }
                />
                <Toggle
                  label="কার্ড জেনারেটর"
                  checked={draft.features.showCards}
                  onChange={(v) =>
                    updateDraft((p) => ({ ...p, features: { ...p.features, showCards: v } }))
                  }
                />
                <Toggle
                  label="সেহরি ও ইফতারের দোয়া"
                  checked={draft.features.showDuas}
                  onChange={(v) =>
                    updateDraft((p) => ({ ...p, features: { ...p.features, showDuas: v } }))
                  }
                />
                <Toggle
                  label="রিমাইন্ডার বাটন"
                  checked={draft.features.showReminder}
                  onChange={(v) =>
                    updateDraft((p) => ({ ...p, features: { ...p.features, showReminder: v } }))
                  }
                />
                <Toggle
                  label="জীবন্ত আকাশ অ্যানিমেশন"
                  checked={draft.features.skyAnimation}
                  onChange={(v) =>
                    updateDraft((p) => ({ ...p, features: { ...p.features, skyAnimation: v } }))
                  }
                />
                <Toggle
                  label="৩০ সেকেন্ডের আকাশ অ্যানিমেশন বাটন (হোম)"
                  checked={draft.features.skyCycleAnimation}
                  onChange={(v) =>
                    updateDraft((p) => ({
                      ...p,
                      features: { ...p.features, skyCycleAnimation: v },
                    }))
                  }
                />
                <Toggle
                  label="১০ সেকেন্ড ইফতার ঢেউ বাটন (ম্যাপ)"
                  checked={draft.features.mapIftarWaveAnimation}
                  onChange={(v) =>
                    updateDraft((p) => ({
                      ...p,
                      features: { ...p.features, mapIftarWaveAnimation: v },
                    }))
                  }
                />
              </div>
            </section>

            <section className="panel space-y-3 p-4">
              <h2 className="text-base font-bold">ব্র্যান্ডিং, নোটিশ ও কার্ড QR</h2>
              <Toggle
                label="হোম নোটিশ ব্যানার"
                checked={draft.branding.noticeEnabled}
                onChange={(v) =>
                  updateDraft((p) => ({ ...p, branding: { ...p.branding, noticeEnabled: v } }))
                }
              />
              <div>
                <label className="block text-xs text-[var(--cream-dim)]">নোটিশ টেক্সট</label>
                <input
                  className="field mt-1"
                  value={draft.branding.noticeText}
                  onChange={(e) =>
                    updateDraft((p) => ({
                      ...p,
                      branding: { ...p.branding, noticeText: e.target.value },
                    }))
                  }
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs text-[var(--cream-dim)]">অ্যাপ নাম (EN)</label>
                  <input
                    className="field mt-1"
                    value={draft.branding.appName}
                    onChange={(e) =>
                      updateDraft((p) => ({
                        ...p,
                        branding: { ...p.branding, appName: e.target.value },
                      }))
                    }
                  />
                </div>
                <div>
                  <label className="block text-xs text-[var(--cream-dim)]">ডেভেলপার নাম</label>
                  <input
                    className="field mt-1"
                    value={draft.branding.developer}
                    onChange={(e) =>
                      updateDraft((p) => ({
                        ...p,
                        branding: { ...p.branding, developer: e.target.value },
                      }))
                    }
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs text-[var(--cream-dim)]">বাংলা শিরোনাম</label>
                <input
                  className="field mt-1"
                  value={draft.branding.appNameBn}
                  onChange={(e) =>
                    updateDraft((p) => ({
                      ...p,
                      branding: { ...p.branding, appNameBn: e.target.value },
                    }))
                  }
                />
              </div>
              <div>
                <div className="flex items-center justify-between">
                  <label className="block text-xs text-[var(--cream-dim)]">
                    কার্ড QR কোড লিংক (Card Page URL)
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      updateDraft((p) => ({
                        ...p,
                        branding: {
                          ...p.branding,
                          cardQrUrl: `${window.location.origin}/?view=cards`,
                        },
                      }))
                    }
                    className="chip"
                  >
                    বর্তমান লিংক
                  </button>
                </div>
                <input
                  type="url"
                  className="field mt-1"
                  placeholder="খালি রাখলে অটো বর্তমান সাইট/?view=cards হবে"
                  value={draft.branding.cardQrUrl}
                  onChange={(e) =>
                    updateDraft((p) => ({
                      ...p,
                      branding: { ...p.branding, cardQrUrl: e.target.value },
                    }))
                  }
                />
              </div>
            </section>

            <section className="panel space-y-3 p-4">
              <div>
                <h2 className="text-base font-bold">ফুটার সূত্র ও ডিসক্লেইমার (সব পেজে)</h2>
                <p className="text-xs text-[var(--cream-dim)]">
                  অ্যাপের সব পেজের নিচে সময়ের সূত্র ও চাঁদ দেখার ডিসক্লেইমার দেখান বা লুকান
                </p>
              </div>
              <Toggle
                label="ফুটারে সময়ের সূত্র দেখান"
                hint="সব পেজের নিচে সূত্র (যেমন: ইসলামিক ফাউন্ডেশন) দেখাবে"
                checked={draft.branding.sourceEnabled}
                onChange={(v) =>
                  updateDraft((p) => ({ ...p, branding: { ...p.branding, sourceEnabled: v } }))
                }
              />
              <div>
                <label className="block text-xs text-[var(--cream-dim)]">অফিসিয়াল সময়ের সূত্র</label>
                <input
                  className="field mt-1"
                  placeholder="যেমন: ইসলামিক ফাউন্ডেশন বাংলাদেশ"
                  value={draft.branding.sourceText}
                  onChange={(e) =>
                    updateDraft((p) => ({
                      ...p,
                      branding: { ...p.branding, sourceText: e.target.value },
                    }))
                  }
                />
              </div>
              <Toggle
                label="ফুটারে ডিসক্লেইমার দেখান"
                hint="চূড়ান্ত সময় প্রকাশ না হওয়া পর্যন্ত সম্ভাব্য সময় সতর্কবার্তা দেখাবে"
                checked={draft.branding.disclaimerEnabled}
                onChange={(v) =>
                  updateDraft((p) => ({
                    ...p,
                    branding: { ...p.branding, disclaimerEnabled: v },
                  }))
                }
              />
              <div>
                <label className="block text-xs text-[var(--cream-dim)]">ডিসক্লেইমার টেক্সট</label>
                <textarea
                  className="field mt-1 min-h-20 text-sm"
                  placeholder="চাঁদ দেখার ওপর নির্ভরশীল — সম্ভাব্য তারিখ ও সময়সূচি..."
                  value={draft.branding.disclaimerText}
                  onChange={(e) =>
                    updateDraft((p) => ({
                      ...p,
                      branding: { ...p.branding, disclaimerText: e.target.value },
                    }))
                  }
                />
              </div>
            </section>
          </>
        )}

        {/* ---------- ট্যাব ৪: দোয়া, ব্যাকআপ ও নিরাপত্তা ---------- */}
        {tab === "security" && (
          <>
            <section className="panel space-y-3 p-4">
              <h2 className="text-base font-bold">সেহরির নিয়ত / দোয়া</h2>
              <div>
                <label className="block text-xs text-[var(--cream-dim)]">আরবি</label>
                <textarea
                  dir="rtl"
                  className="field mt-1 min-h-20 text-sm"
                  value={draft.duas.sehriArabic}
                  onChange={(e) =>
                    updateDraft((p) => ({
                      ...p,
                      duas: { ...p.duas, sehriArabic: e.target.value },
                    }))
                  }
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--cream-dim)]">বাংলা উচ্চারণ</label>
                <textarea
                  className="field mt-1 min-h-20 text-sm"
                  value={draft.duas.sehriPronunciation}
                  onChange={(e) =>
                    updateDraft((p) => ({
                      ...p,
                      duas: { ...p.duas, sehriPronunciation: e.target.value },
                    }))
                  }
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--cream-dim)]">বাংলা অর্থ</label>
                <textarea
                  className="field mt-1 min-h-20 text-sm"
                  value={draft.duas.sehriMeaning}
                  onChange={(e) =>
                    updateDraft((p) => ({
                      ...p,
                      duas: { ...p.duas, sehriMeaning: e.target.value },
                    }))
                  }
                />
              </div>
            </section>

            <section className="panel space-y-3 p-4">
              <h2 className="text-base font-bold">ইফতারের দোয়া</h2>
              <div>
                <label className="block text-xs text-[var(--cream-dim)]">আরবি</label>
                <textarea
                  dir="rtl"
                  className="field mt-1 min-h-16 text-sm"
                  value={draft.duas.iftarArabic}
                  onChange={(e) =>
                    updateDraft((p) => ({
                      ...p,
                      duas: { ...p.duas, iftarArabic: e.target.value },
                    }))
                  }
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--cream-dim)]">বাংলা উচ্চারণ</label>
                <textarea
                  className="field mt-1 min-h-16 text-sm"
                  value={draft.duas.iftarPronunciation}
                  onChange={(e) =>
                    updateDraft((p) => ({
                      ...p,
                      duas: { ...p.duas, iftarPronunciation: e.target.value },
                    }))
                  }
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--cream-dim)]">বাংলা অর্থ</label>
                <textarea
                  className="field mt-1 min-h-16 text-sm"
                  value={draft.duas.iftarMeaning}
                  onChange={(e) =>
                    updateDraft((p) => ({
                      ...p,
                      duas: { ...p.duas, iftarMeaning: e.target.value },
                    }))
                  }
                />
              </div>
            </section>

            {/* অ্যাডমিন নিরাপত্তা */}
            <form onSubmit={handleCredentialsSubmit} autoComplete="off" className="panel space-y-3 p-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold">🔐 অ্যাডমিন ইমেইল ও পাসওয়ার্ড</h2>
                <span className="chip">{currentAdminEmail}</span>
              </div>
              <div>
                <label className="block text-xs text-[var(--cream-dim)]">বর্তমান পাসওয়ার্ড</label>
                <input
                  type="password"
                  required
                  autoComplete="new-password"
                  className="field mt-1"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--cream-dim)]">অ্যাডমিন ইমেইল</label>
                <input
                  type="email"
                  required
                  autoComplete="off"
                  className="field mt-1"
                  value={nextEmail}
                  onChange={(e) => setNextEmail(e.target.value)}
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--cream-dim)]">
                  নতুন পাসওয়ার্ড (ঐচ্ছিক, কমপক্ষে 6 অক্ষর)
                </label>
                <input
                  type="password"
                  autoComplete="new-password"
                  className="field mt-1"
                  placeholder="বদলাতে না চাইলে খালি রাখুন"
                  value={nextPassword}
                  onChange={(e) => setNextPassword(e.target.value)}
                />
              </div>
              <button type="submit" disabled={saving} className="btn-gold w-full text-xs">
                ইমেইল / পাসওয়ার্ড পরিবর্তন করুন
              </button>
            </form>

            <section className="panel grid grid-cols-2 gap-2.5 p-4">
              <button type="button" onClick={downloadBackup} className="btn-ghost text-xs">
                ⬇ JSON ব্যাকআপ
              </button>
              <button
                type="button"
                onClick={() =>
                  setPendingConfirm({
                    title: "সব সেটিংস ডিফল্ট রিসেট করবেন?",
                    description:
                      "আপনার সব কাস্টম সময়সূচি, থিম, নোটিশ ও দোয়া পরিবর্তন মুছে প্রাথমিক ডিফল্ট অবস্থায় ফিরে যাবে।",
                    confirmLabel: "হ্যাঁ, রিসেট করুন",
                    tone: "danger",
                    onConfirm: () =>
                      runAction("reset", undefined, "প্রাথমিক ডিফল্ট সেটিংস রিসেট হয়েছে"),
                  })
                }
                className="btn-ghost border-red-400/35 text-xs text-red-200"
              >
                ↺ ডিফল্ট রিসেট
              </button>
            </section>
          </>
        )}
      </main>

      {/* স্টিকি বটম সেভ বার — পরিবর্তন থাকলে দেখাবে */}
      {hasUnsavedChanges && (
        <div className="fixed inset-x-0 bottom-4 z-40 px-4">
          <div className="mx-auto flex w-full max-w-2xl items-center justify-between gap-3 rounded-2xl border border-[var(--gold)]/60 bg-[var(--emerald-deep)]/95 px-4 py-3 shadow-2xl backdrop-blur-md">
            <div className="min-w-0">
              <p className="text-xs font-bold text-[var(--gold-soft)]">
                {changedSections.length}টি সেকশনে অসংরক্ষিত পরিবর্তন
              </p>
              <p className="truncate text-[11px] text-[var(--cream-dim)]">
                {changedSections.join(" · ")}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={requestDiscardDraft}
                disabled={saving}
                className="btn-ghost !min-h-0 !px-3 !py-2 text-xs"
              >
                বাতিল
              </button>
              <button
                type="button"
                onClick={requestSaveDraft}
                disabled={saving}
                className="btn-gold !min-h-0 !px-4 !py-2 text-xs"
              >
                সেভ ও আপডেট
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ইউনিফাইড কনফার্মেশন মডাল */}
      {pendingConfirm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="admin-confirm-title"
          onClick={() => !saving && setPendingConfirm(null)}
        >
          <div
            className="panel w-full max-w-sm space-y-4 border border-white/15 p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              <h3 id="admin-confirm-title" className="text-base font-bold">
                {pendingConfirm.title}
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-[var(--cream-dim)]">
                {pendingConfirm.description}
              </p>
            </div>

            {pendingConfirm.details && pendingConfirm.details.length > 0 && (
              <ul className="space-y-1 rounded-2xl border border-white/10 bg-black/25 px-3.5 py-2.5 text-xs text-[var(--gold-soft)]">
                {pendingConfirm.details.map((item) => (
                  <li key={item}>• {item}</li>
                ))}
              </ul>
            )}

            <div className="flex gap-2.5">
              <button
                type="button"
                disabled={saving}
                onClick={() => setPendingConfirm(null)}
                className="btn-ghost flex-1 text-xs"
              >
                ফিরে যান
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={async () => {
                  const action = pendingConfirm.onConfirm;
                  setPendingConfirm(null);
                  await action();
                }}
                className={`flex-1 text-xs ${
                  pendingConfirm.tone === "danger"
                    ? "btn-ghost border-red-400/60 bg-red-500/20 font-bold text-red-100"
                    : "btn-gold"
                }`}
              >
                {saving ? "অপেক্ষা করুন..." : pendingConfirm.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
