export interface Division {
  slug: string;
  bn: string;
  en: string;
}

export interface District {
  slug: string;
  bn: string;
  en: string;
  division: string; // division slug
  lat: number;
  lon: number;
  aliases?: string[]; // old English spellings for search
}

export const DIVISIONS: Division[] = [
  { slug: "dhaka", bn: "ঢাকা", en: "Dhaka" },
  { slug: "chattogram", bn: "চট্টগ্রাম", en: "Chattogram" },
  { slug: "khulna", bn: "খুলনা", en: "Khulna" },
  { slug: "rajshahi", bn: "রাজশাহী", en: "Rajshahi" },
  { slug: "barishal", bn: "বরিশাল", en: "Barishal" },
  { slug: "sylhet", bn: "সিলেট", en: "Sylhet" },
  { slug: "rangpur", bn: "রংপুর", en: "Rangpur" },
  { slug: "mymensingh", bn: "ময়মনসিংহ", en: "Mymensingh" },
];

export const DISTRICTS: District[] = [
  // ঢাকা বিভাগ (১৩)
  { slug: "dhaka", bn: "ঢাকা", en: "Dhaka", division: "dhaka", lat: 23.81, lon: 90.41 },
  { slug: "faridpur", bn: "ফরিদপুর", en: "Faridpur", division: "dhaka", lat: 23.61, lon: 89.84 },
  { slug: "gazipur", bn: "গাজীপুর", en: "Gazipur", division: "dhaka", lat: 24.0, lon: 90.42 },
  { slug: "gopalganj", bn: "গোপালগঞ্জ", en: "Gopalganj", division: "dhaka", lat: 23.01, lon: 89.83 },
  { slug: "kishoreganj", bn: "কিশোরগঞ্জ", en: "Kishoreganj", division: "dhaka", lat: 24.43, lon: 90.78 },
  { slug: "madaripur", bn: "মাদারীপুর", en: "Madaripur", division: "dhaka", lat: 23.16, lon: 90.19 },
  { slug: "manikganj", bn: "মানিকগঞ্জ", en: "Manikganj", division: "dhaka", lat: 23.86, lon: 90.01 },
  { slug: "munshiganj", bn: "মুন্সীগঞ্জ", en: "Munshiganj", division: "dhaka", lat: 23.54, lon: 90.53 },
  { slug: "narayanganj", bn: "নারায়ণগঞ্জ", en: "Narayanganj", division: "dhaka", lat: 23.62, lon: 90.5 },
  { slug: "narsingdi", bn: "নরসিংদী", en: "Narsingdi", division: "dhaka", lat: 23.92, lon: 90.72 },
  { slug: "rajbari", bn: "রাজবাড়ী", en: "Rajbari", division: "dhaka", lat: 23.76, lon: 89.64 },
  { slug: "shariatpur", bn: "শরীয়তপুর", en: "Shariatpur", division: "dhaka", lat: 23.24, lon: 90.43 },
  { slug: "tangail", bn: "টাঙ্গাইল", en: "Tangail", division: "dhaka", lat: 24.25, lon: 89.92 },
  // চট্টগ্রাম বিভাগ (১১)
  { slug: "bandarban", bn: "বান্দরবান", en: "Bandarban", division: "chattogram", lat: 22.2, lon: 92.22 },
  { slug: "brahmanbaria", bn: "ব্রাহ্মণবাড়িয়া", en: "Brahmanbaria", division: "chattogram", lat: 23.96, lon: 91.11, aliases: ["b.baria", "bb aria"] },
  { slug: "chandpur", bn: "চাঁদপুর", en: "Chandpur", division: "chattogram", lat: 23.23, lon: 90.66 },
  { slug: "chattogram", bn: "চট্টগ্রাম", en: "Chattogram", division: "chattogram", lat: 22.36, lon: 91.78, aliases: ["chittagong", "ctg"] },
  { slug: "coxs-bazar", bn: "কক্সবাজার", en: "Cox's Bazar", division: "chattogram", lat: 21.44, lon: 92.01, aliases: ["cox bazar", "coxbazar"] },
  { slug: "cumilla", bn: "কুমিল্লা", en: "Cumilla", division: "chattogram", lat: 23.46, lon: 91.18, aliases: ["comilla"] },
  { slug: "feni", bn: "ফেনী", en: "Feni", division: "chattogram", lat: 23.02, lon: 91.4 },
  { slug: "khagrachhari", bn: "খাগড়াছড়ি", en: "Khagrachhari", division: "chattogram", lat: 23.12, lon: 91.98 },
  { slug: "lakshmipur", bn: "লক্ষ্মীপুর", en: "Lakshmipur", division: "chattogram", lat: 22.94, lon: 90.84 },
  { slug: "noakhali", bn: "নোয়াখালী", en: "Noakhali", division: "chattogram", lat: 22.87, lon: 91.1 },
  { slug: "rangamati", bn: "রাঙ্গামাটি", en: "Rangamati", division: "chattogram", lat: 22.66, lon: 92.2 },
  // খুলনা বিভাগ (১০)
  { slug: "bagerhat", bn: "বাগেরহাট", en: "Bagerhat", division: "khulna", lat: 22.66, lon: 89.79 },
  { slug: "chuadanga", bn: "চুয়াডাঙ্গা", en: "Chuadanga", division: "khulna", lat: 23.64, lon: 88.84 },
  { slug: "jashore", bn: "যশোর", en: "Jashore", division: "khulna", lat: 23.17, lon: 89.21, aliases: ["jessore"] },
  { slug: "jhenaidah", bn: "ঝিনাইদহ", en: "Jhenaidah", division: "khulna", lat: 23.54, lon: 89.17 },
  { slug: "khulna", bn: "খুলনা", en: "Khulna", division: "khulna", lat: 22.85, lon: 89.54 },
  { slug: "kushtia", bn: "কুষ্টিয়া", en: "Kushtia", division: "khulna", lat: 23.9, lon: 89.12 },
  { slug: "magura", bn: "মাগুরা", en: "Magura", division: "khulna", lat: 23.49, lon: 89.42 },
  { slug: "meherpur", bn: "মেহেরপুর", en: "Meherpur", division: "khulna", lat: 23.76, lon: 88.63 },
  { slug: "narail", bn: "নড়াইল", en: "Narail", division: "khulna", lat: 23.17, lon: 89.51 },
  { slug: "satkhira", bn: "সাতক্ষীরা", en: "Satkhira", division: "khulna", lat: 22.72, lon: 89.07 },
  // রাজশাহী বিভাগ (৮)
  { slug: "bogura", bn: "বগুড়া", en: "Bogura", division: "rajshahi", lat: 24.85, lon: 89.37, aliases: ["bogra"] },
  { slug: "joypurhat", bn: "জয়পুরহাট", en: "Joypurhat", division: "rajshahi", lat: 25.1, lon: 89.03 },
  { slug: "naogaon", bn: "নওগাঁ", en: "Naogaon", division: "rajshahi", lat: 24.79, lon: 88.94 },
  { slug: "natore", bn: "নাটোর", en: "Natore", division: "rajshahi", lat: 24.42, lon: 89.0 },
  { slug: "chapainawabganj", bn: "চাঁপাইনবাবগঞ্জ", en: "Chapainawabganj", division: "rajshahi", lat: 24.6, lon: 88.28, aliases: ["nawabganj", "chapainawabganj"] },
  { slug: "pabna", bn: "পাবনা", en: "Pabna", division: "rajshahi", lat: 24.01, lon: 89.24 },
  { slug: "rajshahi", bn: "রাজশাহী", en: "Rajshahi", division: "rajshahi", lat: 24.37, lon: 88.6 },
  { slug: "sirajganj", bn: "সিরাজগঞ্জ", en: "Sirajganj", division: "rajshahi", lat: 24.45, lon: 89.71 },
  // বরিশাল বিভাগ (৬)
  { slug: "barguna", bn: "বরগুনা", en: "Barguna", division: "barishal", lat: 22.15, lon: 90.13 },
  { slug: "barishal", bn: "বরিশাল", en: "Barishal", division: "barishal", lat: 22.7, lon: 90.35, aliases: ["barisal"] },
  { slug: "bhola", bn: "ভোলা", en: "Bhola", division: "barishal", lat: 22.69, lon: 90.65 },
  { slug: "jhalokati", bn: "ঝালকাঠি", en: "Jhalokati", division: "barishal", lat: 22.64, lon: 90.2 },
  { slug: "patuakhali", bn: "পটুয়াখালী", en: "Patuakhali", division: "barishal", lat: 22.36, lon: 90.33 },
  { slug: "pirojpur", bn: "পিরোজপুর", en: "Pirojpur", division: "barishal", lat: 22.58, lon: 89.98 },
  // সিলেট বিভাগ (৪)
  { slug: "habiganj", bn: "হবিগঞ্জ", en: "Habiganj", division: "sylhet", lat: 24.37, lon: 91.42 },
  { slug: "moulvibazar", bn: "মৌলভীবাজার", en: "Moulvibazar", division: "sylhet", lat: 24.48, lon: 91.78 },
  { slug: "sunamganj", bn: "সুনামগঞ্জ", en: "Sunamganj", division: "sylhet", lat: 25.07, lon: 91.4 },
  { slug: "sylhet", bn: "সিলেট", en: "Sylhet", division: "sylhet", lat: 24.9, lon: 91.87 },
  // রংপুর বিভাগ (৮)
  { slug: "dinajpur", bn: "দিনাজপুর", en: "Dinajpur", division: "rangpur", lat: 25.63, lon: 88.64 },
  { slug: "gaibandha", bn: "গাইবান্ধা", en: "Gaibandha", division: "rangpur", lat: 25.33, lon: 89.53 },
  { slug: "kurigram", bn: "কুড়িগ্রাম", en: "Kurigram", division: "rangpur", lat: 25.81, lon: 89.64 },
  { slug: "lalmonirhat", bn: "লালমনিরহাট", en: "Lalmonirhat", division: "rangpur", lat: 25.92, lon: 89.45 },
  { slug: "nilphamari", bn: "নীলফামারী", en: "Nilphamari", division: "rangpur", lat: 25.93, lon: 88.86 },
  { slug: "panchagarh", bn: "পঞ্চগড়", en: "Panchagarh", division: "rangpur", lat: 26.34, lon: 88.55 },
  { slug: "rangpur", bn: "রংপুর", en: "Rangpur", division: "rangpur", lat: 25.74, lon: 89.25 },
  { slug: "thakurgaon", bn: "ঠাকুরগাঁও", en: "Thakurgaon", division: "rangpur", lat: 26.03, lon: 88.47 },
  // ময়মনসিংহ বিভাগ (৪)
  { slug: "jamalpur", bn: "জামালপুর", en: "Jamalpur", division: "mymensingh", lat: 24.94, lon: 89.94 },
  { slug: "mymensingh", bn: "ময়মনসিংহ", en: "Mymensingh", division: "mymensingh", lat: 24.75, lon: 90.41 },
  { slug: "netrokona", bn: "নেত্রকোণা", en: "Netrokona", division: "mymensingh", lat: 24.88, lon: 90.73 },
  { slug: "sherpur", bn: "শেরপুর", en: "Sherpur", division: "mymensingh", lat: 25.02, lon: 90.02 },
];

export const districtBySlug = (slug: string): District | undefined =>
  DISTRICTS.find((d) => d.slug === slug);

export const divisionBySlug = (slug: string): Division | undefined =>
  DIVISIONS.find((d) => d.slug === slug);

export const districtsOfDivision = (divisionSlug: string): District[] =>
  DISTRICTS.filter((d) => d.division === divisionSlug);

/** বাংলা/ইংরেজি/পুরনো বানান — সব দিয়ে খোঁজা যায় */
export function searchDistricts(query: string): District[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return DISTRICTS.filter(
    (d) =>
      d.bn.includes(query.trim()) ||
      d.en.toLowerCase().includes(q) ||
      d.slug.includes(q) ||
      (d.aliases ?? []).some((a) => a.includes(q)),
  ).slice(0, 8);
}

/** অক্ষাংশ-দ্রাঘিমাংশ থেকে সবচেয়ে কাছের জেলা খুঁজে বের করে (GPS লোকেশনের জন্য) */
export function findNearestDistrict(lat: number, lon: number): District {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  let best = DISTRICTS[0];
  let bestDist = Infinity;
  for (const d of DISTRICTS) {
    const dLat = toRad(d.lat - lat);
    const dLon = toRad(d.lon - lon);
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(toRad(lat)) * Math.cos(toRad(d.lat)) * Math.sin(dLon / 2) ** 2;
    const dist = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    if (dist < bestDist) {
      bestDist = dist;
      best = d;
    }
  }
  return best;
}
