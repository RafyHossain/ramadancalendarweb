import { NextRequest, NextResponse } from "next/server";
import { isBotUserAgent, recordVisit } from "@/lib/analytics-server";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const ua = req.headers.get("user-agent") || "";
    if (isBotUserAgent(ua)) {
      return NextResponse.json({ ok: true, skipped: "bot" });
    }

    let visitorId: unknown = undefined;
    try {
      const body = (await req.json()) as { visitorId?: unknown } | null;
      visitorId = body?.visitorId;
    } catch {
      // Empty or non-JSON body is allowed; fallback hash will be used
    }

    const ip =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip")?.trim() ||
      "unknown";

    const result = await recordVisit({
      visitorId,
      fallbackIpUa: `${ip}|${ua}`,
    });

    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    console.error("Failed to record visit:", err);
    return NextResponse.json(
      { ok: false, error: "Failed to record visit" },
      { status: 500 },
    );
  }
}
