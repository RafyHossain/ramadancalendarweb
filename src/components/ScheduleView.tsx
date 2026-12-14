"use client";

import { useMemo, useState } from "react";
import type { District } from "@/lib/districts";
import { dhakaNow, diffDays, getSchedule, type RamadanDay } from "@/lib/ramadan";
import { bn, formatDateBn, formatRamadanDayBn, formatTimeBn, EN_WEEKDAYS } from "@/lib/format";
import type { SiteState } from "@/lib/site-state";

type ScheduleFilter = "all" | "remaining" | "done" | "1" | "2" | "3";

export type ScheduleDayStatus = "today" | "today-done" | "done" | "upcoming";

export function getScheduleDayStatus(
  day: RamadanDay,
  todayIndex: number,
  dhakaMinutes: number,
): ScheduleDayStatus {
  const isToday = day.day === todayIndex;
  const passed = day.day < todayIndex || (isToday && dhakaMinutes >= day.iftar);
  if (isToday) return passed ? "today-done" : "today";
  return passed ? "done" : "upcoming";
}

/** আজকের দিন সবার উপরে, এরপর বাকি রোজা, এবং নিচে সম্পন্ন রোজা */
export function orderScheduleTodayFirst(
  schedule: RamadanDay[],
  todayIndex: number,
  dhakaMinutes: number,
): RamadanDay[] {
  const todayAndRemaining: RamadanDay[] = [];
  const completed: RamadanDay[] = [];
  for (const day of schedule) {
    const st = getScheduleDayStatus(day, todayIndex, dhakaMinutes);
    if (st === "done") completed.push(day);
    else todayAndRemaining.push(day);
  }
  return [...todayAndRemaining, ...completed];
}

interface Props {
  district: District;
  selectedDay: number;
  now: Date;
  state: SiteState;
  onSelectDay: (day: number) => void;
}

export default function ScheduleView({
  district,
  selectedDay,
  now,
  state,
  onSelectDay,
}: Props) {
  const [filter, setFilter] = useState<ScheduleFilter>("all");
  const schedule = getSchedule(district, state);
  const dh = dhakaNow(now);
  const todayIndex = diffDays(state.ramadan.ramadanStart, dh.date) + 1;

  // উপরের কার্ডে সবসময় আজকের তারিখ/দিন থাকবে (রমজানের বাইরে হলে নিকটতম দিন)
  const clampedTodayIndex = Math.min(schedule.length, Math.max(1, todayIndex));
  const topDay = schedule[clampedTodayIndex - 1];
  const isInRamadan = todayIndex >= 1 && todayIndex <= schedule.length;
  const topStatus = getScheduleDayStatus(topDay, todayIndex, dh.minutes);

  const safeSelected = Math.min(schedule.length, Math.max(1, selectedDay));

  const counts = useMemo(() => {
    let done = 0;
    let remaining = 0;
    for (const d of schedule) {
      const st = getScheduleDayStatus(d, todayIndex, dh.minutes);
      if (st === "done" || st === "today-done") done++;
      if (st === "upcoming" || st === "today") remaining++;
    }
    return { done, remaining };
  }, [schedule, todayIndex, dh.minutes]);

  const rows = useMemo(() => {
    if (filter === "all") return orderScheduleTodayFirst(schedule, todayIndex, dh.minutes);
    if (filter === "remaining") {
      return schedule.filter((d) => {
        const st = getScheduleDayStatus(d, todayIndex, dh.minutes);
        return st === "today" || st === "upcoming";
      });
    }
    if (filter === "done") {
      return schedule.filter((d) => {
        const st = getScheduleDayStatus(d, todayIndex, dh.minutes);
        return st === "done" || st === "today-done";
      });
    }
    if (filter === "1") return schedule.filter((d) => d.day >= 1 && d.day <= 10);
    if (filter === "2") return schedule.filter((d) => d.day >= 11 && d.day <= 20);
    return schedule.filter((d) => d.day >= 21);
  }, [filter, schedule, todayIndex, dh.minutes]);

  const topWeekday = EN_WEEKDAYS[new Date(`${topDay.date}T00:00:00Z`).getUTCDay()];

  return (
    <section className="mx-auto w-full max-w-md px-4 pb-4">
      {/* আজকের তারিখ সবার উপরে স্থায়ী কার্ড */}
      <div className="panel mt-1 border-[var(--gold)]/45 p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-[var(--gold)] px-2.5 py-0.5 text-[11px] font-bold text-[#042f2e]">
              {isInRamadan ? "আজ" : todayIndex < 1 ? "১ম দিন" : "সমাপ্ত"}
            </span>
            <span className="text-sm font-bold">{formatRamadanDayBn(topDay.day)}</span>
          </div>
          <span className="text-xs text-[var(--cream-dim)]">
            {topWeekday} · {formatDateBn(topDay.date)}
          </span>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2.5 text-center">
          <div className="rounded-2xl bg-black/25 px-3 py-2.5">
            <p className="text-[11px] text-[var(--cream-dim)]">সেহরি শেষ</p>
            <p className="text-lg font-bold">{formatTimeBn(topDay.sehriEnd)}</p>
          </div>
          <div className="rounded-2xl bg-black/25 px-3 py-2.5">
            <p className="text-[11px] text-[var(--cream-dim)]">ইফতার</p>
            <p className="text-lg font-bold text-[var(--gold-soft)]">{formatTimeBn(topDay.iftar)}</p>
          </div>
        </div>

        <div className="mt-2.5 flex items-center justify-between text-[11px] text-[var(--cream-dim)]">
          <span>
            সম্পন্ন: <b className="text-[var(--gold-soft)]">{bn(counts.done)}</b> · বাকি:{" "}
            <b>{bn(counts.remaining)}</b>
          </span>
          <span className="font-semibold text-[var(--gold-soft)]">
            {topStatus === "today-done"
              ? "✓ আজকের রোজা সম্পন্ন"
              : topStatus === "today"
                ? "● আজকের রোজা চলছে"
                : topStatus === "done"
                  ? "✓ সম্পন্ন"
                  : "আসন্ন"}
          </span>
        </div>
      </div>

      {/* ফিল্টার ট্যাব */}
      <div className="no-scrollbar mt-3 flex gap-2 overflow-x-auto pb-1">
        {(
          [
            ["all", `সব (${bn(schedule.length)})`],
            ["remaining", `বাকি (${bn(counts.remaining)})`],
            ["done", `সম্পন্ন (${bn(counts.done)})`],
            ["1", "রহমত (1-10)"],
            ["2", "মাগফিরাত (11-20)"],
            ["3", `নাজাত (21-${bn(schedule.length)})`],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            onClick={() => setFilter(key)}
            className={`pill-tab ${filter === key ? "active" : ""}`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* সূচি টেবিল — আজ সবার উপরে, তারপর বাকি, নিচে সম্পন্ন */}
      <div className="panel mt-3 overflow-hidden">
        <div className="max-h-[55dvh] overflow-y-auto">
          <table className="schedule-table">
            <thead>
              <tr>
                <th>রোজা</th>
                <th>তারিখ</th>
                <th>সেহরি</th>
                <th>ইফতার</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && (
                <tr>
                  <td colSpan={4} className="py-6 text-xs text-[var(--cream-dim)]">
                    এই তালিকায় কোনো রোজা নেই
                  </td>
                </tr>
              )}
              {rows.map((day, idx) => {
                const status = getScheduleDayStatus(day, todayIndex, dh.minutes);
                const prevStatus =
                  idx > 0 ? getScheduleDayStatus(rows[idx - 1], todayIndex, dh.minutes) : null;
                const showDoneDivider =
                  filter === "all" && status === "done" && prevStatus !== "done";
                const weekday = EN_WEEKDAYS[new Date(`${day.date}T00:00:00Z`).getUTCDay()];
                const isToday = status === "today" || status === "today-done";
                const isDone = status === "done" || status === "today-done";

                return (
                  <FragmentRow
                    key={day.day}
                    day={day}
                    weekday={weekday}
                    isToday={isToday}
                    isDone={isDone}
                    isSelected={day.day === safeSelected}
                    showDoneDivider={showDoneDivider}
                    doneCount={counts.done}
                    onSelect={() => onSelectDay(day.day)}
                  />
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

function FragmentRow({
  day,
  weekday,
  isToday,
  isDone,
  isSelected,
  showDoneDivider,
  doneCount,
  onSelect,
}: {
  day: RamadanDay;
  weekday: string;
  isToday: boolean;
  isDone: boolean;
  isSelected: boolean;
  showDoneDivider: boolean;
  doneCount: number;
  onSelect: () => void;
}) {
  return (
    <>
      {showDoneDivider && (
        <tr className="schedule-divider">
          <td colSpan={4}>✓ সম্পন্ন হওয়া রোজা ({bn(doneCount)})</td>
        </tr>
      )}
      <tr
        onClick={onSelect}
        className={`${isSelected ? "selected" : ""} ${isToday ? "today" : ""} ${isDone ? "done" : ""}`}
      >
        <td>
          <div className="flex flex-col items-center gap-0.5">
            <span className="font-semibold">
              {isDone ? `✓ ${bn(day.day)}` : bn(day.day)}
            </span>
            {isToday ? (
              <span className="rounded-full bg-[var(--gold)] px-2 py-0.5 text-[9.5px] font-bold leading-none text-[#042f2e]">
                {isDone ? "আজ · সম্পন্ন" : "আজ"}
              </span>
            ) : isDone ? (
              <span className="text-[10px] font-medium text-[var(--gold-soft)]">সম্পন্ন</span>
            ) : (
              <span className="text-[10px] text-[var(--cream-dim)]">বাকি</span>
            )}
          </div>
        </td>
        <td>
          {formatDateBn(day.date, false)}
          <span className="block text-[11px] text-[var(--cream-dim)]">{weekday}</span>
        </td>
        <td>{formatTimeBn(day.sehriEnd)}</td>
        <td className="font-semibold text-[var(--gold-soft)]">{formatTimeBn(day.iftar)}</td>
      </tr>
    </>
  );
}
