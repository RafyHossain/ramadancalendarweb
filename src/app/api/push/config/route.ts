import { NextResponse } from "next/server";
import { getOrCreateVapidConfig } from "@/lib/push-server";
import { readSiteState } from "@/lib/state-server";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const state = await readSiteState();
    if (!state.push.enabled) {
      return NextResponse.json(
        { enabled: false, publicKey: null },
        { headers: { "Cache-Control": "no-store" } },
      );
    }
    const cfg = await getOrCreateVapidConfig();
    return NextResponse.json(
      { enabled: true, publicKey: cfg.publicKey },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json(
      { enabled: false, publicKey: null },
      { headers: { "Cache-Control": "no-store" } },
    );
  }
}
