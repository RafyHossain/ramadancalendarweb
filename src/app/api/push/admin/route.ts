import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-auth";
import {
  getOrCreateVapidConfig,
  listPushSubscriptions,
  sendPushToRecords,
  summarizePushSubscriptions,
} from "@/lib/push-server";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getAdminSession();
  if (!session.authenticated) {
    return NextResponse.json({ error: "অনুমতি নেই।" }, { status: 401 });
  }
  try {
    const [subs, cfg] = await Promise.all([listPushSubscriptions(), getOrCreateVapidConfig()]);
    const summary = summarizePushSubscriptions(subs);
    return NextResponse.json(
      {
        ...summary,
        cronSecret: cfg.cronSecret,
        vapidConfigured: Boolean(cfg.publicKey && cfg.privateKey),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "পুশ তথ্য পড়া যায়নি।";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const session = await getAdminSession();
  if (!session.authenticated) {
    return NextResponse.json({ error: "অনুমতি নেই।" }, { status: 401 });
  }
  try {
    const body = (await request.json().catch(() => ({}))) as {
      title?: unknown;
      body?: unknown;
      url?: unknown;
    };
    const title =
      typeof body.title === "string" && body.title.trim()
        ? body.title.trim().slice(0, 80)
        : "Ramadan Calendar — টেস্ট নোটিফিকেশন";
    const msgBody =
      typeof body.body === "string" && body.body.trim()
        ? body.body.trim().slice(0, 200)
        : "পুশ নোটিফিকেশন সঠিকভাবে কাজ করছে!";
    const url = typeof body.url === "string" && body.url.startsWith("/") ? body.url : "/";

    const subs = await listPushSubscriptions();
    if (subs.length === 0) {
      return NextResponse.json(
        { error: "এখনো কোনো ডিভাইস 🔔 রিমাইন্ডার সাবস্ক্রাইব করেনি।" },
        { status: 400 },
      );
    }

    const res = await sendPushToRecords(subs, {
      title,
      body: msgBody,
      tag: `ramadan-admin-${Date.now()}`,
      url,
    });
    return NextResponse.json({ ok: true, ...res });
  } catch (err) {
    const message = err instanceof Error ? err.message : "পুশ পাঠানো যায়নি।";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
