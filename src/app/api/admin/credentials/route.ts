import { NextResponse } from "next/server";
import {
  ADMIN_COOKIE_NAME,
  getAdminSession,
  isHttpsRequest,
  sessionCookieOptions,
  updateAdminCredentials,
} from "@/lib/admin-auth";

export async function PUT(request: Request) {
  const session = await getAdminSession();
  if (!session.authenticated) {
    return NextResponse.json({ error: "আগে অ্যাডমিন লগইন করুন।" }, { status: 401 });
  }

  try {
    const body = (await request.json()) as {
      currentPassword?: string;
      nextEmail?: string;
      nextPassword?: string;
    };
    const res = await updateAdminCredentials(
      typeof body.currentPassword === "string" ? body.currentPassword : "",
      typeof body.nextEmail === "string" ? body.nextEmail : session.email ?? "",
      typeof body.nextPassword === "string" ? body.nextPassword : "",
    );

    if (!res.ok || !res.token) {
      return NextResponse.json({ error: res.error ?? "আপডেট ব্যর্থ হয়েছে।" }, { status: 400 });
    }

    const response = NextResponse.json({ ok: true, email: res.email });
    response.cookies.set(
      ADMIN_COOKIE_NAME,
      res.token,
      sessionCookieOptions(undefined, isHttpsRequest(request)),
    );
    return response;
  } catch {
    return NextResponse.json({ error: "তথ্য প্রসেস করা যায়নি।" }, { status: 400 });
  }
}
