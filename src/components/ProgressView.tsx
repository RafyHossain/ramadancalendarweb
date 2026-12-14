"use client";

import type { District } from "@/lib/districts";
import { getProgress } from "@/lib/ramadan";
import { bn } from "@/lib/format";
import type { SiteState } from "@/lib/site-state";

export default function ProgressView({
  district,
  now,
  state,
}: {
  district: District;
  now: Date;
  state: SiteState;
}) {
  const progress = getProgress(district, now, state);
  const totalDays = state.ramadan.ramadanDays;
  const pct = Math.round((progress.completed / totalDays) * 100);

  return (
    <section className="mx-auto w-full max-w-md px-4 pb-4">
      <div className="mt-1 grid grid-cols-2 gap-3 text-center">
        <div className="panel px-4 py-4">
          <p className="text-4xl font-bold text-[var(--gold-soft)]">{bn(progress.completed)}</p>
          <p className="mt-1 text-xs text-[var(--cream-dim)]">সম্পন্ন রোজা</p>
        </div>
        <div className="panel px-4 py-4">
          <p className="text-4xl font-bold">{bn(progress.remaining)}</p>
          <p className="mt-1 text-xs text-[var(--cream-dim)]">বাকি রোজা</p>
        </div>
      </div>

      <div className="panel mt-3 px-4 py-4">
        <div className="flex items-center justify-between text-sm">
          <span className="text-[var(--cream-dim)]">অগ্রগতি</span>
          <span className="font-bold text-[var(--gold-soft)]">{bn(pct)}%</span>
        </div>
        <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-black/30">
          <div
            className="h-full rounded-full bg-gradient-to-r from-[var(--emerald)] to-[var(--gold)] transition-all duration-700"
            style={{ width: `${pct}%` }}
          />
        </div>

        <div className="mt-4 grid grid-cols-6 gap-2">
          {Array.from({ length: totalDays }, (_, i) => i + 1).map((day) => {
            const done = day <= progress.completed;
            const isToday = day === progress.todayDay && !progress.todayIftarPassed;
            return (
              <div
                key={day}
                className={`flex aspect-square flex-col items-center justify-center rounded-2xl border text-xs ${
                  done
                    ? "border-[var(--gold)] bg-[var(--gold)]/20 font-bold text-[var(--gold-soft)]"
                    : isToday
                      ? "border-white bg-[var(--emerald)] font-bold text-white"
                      : "border-white/10 bg-black/20 text-[var(--cream-dim)]"
                }`}
              >
                <span>{done ? "✓" : bn(day)}</span>
                {isToday && <span className="text-[9px] leading-none">আজ</span>}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
