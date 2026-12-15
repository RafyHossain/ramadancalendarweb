"use client";

import { useEffect, useMemo, useState } from "react";
import { DISTRICTS, DIVISIONS, districtsOfDivision, divisionBySlug, type District } from "@/lib/districts";
import { dhakaNow, diffDays, getCountdown, getRamadanDay } from "@/lib/ramadan";
import { bn, formatCountdownBn, formatDateBn, formatRamadanDayBn, formatTimeBn } from "@/lib/format";
import type { SiteState } from "@/lib/site-state";

const W = 460;
const H = 620;
const R = 19;

// বাংলাদেশের ভৌগোলিক বাউন্ডিং বক্স
const LON_MIN = 88.0;
const LON_MAX = 92.7;
const LAT_MIN = 20.72;
const LAT_MAX = 26.65;
const PAD_X = 24;
const PAD_Y = 24;

function project(lat: number, lon: number): { x: number; y: number } {
  const x = PAD_X + ((lon - LON_MIN) / (LON_MAX - LON_MIN)) * (W - PAD_X * 2);
  const y = PAD_Y + (1 - (lat - LAT_MIN) / (LAT_MAX - LAT_MIN)) * (H - PAD_Y * 2);
  return { x, y };
}

const BD_BORDER: [number, number][] = [
  [26.63, 88.42],
  [26.42, 88.78],
  [26.28, 89.18],
  [26.26, 89.55],
  [26.02, 89.86],
  [25.55, 89.84],
  [25.24, 89.94],
  [25.18, 90.45],
  [25.17, 90.98],
  [25.18, 91.68],
  [25.15, 92.32],
  [24.85, 92.52],
  [24.48, 92.24],
  [24.16, 91.85],
  [24.08, 91.32],
  [23.62, 91.36],
  [23.16, 91.58],
  [23.75, 92.05],
  [23.52, 92.44],
  [22.65, 92.46],
  [21.75, 92.62],
  [21.24, 92.34],
  [20.75, 92.33],
  [21.18, 92.08],
  [21.85, 91.88],
  [22.34, 91.74],
  [22.74, 91.42],
  [22.72, 90.96],
  [22.15, 90.76],
  [21.86, 90.32],
  [21.76, 89.82],
  [21.66, 89.15],
  [22.38, 88.92],
  [23.14, 88.88],
  [23.66, 88.68],
  [23.84, 88.55],
  [24.16, 88.78],
  [24.42, 88.34],
  [24.68, 88.04],
  [24.98, 88.34],
  [25.25, 88.86],
  [25.66, 88.48],
  [25.98, 88.14],
  [26.32, 88.24],
];

const SPLIT: Record<string, [string, string]> = {
  brahmanbaria: ["ব্রাহ্মণ", "বাড়িয়া"],
  chapainawabganj: ["চাঁপাই", "নবাবগঞ্জ"],
  khagrachhari: ["খাগড়া", "ছড়ি"],
  moulvibazar: ["মৌলভী", "বাজার"],
  narayanganj: ["নারায়ণ", "গঞ্জ"],
  kishoreganj: ["কিশোর", "গঞ্জ"],
  gopalganj: ["গোপাল", "গঞ্জ"],
  lalmonirhat: ["লালমনি", "রহাট"],
  thakurgaon: ["ঠাকুর", "গাঁও"],
  chuadanga: ["চুয়া", "ডাঙ্গা"],
  narsingdi: ["নর", "সিংদী"],
  shariatpur: ["শরীয়ত", "পুর"],
  bandarban: ["বান্দর", "বান"],
  "coxs-bazar": ["কক্স", "বাজার"],
  lakshmipur: ["লক্ষ্মী", "পুর"],
  rangamati: ["রাঙ্গা", "মাটি"],
  jhenaidah: ["ঝিনাই", "দহ"],
  satkhira: ["সাত", "ক্ষীরা"],
  joypurhat: ["জয়পুর", "হাট"],
  sirajganj: ["সিরাজ", "গঞ্জ"],
  patuakhali: ["পটুয়া", "খালী"],
  sunamganj: ["সুনাম", "গঞ্জ"],
  gaibandha: ["গাই", "বান্ধা"],
  kurigram: ["কুড়ি", "গ্রাম"],
  nilphamari: ["নীলফা", "মারী"],
  panchagarh: ["পঞ্চগড়", ""],
  jamalpur: ["জামাল", "পুর"],
  mymensingh: ["ময়মন", "সিংহ"],
  netrokona: ["নেত্র", "কোণা"],
  faridpur: ["ফরিদ", "পুর"],
  madaripur: ["মাদারী", "পুর"],
  manikganj: ["মানিক", "গঞ্জ"],
  munshiganj: ["মুন্সী", "গঞ্জ"],
  dinajpur: ["দিনাজ", "পুর"],
  habiganj: ["হবিগঞ্জ", ""],
  bagerhat: ["বাগের", "হাট"],
  pirojpur: ["পিরোজ", "পুর"],
  chattogram: ["চট্ট", "গ্রাম"],
  rajshahi: ["রাজ", "শাহী"],
  barishal: ["বরি", "শাল"],
  tangail: ["টাঙ্গাইল", ""],
  bogura: ["বগুড়া", ""],
  naogaon: ["নওগাঁ", ""],
  natore: ["নাটোর", ""],
  pabna: ["পাবনা", ""],
  khulna: ["খুলনা", ""],
  kushtia: ["কুষ্টিয়া", ""],
  jashore: ["যশোর", ""],
  magura: ["মাগুরা", ""],
  meherpur: ["মেহের", "পুর"],
  narail: ["নড়াইল", ""],
  barguna: ["বরগুনা", ""],
  bhola: ["ভোলা", ""],
  jhalokati: ["ঝাল", "কাঠি"],
  chandpur: ["চাঁদপুর", ""],
  cumilla: ["কুমিল্লা", ""],
  noakhali: ["নোয়া", "খালী"],
  feni: ["ফেনী", ""],
  gazipur: ["গাজীপুর", ""],
  rajbari: ["রাজ", "বাড়ী"],
  rangpur: ["রংপুর", ""],
  sherpur: ["শেরপুর", ""],
  sylhet: ["সিলেট", ""],
  dhaka: ["ঢাকা", ""],
};

interface Bubble {
  district: District;
  x: number;
  y: number;
  ax: number;
  ay: number;
}

export const IFTAR_WAVE_DURATION_MS = 10_000;

/**
 * ১০ সেকেন্ডের (10,000ms) ম্যাপ ইফতার ঢেউয়ের জন্য পূর্ব (maxX) -> পশ্চিম (minX) X-অবস্থান রিটার্ন করে।
 */
export function getEastToWestWaveX(minX: number, maxX: number, elapsedMs: number): number {
  const frac =
    (((elapsedMs % IFTAR_WAVE_DURATION_MS) + IFTAR_WAVE_DURATION_MS) % IFTAR_WAVE_DURATION_MS) /
    IFTAR_WAVE_DURATION_MS;
  const startX = maxX + 12;
  const endX = minX - 12;
  return startX - frac * (startX - endX);
}

export function isDistrictLit(sehriEnd: number, iftar: number, minutes: number): boolean {
  const m = ((minutes % 1440) + 1440) % 1440;
  return m < sehriEnd || m >= iftar;
}

export function getMapDayStatus(
  ramadanStart: string,
  ramadanDays: number,
  dhakaDate: string,
): { rawDayIndex: number; dayIndex: number; isActive: boolean } {
  const rawDayIndex = diffDays(ramadanStart, dhakaDate) + 1;
  const isActive = rawDayIndex >= 1 && rawDayIndex <= ramadanDays;
  const dayIndex = Math.min(ramadanDays, Math.max(1, rawDayIndex));
  return { rawDayIndex, dayIndex, isActive };
}

function layoutBubbles(): Bubble[] {
  const bubbles: Bubble[] = DISTRICTS.map((d) => {
    const p = project(d.lat, d.lon);
    return { district: d, x: p.x, y: p.y, ax: p.x, ay: p.y };
  });

  for (let iter = 0; iter < 650; iter++) {
    for (let i = 0; i < bubbles.length; i++) {
      for (let j = i + 1; j < bubbles.length; j++) {
        const a = bubbles[i], b = bubbles[j];
        let dx = b.x - a.x, dy = b.y - a.y;
        let dist = Math.hypot(dx, dy);
        const min = R * 2 + 2;
        if (dist < min) {
          if (dist < 0.01) {
            dx = (i - j) || 1;
            dy = 0.5;
            dist = Math.hypot(dx, dy);
          }
          const push = ((min - dist) / dist) * 0.45;
          a.x -= dx * push;
          a.y -= dy * push;
          b.x += dx * push;
          b.y += dy * push;
        }
      }
    }
    bubbles.forEach((b) => {
      b.x += (b.ax - b.x) * 0.032;
      b.y += (b.ay - b.y) * 0.032;
      b.x = Math.min(W - R - 4, Math.max(R + 4, b.x));
      b.y = Math.min(H - R - 4, Math.max(R + 4, b.y));
    });
  }
  return bubbles;
}

interface Props {
  district: District;
  now: Date;
  state: SiteState;
}

export default function DistrictMap({ district, now, state }: Props) {
  const bubbles = useMemo(layoutBubbles, []);
  const borderPath = useMemo(() => {
    return (
      BD_BORDER.map(([lat, lon], idx) => {
        const { x, y } = project(lat, lon);
        return `${idx === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
      }).join(" ") + " Z"
    );
  }, []);

  const [detail, setDetail] = useState<District>(district);
  const [divFilter, setDivFilter] = useState<string>("all");
  const [zoomScale, setZoomScale] = useState<number>(1);
  const dh = dhakaNow(now);
  const totalDays = state.ramadan.ramadanDays;
  const { rawDayIndex, dayIndex, isActive: isRamadanActive } = getMapDayStatus(
    state.ramadan.ramadanStart,
    totalDays,
    dh.date,
  );

  useEffect(() => {
    setDetail(district);
  }, [district]);

  const districtTimes = useMemo(() => {
    const map = new Map<string, { sehriEnd: number; iftar: number }>();
    let minSehri = 1440;
    let maxSehri = 0;
    let minIftar = 1440;
    let maxIftar = 0;
    for (const d of DISTRICTS) {
      const t = getRamadanDay(d, dayIndex, state);
      map.set(d.slug, { sehriEnd: t.sehriEnd, iftar: t.iftar });
      if (t.sehriEnd < minSehri) minSehri = t.sehriEnd;
      if (t.sehriEnd > maxSehri) maxSehri = t.sehriEnd;
      if (t.iftar < minIftar) minIftar = t.iftar;
      if (t.iftar > maxIftar) maxIftar = t.iftar;
    }
    return { map, minSehri, maxSehri, minIftar, maxIftar };
  }, [dayIndex, state]);

  const waveEnabled = state.features.mapIftarWaveAnimation;
  const [waveElapsedMs, setWaveElapsedMs] = useState<number | null>(null);
  const wavePlaying = waveEnabled && waveElapsedMs !== null;

  useEffect(() => {
    if (!waveEnabled) setWaveElapsedMs(null);
  }, [waveEnabled]);

  const isWaveRunning = waveElapsedMs !== null;
  useEffect(() => {
    if (!waveEnabled || !isWaveRunning) return;
    const start = performance.now();
    let raf = 0;
    let lastUpdate = 0;
    const tick = (t: number) => {
      const elapsed = t - start;
      if (elapsed >= IFTAR_WAVE_DURATION_MS) {
        setWaveElapsedMs(null);
        return;
      }
      if (t - lastUpdate >= 45) {
        lastUpdate = t;
        setWaveElapsedMs(elapsed);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [waveEnabled, isWaveRunning]);

  const bubbleBounds = useMemo(() => {
    const xs = bubbles.map((b) => b.x);
    return { minX: Math.min(...xs), maxX: Math.max(...xs) };
  }, [bubbles]);

  const waveLineX = useMemo(() => {
    if (wavePlaying) {
      return getEastToWestWaveX(bubbleBounds.minX, bubbleBounds.maxX, waveElapsedMs ?? 0);
    }
    if (!isRamadanActive) return null;
    const inIftarWindow =
      dh.minutes >= districtTimes.minIftar - 3 && dh.minutes <= districtTimes.maxIftar + 3;
    const inSehriWindow =
      dh.minutes >= districtTimes.minSehri - 3 && dh.minutes <= districtTimes.maxSehri + 3;
    if (!inIftarWindow && !inSehriWindow) return null;
    const [lo, hi] = inIftarWindow
      ? [districtTimes.minIftar, districtTimes.maxIftar]
      : [districtTimes.minSehri, districtTimes.maxSehri];
    const u = Math.min(1, Math.max(0, (dh.minutes - lo) / Math.max(1, hi - lo)));
    const rightX = project(23.5, 92.3).x;
    const leftX = project(23.5, 88.2).x;
    return rightX - u * (rightX - leftX);
  }, [wavePlaying, waveElapsedMs, bubbleBounds, isRamadanActive, dh.minutes, districtTimes]);

  // বিভাগ সিলেক্ট বা জুম বাটনে চাপ দিলে ম্যাপ স্মার্টভাবে জুম হবে (যাতে সব জেলার নাম বড় ও স্পষ্ট দেখা যায়)
  const viewBox = useMemo(() => {
    if (divFilter !== "all") {
      const group = bubbles.filter((b) => b.district.division === divFilter);
      if (group.length > 0) {
        const pad = 42;
        const minX = Math.min(...group.map((b) => b.x)) - pad;
        const maxX = Math.max(...group.map((b) => b.x)) + pad;
        const minY = Math.min(...group.map((b) => b.y)) - pad;
        const maxY = Math.max(...group.map((b) => b.y)) + pad;
        let vw = Math.max(190, maxX - minX);
        let vh = Math.max(255, maxY - minY);
        const ratio = W / H;
        if (vw / vh > ratio) vh = vw / ratio;
        else vw = vh * ratio;
        const cx = (minX + maxX) / 2;
        const cy = (minY + maxY) / 2;
        const vx = Math.max(0, Math.min(W - vw, cx - vw / 2));
        const vy = Math.max(0, Math.min(H - vh, cy - vh / 2));
        return `${vx.toFixed(1)} ${vy.toFixed(1)} ${vw.toFixed(1)} ${vh.toFixed(1)}`;
      }
    }
    if (zoomScale > 1) {
      const sel = bubbles.find((b) => b.district.slug === detail.slug);
      const cx = sel?.x ?? W / 2;
      const cy = sel?.y ?? H / 2;
      const vw = W / zoomScale;
      const vh = H / zoomScale;
      const vx = Math.max(0, Math.min(W - vw, cx - vw / 2));
      const vy = Math.max(0, Math.min(H - vh, cy - vh / 2));
      return `${vx.toFixed(1)} ${vy.toFixed(1)} ${vw.toFixed(1)} ${vh.toFixed(1)}`;
    }
    return `0 0 ${W} ${H}`;
  }, [divFilter, zoomScale, bubbles, detail.slug]);

  const nowMin = ((dh.minutes % 1440) + 1440) % 1440;
  const iftarStartedCount =
    wavePlaying && waveLineX !== null
      ? bubbles.filter((b) => b.x >= waveLineX).length
      : isRamadanActive
        ? bubbles.filter((b) => {
            const t = districtTimes.map.get(b.district.slug)!;
            return nowMin >= t.iftar;
          }).length
        : 0;
  const sehriEndedCount = isRamadanActive
    ? bubbles.filter((b) => {
        const t = districtTimes.map.get(b.district.slug)!;
        return nowMin >= t.sehriEnd;
      }).length
    : 0;

  const detailTimes = districtTimes.map.get(detail.slug)!;
  const detailLit = isRamadanActive && isDistrictLit(detailTimes.sehriEnd, detailTimes.iftar, dh.minutes);
  const detailCountdown = getCountdown(detail, now, state);
  const detailDay = detailCountdown.today ?? getRamadanDay(detail, dayIndex, state);
  const remainingSeconds = Math.max(0, (detailCountdown.targetEpochMs - now.getTime()) / 1000);
  const divisionDistricts = divFilter !== "all" ? districtsOfDivision(divFilter) : [];

  return (
    <section className="mx-auto w-full max-w-md px-4 pb-4">
      {/* বিভাগ ফিল্টার — ট্যাপ করলে সেই বিভাগে অটো-জুম হবে */}
      <div className="no-scrollbar mt-1 flex gap-2 overflow-x-auto pb-1">
        <button
          onClick={() => {
            setDivFilter("all");
            setZoomScale(1);
          }}
          className={`pill-tab ${divFilter === "all" ? "active" : ""}`}
        >
          সব ({bn(64)})
        </button>
        {DIVISIONS.map((div) => (
          <button
            key={div.slug}
            onClick={() => {
              setDivFilter(div.slug);
              setZoomScale(1);
            }}
            className={`pill-tab ${divFilter === div.slug ? "active" : ""}`}
          >
            {div.bn}
          </button>
        ))}
      </div>

      {/* দ্রুত জেলা বাছাই পিল */}
      {divisionDistricts.length > 0 && (
        <div className="no-scrollbar mt-2 flex gap-1.5 overflow-x-auto pb-1">
          {divisionDistricts.map((d) => (
            <button
              key={d.slug}
              type="button"
              onClick={() => setDetail(d)}
              className={`rounded-full border px-2.5 py-1 text-[11px] font-medium whitespace-nowrap transition ${
                d.slug === detail.slug
                  ? "border-[var(--gold)] bg-[var(--emerald)] text-white"
                  : "border-white/15 bg-black/25 text-[var(--cream-dim)]"
              }`}
            >
              {d.bn}
            </button>
          ))}
        </div>
      )}

      {/* বাংলাদেশের মানচিত্র */}
      <div className="panel relative mt-3 overflow-hidden p-2.5">
        {waveEnabled && (
          <div className="mb-2 flex justify-center">
            <button
              type="button"
              onClick={() => setWaveElapsedMs((prev) => (prev === null ? 0 : null))}
              className="btn-gold !min-h-0 !rounded-full !px-3.5 !py-1.5 text-[11px]"
            >
              {wavePlaying
                ? `⏹ থামান · ${Math.min(10, Math.ceil((waveElapsedMs ?? 0) / 1000))}s / 10s`
                : "▶ ১০ সেকেন্ড ইফতার ঢেউ দেখুন"}
            </button>
          </div>
        )}
        <div className="mb-1.5 flex items-center justify-between px-1 text-[10.5px] text-[var(--cream-dim)]">
          <span>← পশ্চিম (পরে)</span>
          <div className="flex items-center gap-3">
            <span className="flex items-center gap-1">
              <span className="inline-block h-2.5 w-2.5 rounded-full bg-[var(--gold)] shadow-[0_0_6px_rgba(94,234,212,0.8)]" />
              জ্বলছে (ইফতার)
            </span>
            <span className="flex items-center gap-1">
              <span className="inline-block h-2.5 w-2.5 rounded-full border border-white/30 bg-[#0e342d]" />
              নিভে আছে (রোজা)
            </span>
          </div>
          <span>পূর্ব (আগে) →</span>
        </div>

        {/* জুম কন্ট্রোল ও নির্বাচিত জেলা ব্যাজ */}
        <div className="relative">
          <div className="absolute right-2 top-2 z-10 flex items-center gap-1">
            {divFilter === "all" && (
              <>
                <button
                  type="button"
                  onClick={() => setZoomScale((z) => Math.min(2.6, Number((z + 0.6).toFixed(1))))}
                  aria-label="জুম ইন"
                  className="flex h-8 w-8 items-center justify-center rounded-full border border-white/20 bg-black/50 text-sm font-bold text-white backdrop-blur-md"
                >
                  +
                </button>
                <button
                  type="button"
                  onClick={() => setZoomScale((z) => Math.max(1, Number((z - 0.6).toFixed(1))))}
                  aria-label="জুম আউট"
                  className="flex h-8 w-8 items-center justify-center rounded-full border border-white/20 bg-black/50 text-sm font-bold text-white backdrop-blur-md"
                >
                  −
                </button>
              </>
            )}
            {(divFilter !== "all" || zoomScale > 1) && (
              <button
                type="button"
                onClick={() => {
                  setDivFilter("all");
                  setZoomScale(1);
                }}
                className="h-8 rounded-full border border-white/20 bg-black/55 px-2.5 text-[11px] font-semibold text-[var(--gold-soft)] backdrop-blur-md"
              >
                পূর্ণ ম্যাপ
              </button>
            )}
          </div>

          <svg viewBox={viewBox} className="h-auto w-full" role="img" aria-label="বাংলাদেশের জেলা ম্যাপ">
            <defs>
              <linearGradient id="bdFill" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="rgba(16, 185, 129, 0.14)" />
                <stop offset="100%" stopColor="rgba(14, 122, 95, 0.06)" />
              </linearGradient>
              <linearGradient id="waveLineGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="rgba(94, 234, 212, 0)" />
                <stop offset="50%" stopColor="rgba(94, 234, 212, 0.65)" />
                <stop offset="100%" stopColor="rgba(94, 234, 212, 0)" />
              </linearGradient>
            </defs>

            <path
              d={borderPath}
              fill="url(#bdFill)"
              stroke="rgba(94, 234, 212, 0.32)"
              strokeWidth="1.6"
              strokeLinejoin="round"
            />

            {waveLineX !== null && (
              <line
                x1={waveLineX}
                y1={16}
                x2={waveLineX}
                y2={H - 16}
                stroke="url(#waveLineGrad)"
                strokeWidth="2.4"
                strokeDasharray="5 4"
              />
            )}

            {bubbles.map(({ district: d, x, y }) => {
              const t = districtTimes.map.get(d.slug)!;
              const lit =
                wavePlaying && waveLineX !== null
                  ? x >= waveLineX
                  : isRamadanActive && isDistrictLit(t.sehriEnd, t.iftar, dh.minutes);
              const justChanged =
                wavePlaying && waveLineX !== null
                  ? Math.abs(x - waveLineX) <= 16
                  : isRamadanActive &&
                    (Math.abs(dh.minutes - t.iftar) <= 1.2 ||
                      Math.abs(dh.minutes - t.sehriEnd) <= 1.2);
              const selected = d.slug === detail.slug;
              const dimmed = divFilter !== "all" && d.division !== divFilter && !selected;
              const lines = SPLIT[d.slug] ?? [d.bn, ""];
              const isTwoLine = Boolean(lines[1]);
              return (
                <g
                  key={d.slug}
                  style={{ opacity: dimmed ? 0.16 : 1 }}
                  className={`map-bubble ${isTwoLine ? "two-line" : ""} ${lit ? "lit" : ""} ${selected ? "selected" : ""}`}
                  onClick={() => setDetail(d)}
                >
                  {justChanged && <circle cx={x} cy={y} r={R} className="map-pulse" />}
                  <circle cx={x} cy={y} r={R} className="node" />
                  {isTwoLine ? (
                    <>
                      <text x={x} y={y - 1.5}>{lines[0]}</text>
                      <text x={x} y={y + 8.5}>{lines[1]}</text>
                    </>
                  ) : (
                    <text x={x} y={y + 3}>{lines[0]}</text>
                  )}
                </g>
              );
            })}
          </svg>
        </div>

        <p className="mt-1 text-center text-[10.5px] text-[var(--cream-dim)]">
          {wavePlaying
            ? "✨ ১০ সেকেন্ড ইফতার ঢেউ চলছে · পূর্ব থেকে পশ্চিমে আলো ছড়াচ্ছে"
            : "নাম বড় করে দেখতে ওপরের বিভাগ ট্যাপ করুন অথবা `+` জুম চাপুন"}
        </p>
      </div>

      {/* লাইভ জেলা কাউন্টার: কয়টি জেলায় ইফতার শুরু ও সেহরি শেষ হয়েছে */}
      {!isRamadanActive && (
        <p className="mt-3 text-center text-[11px] font-medium text-[var(--gold-soft)]">
          {rawDayIndex < 1
            ? `রমজান শুরু হলে (${formatDateBn(state.ramadan.ramadanStart)}) লাইভ গণনা শুরু হবে`
            : "রমজান সমাপ্ত · ঈদ মোবারক"}
        </p>
      )}
      <div className="mt-3 grid grid-cols-2 gap-3">
        <div className="panel px-4 py-3.5 text-center">
          <p className="text-[11px] font-medium text-[var(--cream-dim)]">ইফতার শুরু হয়েছে</p>
          <p className="mt-1 text-2xl font-bold text-[var(--gold-soft)]" suppressHydrationWarning>
            {bn(iftarStartedCount)}
            <span className="text-sm font-normal text-[var(--cream-dim)]">/{bn(DISTRICTS.length)} জেলা</span>
          </p>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-black/30">
            <div
              className={`h-full rounded-full bg-[var(--gold)] transition-all ${wavePlaying ? "duration-75" : "duration-500"}`}
              style={{ width: `${Math.round((iftarStartedCount / DISTRICTS.length) * 100)}%` }}
            />
          </div>
        </div>

        <div className="panel px-4 py-3.5 text-center">
          <p className="text-[11px] font-medium text-[var(--cream-dim)]">সেহরি শেষ হয়েছে</p>
          <p className="mt-1 text-2xl font-bold" suppressHydrationWarning>
            {bn(sehriEndedCount)}
            <span className="text-sm font-normal text-[var(--cream-dim)]">/{bn(DISTRICTS.length)} জেলা</span>
          </p>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-black/30">
            <div
              className="h-full rounded-full bg-[var(--emerald)] transition-all duration-500"
              style={{ width: `${Math.round((sehriEndedCount / DISTRICTS.length) * 100)}%` }}
            />
          </div>
        </div>
      </div>

      {/* নির্বাচিত জেলার কার্ড */}
      <div className="panel mt-3 px-4 py-3.5" aria-live="polite">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold">{detail.bn} জেলা</h2>
            <p className="text-[11px] text-[var(--cream-dim)]">
              {divisionBySlug(detail.division)?.bn} বিভাগ · {formatDateBn(detailDay.date)}
            </p>
          </div>
          <span className="chip">
            {!isRamadanActive
              ? rawDayIndex < 1
                ? `🌙 ${formatRamadanDayBn(1)} · আসন্ন`
                : "✨ ঈদ মোবারক"
              : detailLit
                ? `✨ ${formatRamadanDayBn(detailDay.day)} · ইফতার`
                : `🌙 ${formatRamadanDayBn(detailDay.day)} · রোজা`}
          </span>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2.5 text-center">
          <div className="rounded-2xl bg-black/25 px-3 py-2.5">
            <p className="text-[11px] text-[var(--cream-dim)]">সেহরি শেষ</p>
            <p className="mt-0.5 text-lg font-bold">{formatTimeBn(detailDay.sehriEnd)}</p>
          </div>
          <div className="rounded-2xl bg-black/25 px-3 py-2.5">
            <p className="text-[11px] text-[var(--cream-dim)]">ইফতার</p>
            <p className="mt-0.5 text-lg font-bold text-[var(--gold-soft)]">{formatTimeBn(detailDay.iftar)}</p>
          </div>
        </div>
        <p className="mt-3 text-center text-[11px] text-[var(--cream-dim)]">{detailCountdown.label}</p>
        <p className="countdown-time text-center text-2xl font-bold" suppressHydrationWarning>
          {detailCountdown.phase === "after-ramadan" ? "ঈদ মোবারক" : formatCountdownBn(remainingSeconds)}
        </p>
      </div>
    </section>
  );
}
