"use client";

import { useMemo, useState } from "react";
import {
  DIVISIONS,
  districtBySlug,
  districtsOfDivision,
  divisionBySlug,
  findNearestDistrict,
  searchDistricts,
  type District,
} from "@/lib/districts";
import { bn } from "@/lib/format";

interface Props {
  open: boolean;
  district: District;
  onClose: () => void;
  onSelect: (district: District) => void;
}

/** জেলা নির্বাচন শিট: ১-ট্যাপ জনপ্রিয় শহর + অটো GPS + সার্চ + বিভাগ/জেলা */
export default function SettingsSheet({ open, district, onClose, onSelect }: Props) {
  const [query, setQuery] = useState("");
  const [division, setDivision] = useState("");
  const [locating, setLocating] = useState(false);
  const [locError, setLocError] = useState("");
  const results = useMemo(() => searchDistricts(query), [query]);
  const divisionDistricts = division ? districtsOfDivision(division) : [];

  if (!open) return null;

  const pick = (d: District) => {
    onSelect(d);
    setQuery("");
    setLocError("");
    onClose();
  };

  const detectLocation = () => {
    setLocError("");
    if (!("geolocation" in navigator)) {
      setLocError("এই ব্রাউজারে লোকেশন সাপোর্ট করে না।");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        pick(findNearestDistrict(pos.coords.latitude, pos.coords.longitude));
      },
      () => {
        setLocating(false);
        setLocError("লোকেশন পাওয়া যায়নি; নিচ থেকে জেলা বেছে নিন।");
      },
      { timeout: 8000, maximumAge: 60000 },
    );
  };

  return (
    <>
      <div className="sheet-overlay" onClick={onClose} aria-hidden />
      <div className="sheet" role="dialog" aria-modal="true" aria-label="জেলা নির্বাচন">
        <div className="px-5 pt-4">
          <div className="mx-auto mb-4 h-1.5 w-12 rounded-full bg-white/25" />
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold">জেলা নির্বাচন</h2>
            <button
              onClick={onClose}
              aria-label="বন্ধ করুন"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--line)] text-base"
            >
              ✕
            </button>
          </div>

          <div className="mt-3.5 flex items-center justify-between gap-3 rounded-2xl border border-[var(--line)] bg-black/20 px-4 py-3">
            <div>
              <p className="text-[11px] text-[var(--cream-dim)]">বর্তমান জেলা</p>
              <p className="text-sm font-bold">
                {district.bn}
                <span className="text-xs font-normal text-[var(--cream-dim)]">
                  {" "}· {divisionBySlug(district.division)?.bn}
                </span>
              </p>
            </div>
            <button
              type="button"
              onClick={detectLocation}
              disabled={locating}
              className="btn-gold shrink-0 !min-h-0 !px-3.5 !py-2 text-xs"
            >
              {locating ? "খুঁজছি..." : "📍 অটো লোকেশন"}
            </button>
          </div>

          {locError && <p className="mt-2 text-xs text-amber-200">{locError}</p>}

          {/* ১-ট্যাপ বিভাগীয় শহর */}
          <div className="no-scrollbar mt-3.5 flex gap-2 overflow-x-auto pb-1">
            {DIVISIONS.map((div) => {
              const city = districtBySlug(div.slug);
              if (!city) return null;
              return (
                <button
                  key={div.slug}
                  type="button"
                  onClick={() => pick(city)}
                  className={`pill-tab ${district.slug === city.slug ? "active" : ""}`}
                >
                  {city.bn}
                </button>
              );
            })}
          </div>

          <input
            id="district-search"
            className="field mt-3.5"
            type="search"
            placeholder="জেলা খুঁজুন — যেমন সিলেট বা Sylhet"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            autoComplete="off"
          />
          {query.trim() && (
            <ul className="mt-2 max-h-52 overflow-y-auto rounded-2xl border border-[var(--line)] bg-black/20">
              {results.length === 0 && (
                <li className="px-4 py-3 text-sm text-[var(--cream-dim)]">কোনো জেলা পাওয়া যায়নি</li>
              )}
              {results.map((d) => (
                <li key={d.slug}>
                  <button
                    onClick={() => pick(d)}
                    className="flex w-full items-center justify-between px-4 py-3 text-left transition hover:bg-white/5"
                  >
                    <span className="font-medium">{d.bn}</span>
                    <span className="text-xs text-[var(--gold-soft)]">
                      {divisionBySlug(d.division)?.bn} · {d.en}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          <div className="mt-4 grid grid-cols-2 gap-2.5">
            <select
              id="division-select"
              aria-label="বিভাগ বেছে নিন"
              className="field text-sm"
              value={division}
              onChange={(e) => setDivision(e.target.value)}
            >
              <option value="">বিভাগ ({bn(8)})</option>
              {DIVISIONS.map((d) => (
                <option key={d.slug} value={d.slug}>
                  {d.bn}
                </option>
              ))}
            </select>

            <select
              id="district-select"
              aria-label="জেলা বেছে নিন"
              className="field text-sm"
              disabled={!division}
              value=""
              onChange={(e) => {
                const d = districtBySlug(e.target.value);
                if (d) pick(d);
              }}
            >
              <option value="">{division ? "জেলা বাছুন" : "আগে বিভাগ"}</option>
              {divisionDistricts.map((d) => (
                <option key={d.slug} value={d.slug}>
                  {d.bn}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>
    </>
  );
}
