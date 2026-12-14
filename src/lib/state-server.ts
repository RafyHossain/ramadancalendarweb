import { kvGet, kvSet } from "./kv-store";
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
    return sanitizeSiteState(raw);
  } catch {
    return DEFAULT_SITE_STATE;
  }
}

/**
 * ভ্যালিডেট করা SiteState সরাসরি DB/স্টোরেজে সেভ করে।
 */
export async function writeSiteState(next: unknown): Promise<SiteState> {
  const clean = sanitizeSiteState(next);
  clean.updatedAt = new Date().toISOString();
  await kvSet(STATE_KEY, clean, STATE_FILE);
  return clean;
}
