/** 1..30 -> "1st রোজা", "2nd রোজা", "3rd রোজা", "4th রোজা", ... "30th রোজা" */
export function formatRamadanDayBn(day: number): string {
  const n = Math.trunc(day);
  const mod100 = Math.abs(n) % 100;
  let suffix = "th";
  if (mod100 < 11 || mod100 > 13) {
    const mod10 = Math.abs(n) % 10;
    if (mod10 === 1) suffix = "st";
    else if (mod10 === 2) suffix = "nd";
    else if (mod10 === 3) suffix = "rd";
  }
  return `${n}${suffix} রোজা`;
}

/** সব সংখ্যা ও কাউন্ট ইংরেজিতে দেখানো হয় */
export const bn = (value: string | number): string => String(value);

export const EN_MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export const EN_MONTHS_SHORT = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

export const EN_WEEKDAYS = [
  "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday",
];

export const BN_MONTHS = EN_MONTHS;
export const BN_WEEKDAYS = EN_WEEKDAYS;

/** "2027-02-09" -> "9 February 2027" (withYear=false -> "9 Feb") */
export function formatDateBn(isoDate: string, withYear = true): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  if (withYear) return `${d} ${EN_MONTHS[m - 1]} ${y}`;
  return `${d} ${EN_MONTHS_SHORT[m - 1]}`;
}

/** মিনিট (মধ্যরাত থেকে) -> "5:19 AM" */
export function formatTimeBn(minutes: number): string {
  const total = ((Math.round(minutes) % 1440) + 1440) % 1440;
  const h24 = Math.floor(total / 60);
  const m = total % 60;
  const suffix = h24 < 12 ? "AM" : "PM";
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${suffix}`;
}

export interface CountdownParts {
  months: number;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  totalDays: number;
}

/** সেকেন্ড -> মাস, দিন, ঘণ্টা, মিনিট, সেকেন্ড (১ মাস = ৩০ দিন হিসেবে) */
export function getCountdownParts(totalSeconds: number): CountdownParts {
  const s = Math.max(0, Math.floor(totalSeconds));
  const totalDays = Math.floor(s / 86400);
  const months = Math.floor(totalDays / 30);
  const days = totalDays % 30;
  const hours = Math.floor((s % 86400) / 3600);
  const minutes = Math.floor((s % 3600) / 60);
  const seconds = s % 60;
  return { months, days, hours, minutes, seconds, totalDays };
}

/** সেকেন্ড -> "04:42:46" (২৪ ঘণ্টার বেশি হলে মাস/দিন সহ) */
export function formatCountdownBn(totalSeconds: number): string {
  const { months, days, hours, minutes, seconds, totalDays } = getCountdownParts(totalSeconds);
  const pad = (n: number) => String(n).padStart(2, "0");
  const clock = `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  if (months > 0) return `${months} মাস ${days} দিন · ${clock}`;
  if (totalDays > 0) return `${days} দিন · ${clock}`;
  return clock;
}

/** বাকি সময় কথায়: "2 ঘণ্টা 15 মিনিট", অথবা ২৪ ঘণ্টা+ হলে মাস/দিন/ঘণ্টা/মিনিট/সেকেন্ড */
export function formatRemainingBn(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const { months, days, hours, minutes, seconds, totalDays } = getCountdownParts(s);
  if (months > 0) {
    return `${months} মাস ${days} দিন ${hours} ঘণ্টা ${minutes} মিনিট ${seconds} সেকেন্ড`;
  }
  if (totalDays > 0) {
    return `${days} দিন ${hours} ঘণ্টা ${minutes} মিনিট ${seconds} সেকেন্ড`;
  }
  if (hours > 0) return `${hours} ঘণ্টা ${minutes} মিনিট`;
  if (minutes > 0) return `${minutes} মিনিট`;
  return `${s} সেকেন্ড`;
}
