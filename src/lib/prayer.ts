import { CONFIG } from "./config";

/**
 * সূর্যের অবস্থান থেকে নামাজের সময় হিসাব।
 * পদ্ধতি: University of Islamic Sciences, Karachi (ফজর/এশা ১৮°, হানাফি আসর)।
 * সব সময় ঢাকার ঘড়ি (UTC+6) অনুযায়ী, মধ্যরাত থেকে মিনিটে ফেরত আসে।
 */

const D2R = Math.PI / 180;
const R2D = 180 / Math.PI;
const sin = (d: number) => Math.sin(d * D2R);
const cos = (d: number) => Math.cos(d * D2R);
const tan = (d: number) => Math.tan(d * D2R);
const asin = (x: number) => Math.asin(x) * R2D;
const acos = (x: number) => Math.acos(x) * R2D;
const atan = (x: number) => Math.atan(x) * R2D;
const atan2 = (y: number, x: number) => Math.atan2(y, x) * R2D;
const fixAngle = (a: number) => ((a % 360) + 360) % 360;
const fixHour = (h: number) => ((h % 24) + 24) % 24;

/** Julian day (দুপুর ধরে) */
function julianDay(year: number, month: number, day: number): number {
  if (month <= 2) {
    year -= 1;
    month += 12;
  }
  const a = Math.floor(year / 100);
  const b = 2 - a + Math.floor(a / 4);
  return Math.floor(365.25 * (year + 4716)) + Math.floor(30.6001 * (month + 1)) + day + b - 1524.5;
}

/** সূর্যের declination ও equation of time */
function sunPosition(jd: number): { declination: number; equation: number } {
  const d = jd - 2451545.0;
  const g = fixAngle(357.529 + 0.98560028 * d);
  const q = fixAngle(280.459 + 0.98564736 * d);
  const l = fixAngle(q + 1.915 * sin(g) + 0.02 * sin(2 * g));
  const e = 23.439 - 0.00000036 * d;
  const ra = fixHour(atan2(cos(e) * sin(l), cos(l)) / 15);
  const declination = asin(sin(e) * sin(l));
  const equation = q / 15 - ra;
  return { declination, equation };
}

export interface DayTimes {
  /** সবই মধ্যরাত থেকে মিনিট (ঢাকার সময়) */
  fajr: number;
  sunrise: number;
  dhuhr: number;
  asr: number;
  maghrib: number; // সূর্যাস্ত
  isha: number;
  sehriEnd: number;
  iftar: number;
}

/**
 * নির্দিষ্ট তারিখ (ঢাকার ক্যালেন্ডার তারিখ) ও জায়গার জন্য সময় হিসাব।
 * @param isoDate "YYYY-MM-DD"
 */
export function calculateDayTimes(isoDate: string, lat: number, lon: number): DayTimes {
  const [y, m, d] = isoDate.split("-").map(Number);
  const jd = julianDay(y, m, d) - lon / (15 * 24);
  const { declination, equation } = sunPosition(jd);
  const noon = fixHour(12 - equation); // স্থানীয় সৌর দুপুর (ঘণ্টা)

  // সূর্য নির্দিষ্ট কোণে পৌঁছানোর সময় (দুপুর থেকে ঘণ্টা ব্যবধান)
  const hourAngle = (angle: number): number => {
    const cosH =
      (-sin(angle) - sin(declination) * sin(lat)) / (cos(declination) * cos(lat));
    return acos(Math.min(1, Math.max(-1, cosH))) / 15;
  };

  const fajr = noon - hourAngle(CONFIG.fajrAngle);
  const sunrise = noon - hourAngle(0.833);
  const dhuhr = noon;
  const asrAngle = -atan(1 / (CONFIG.asrFactor + tan(Math.abs(lat - declination))));
  const asr = noon + hourAngle(asrAngle);
  const maghrib = noon + hourAngle(0.833);
  const isha = noon + hourAngle(CONFIG.ishaAngle);

  // স্থানীয় সৌর সময় -> ঢাকার ঘড়ি: + UTC offset - দ্রাঘিমার সময়
  const toDhakaMinutes = (hours: number) =>
    fixHour(hours + CONFIG.utcOffsetHours - lon / 15) * 60;

  const fajrMin = toDhakaMinutes(fajr);
  const maghribMin = toDhakaMinutes(maghrib);
  return {
    fajr: fajrMin,
    sunrise: toDhakaMinutes(sunrise),
    dhuhr: toDhakaMinutes(dhuhr),
    asr: toDhakaMinutes(asr),
    maghrib: maghribMin,
    isha: toDhakaMinutes(isha),
    sehriEnd: fajrMin + CONFIG.sehriEndOffsetMinutes,
    iftar: maghribMin + CONFIG.iftarOffsetMinutes,
  };
}
