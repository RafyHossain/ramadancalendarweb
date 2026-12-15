import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-auth";
import {
  buildDefaultDistrictOffsets,
  DEFAULT_SITE_STATE,
  generateDemoScheduleForAllDistricts,
  generateDhakaDemoSchedule,
  isValidHHMM,
  type SiteState,
} from "@/lib/site-state";
import { readSiteState, writeSiteState } from "@/lib/state-server";

export const dynamic = "force-dynamic";

export async function GET() {
  const state = await readSiteState();
  const appVersion =
    process.env.VERCEL_DEPLOYMENT_ID || process.env.VERCEL_GIT_COMMIT_SHA || "";
  const headers: Record<string, string> = {
    "Cache-Control": "no-store, must-revalidate",
  };
  if (appVersion) {
    headers["X-App-Version"] = appVersion;
  }
  return NextResponse.json(state, { headers });
}

export async function PUT(request: Request) {
  const session = await getAdminSession();
  if (!session.authenticated) {
    return NextResponse.json(
      { error: "অনুমতি নেই — আগে অ্যাডমিন লগইন করুন।" },
      { status: 401 },
    );
  }

  try {
    const body = (await request.json()) as unknown;
    const saved = await writeSiteState(body);
    revalidatePath("/", "layout");
    return NextResponse.json(saved, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "সঠিক JSON ডেটা পাওয়া যায়নি।";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function POST(request: Request) {
  const session = await getAdminSession();
  if (!session.authenticated) {
    return NextResponse.json(
      { error: "অনুমতি নেই — আগে অ্যাডমিন লগইন করুন।" },
      { status: 401 },
    );
  }

  try {
    const body = (await request.json()) as {
      action?: string;
      baseSehri?: string;
      baseIftar?: string;
    };

    if (body.action === "reset") {
      const saved = await writeSiteState(DEFAULT_SITE_STATE);
      revalidatePath("/", "layout");
      return NextResponse.json(saved);
    }

    if (body.action === "generate-dhaka") {
      const current = await readSiteState();
      const baseSehri = body.baseSehri && isValidHHMM(body.baseSehri) ? body.baseSehri : "05:14";
      const baseIftar = body.baseIftar && isValidHHMM(body.baseIftar) ? body.baseIftar : "17:48";
      const next: SiteState = {
        ...current,
        ramadan: { ...current.ramadan, scheduleMethod: "dhaka-offset" },
        districtOffsets: buildDefaultDistrictOffsets(current.ramadan.ramadanStart),
        times: {
          ...current.times,
          dhaka: generateDhakaDemoSchedule(
            current.ramadan.ramadanStart,
            current.ramadan.ramadanDays,
            baseSehri,
            baseIftar,
          ),
        },
      };
      const saved = await writeSiteState(next);
      revalidatePath("/", "layout");
      return NextResponse.json(saved);
    }

    if (body.action === "generate-demo") {
      const current = await readSiteState();
      const baseSehri = body.baseSehri && isValidHHMM(body.baseSehri) ? body.baseSehri : "05:14";
      const baseIftar = body.baseIftar && isValidHHMM(body.baseIftar) ? body.baseIftar : "17:48";
      const next: SiteState = {
        ...current,
        ramadan: { ...current.ramadan, mode: "demo", scheduleMethod: "district-wise" },
        times: generateDemoScheduleForAllDistricts(
          current.ramadan.ramadanStart,
          current.ramadan.ramadanDays,
          baseSehri,
          baseIftar,
        ),
      };
      const saved = await writeSiteState(next);
      revalidatePath("/", "layout");
      return NextResponse.json(saved);
    }

    return NextResponse.json({ error: "অজানা অ্যাকশন।" }, { status: 400 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "রিকোয়েস্ট প্রসেস করা যায়নি।";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
