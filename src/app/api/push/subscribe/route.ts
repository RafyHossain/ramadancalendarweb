import { NextResponse } from "next/server";
import { removePushSubscription, upsertPushSubscription } from "@/lib/push-server";
import { readSiteState } from "@/lib/state-server";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const state = await readSiteState();
    if (!state.push.enabled) {
      return NextResponse.json(
        { error: "অ্যাডমিন প্যানেল থেকে পুশ নোটিফিকেশন বন্ধ রাখা হয়েছে।" },
        { status: 403 },
      );
    }

    const body = (await request.json()) as { subscription?: unknown; district?: unknown };
    const districtSlug = typeof body.district === "string" ? body.district.trim() : "dhaka";
    const record = await upsertPushSubscription(body.subscription, districtSlug);
    return NextResponse.json({ ok: true, id: record.id, district: record.district });
  } catch (err) {
    const message = err instanceof Error ? err.message : "সাবস্ক্রিপশন সেভ করা যায়নি।";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function DELETE(request: Request) {
  try {
    const body = (await request.json()) as { endpoint?: unknown };
    const endpoint = typeof body.endpoint === "string" ? body.endpoint.trim() : "";
    const removed = await removePushSubscription(endpoint);
    return NextResponse.json({ ok: true, removed });
  } catch {
    return NextResponse.json({ error: "আনসাবস্ক্রাইব করা যায়নি।" }, { status: 400 });
  }
}
