"use client";

import type { SiteState } from "@/lib/site-state";

export type View = "home" | "map" | "schedule" | "progress" | "cards";

const ALL_ITEMS: { view: View; label: string; icon: React.ReactNode }[] = [
  {
    view: "home",
    label: "হোম",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 10.5 12 3l9 7.5" /><path d="M5 9.5V21h14V9.5" /><path d="M9.5 21v-6h5v6" /></svg>
    ),
  },
  {
    view: "map",
    label: "ম্যাপ",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 21s-7-5.6-7-11a7 7 0 0 1 14 0c0 5.4-7 11-7 11z" /><circle cx="12" cy="10" r="2.8" /></svg>
    ),
  },
  {
    view: "schedule",
    label: "সূচি",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="5" width="18" height="16" rx="2.5" /><path d="M3 10h18M8 3v4M16 3v4" /></svg>
    ),
  },
  {
    view: "progress",
    label: "অগ্রগতি",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3.5 2" /></svg>
    ),
  },
  {
    view: "cards",
    label: "কার্ড",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="5" width="18" height="14" rx="2.5" /><circle cx="8.5" cy="10" r="1.8" /><path d="m4 18 5-5 3.5 3.5L17 12l3 3.5" /></svg>
    ),
  },
];

export default function BottomNav({
  view,
  onChange,
  features,
  developer = "Rafy",
}: {
  view: View;
  onChange: (v: View) => void;
  features: SiteState["features"];
  developer?: string;
}) {
  const items = ALL_ITEMS.filter((item) => {
    if (item.view === "map") return features.showMap;
    if (item.view === "schedule") return features.showSchedule;
    if (item.view === "progress") return features.showProgress;
    if (item.view === "cards") return features.showCards;
    return true;
  });

  return (
    <nav className="bottom-nav" aria-label="মূল মেনু">
      <div
        className="grid gap-1 p-1.5"
        style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}
      >
        {items.map((item) => (
          <button
            key={item.view}
            onClick={() => onChange(item.view)}
            aria-current={view === item.view ? "page" : undefined}
            className={`nav-item ${view === item.view ? "active" : ""}`}
          >
            {item.icon}
            <span>{item.label}</span>
          </button>
        ))}
      </div>
      <div className="border-t border-[var(--line)] py-1 text-center text-[10px] tracking-wide text-[var(--cream-dim)]">
        Developed by <span className="font-semibold text-[var(--gold-soft)]">{developer || "Rafy"}</span>
      </div>
    </nav>
  );
}
