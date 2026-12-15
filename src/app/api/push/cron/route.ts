import { NextResponse } from "next/server";
import {
  getOrCreateVapidConfig,
  isCronAuthorized,
  runScheduledPushCheck,
} from "@/lib/push-server";

export const dynamic = "force-dynamic";

async function handleCron(request: Request) {
  try {
    const cfg = await getOrCreateVapidConfig();
    if (!isCronAuthorized(request, cfg.cronSecret)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const result = await runScheduledPushCheck();
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Cron push failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function GET(request: Request) {
  return handleCron(request);
}

export async function POST(request: Request) {
  return handleCron(request);
}
