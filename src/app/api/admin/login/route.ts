import { NextResponse } from "next/server";
import {
  ADMIN_COOKIE_NAME,
  authenticateAdmin,
  isHttpsRequest,
  sessionCookieOptions,
} from "@/lib/admin-auth";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { email?: string; password?: string };
    const email = typeof body.email === "string" ? body.email : "";
    const password = typeof body.password === "string" ? body.password : "";

    const res = await authenticateAdmin(email, password);
    if (!res.ok || !res.token || !res.email) {
      return NextResponse.json(
        { error: "ইমেইল অথবা পাসওয়ার্ড সঠিক নয়।" },
        { status: 401 },
      );
    }

    const response = NextResponse.json({ ok: true, email: res.email });
    response.cookies.set(
      ADMIN_COOKIE_NAME,
      res.token,
      sessionCookieOptions(undefined, isHttpsRequest(request)),
    );
    return response;
  } catch {
    return NextResponse.json({ error: "লগইন প্রসেস করা যায়নি।" }, { status: 400 });
  }
}
