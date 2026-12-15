import { kvGet, kvSet } from "./kv-store";
import { OFFICIAL_BARISHAL_DIVISION_TIMES } from "./official-barishal-division";
import { OFFICIAL_CHATTOGRAM_DIVISION_TIMES } from "./official-chattogram-division";
import { OFFICIAL_DHAKA_DIVISION_TIMES } from "./official-dhaka-division";
import { OFFICIAL_KHULNA_DIVISION_TIMES } from "./official-khulna-division";
import { OFFICIAL_MYMENSINGH_DIVISION_TIMES } from "./official-mymensingh-division";
import { OFFICIAL_RAJSHAHI_DIVISION_TIMES } from "./official-rajshahi-division";
import { OFFICIAL_RANGPUR_DIVISION_TIMES } from "./official-rangpur-division";
import { OFFICIAL_SYLHET_DIVISION_TIMES } from "./official-sylhet-division";
import { DEFAULT_SITE_STATE, sanitizeSiteState, type SiteState } from "./site-state";

const STATE_KEY = "ramadan:site_state";
const STATE_FILE = "site-state.json";

/**
 * সার্ভার/ক্লাউড DB থেকে SiteState পড়ে (না থাকলে ডিফল্ট রিটার্ন করে)।
 */
export async function readSiteState(): Promise<SiteState> {
  try {
    const raw = await kvGet<unknown>(STATE_KEY, STATE_FILE);
    if (!raw) return DEFAULT_SITE_STATE;
    const clean = sanitizeSiteState(raw);
    let migrated = false;
    if (!clean.officialDhakaDiv2027Applied) {
      for (const [slug, days] of Object.entries(OFFICIAL_DHAKA_DIVISION_TIMES)) {
        clean.times[slug] = { ...days };
      }
      clean.officialDhakaDiv2027Applied = true;
      migrated = true;
    }
    if (!clean.officialKhulnaDiv2027Applied) {
      for (const [slug, days] of Object.entries(OFFICIAL_KHULNA_DIVISION_TIMES)) {
        clean.times[slug] = { ...days };
      }
      clean.officialKhulnaDiv2027Applied = true;
      migrated = true;
    }
    if (!clean.officialChattogramDiv2027Applied) {
      for (const [slug, days] of Object.entries(OFFICIAL_CHATTOGRAM_DIVISION_TIMES)) {
        clean.times[slug] = { ...days };
      }
      clean.officialChattogramDiv2027Applied = true;
      migrated = true;
    }
    if (!clean.officialBarishalDiv2027Applied) {
      for (const [slug, days] of Object.entries(OFFICIAL_BARISHAL_DIVISION_TIMES)) {
        clean.times[slug] = { ...days };
      }
      clean.officialBarishalDiv2027Applied = true;
      migrated = true;
    }
    if (!clean.officialMymensinghDiv2027Applied) {
      for (const [slug, days] of Object.entries(OFFICIAL_MYMENSINGH_DIVISION_TIMES)) {
        clean.times[slug] = { ...days };
      }
      clean.officialMymensinghDiv2027Applied = true;
      migrated = true;
    }
    if (!clean.officialRangpurDiv2027Applied) {
      for (const [slug, days] of Object.entries(OFFICIAL_RANGPUR_DIVISION_TIMES)) {
        clean.times[slug] = { ...days };
      }
      clean.officialRangpurDiv2027Applied = true;
      migrated = true;
    }
    if (!clean.officialRajshahiDiv2027Applied) {
      for (const [slug, days] of Object.entries(OFFICIAL_RAJSHAHI_DIVISION_TIMES)) {
        clean.times[slug] = { ...days };
      }
      clean.officialRajshahiDiv2027Applied = true;
      migrated = true;
    }
    if (!clean.officialSylhetDiv2027Applied) {
      for (const [slug, days] of Object.entries(OFFICIAL_SYLHET_DIVISION_TIMES)) {
        clean.times[slug] = { ...days };
      }
      clean.officialSylhetDiv2027Applied = true;
      migrated = true;
    }
    if (migrated) {
      clean.updatedAt = new Date().toISOString();
      await kvSet(STATE_KEY, clean, STATE_FILE).catch(() => {});
    }
    return clean;
  } catch {
    return DEFAULT_SITE_STATE;
  }
}

/**
 * ভ্যালিডেট করা SiteState সরাসরি DB/স্টোরেজে সেভ করে।
 */
export async function writeSiteState(next: unknown): Promise<SiteState> {
  const clean = sanitizeSiteState(next);
  clean.officialDhakaDiv2027Applied = true;
  clean.officialKhulnaDiv2027Applied = true;
  clean.officialChattogramDiv2027Applied = true;
  clean.officialBarishalDiv2027Applied = true;
  clean.officialMymensinghDiv2027Applied = true;
  clean.officialRajshahiDiv2027Applied = true;
  clean.officialRangpurDiv2027Applied = true;
  clean.officialSylhetDiv2027Applied = true;
  clean.updatedAt = new Date().toISOString();
  await kvSet(STATE_KEY, clean, STATE_FILE);
  return clean;
}
