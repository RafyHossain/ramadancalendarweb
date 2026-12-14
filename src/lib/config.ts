function resolveSiteUrl(): string {
  const raw =
    process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : "") ||
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "") ||
    "https://ramadan-calendar.example.com";

  const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  try {
    return new URL(withScheme).toString().replace(/\/+$/, "");
  } catch {
    return "https://ramadan-calendar.example.com";
  }
}

/**
 * অ্যাপের মূল সেটিংস।
 * অফিসিয়াল সূচি এলে শুধু src/data/official-times.json বদলালেই হবে,
 * এখানে কোড বদলানোর দরকার নেই।
 */
export const CONFIG = {
  appName: "Ramadan Calendar",
  appNameBn: "রমজান ক্যালেন্ডার",
  developer: "Rafy",
  siteUrl: resolveSiteUrl(),

  /**
   * আনুমানিক রমজান শুরুর তারিখ (চাঁদ দেখার ওপর নির্ভরশীল)।
   * ২০২৭ সালে বাংলাদেশে ৮/৯ ফেব্রুয়ারি শুরু হতে পারে বলে ধারণা করা হচ্ছে।
   * official-times.json-এ ramadanStart দিলে সেটাই প্রাধান্য পাবে।
   */
  estimatedRamadanStart: "2027-02-09",
  ramadanDays: 30,

  /** বাংলাদেশের সময় অঞ্চল (UTC+6, DST নেই) */
  timeZone: "Asia/Dhaka",
  utcOffsetHours: 6,

  /**
   * হিসাব পদ্ধতি: University of Islamic Sciences, Karachi
   * ফজর ও এশা ১৮°, আসর হানাফি (ছায়া ২ গুণ)।
   */
  fajrAngle: 18,
  ishaAngle: 18,
  asrFactor: 2,

  /** সেহরি শেষ = ফজর শুরুর কত মিনিট আগে (সতর্কতার জন্য)। ০ = ফজরই সেহরি শেষ। */
  sehriEndOffsetMinutes: 0,
  /** ইফতার = সূর্যাস্তের কত মিনিট পরে */
  iftarOffsetMinutes: 0,
} as const;
