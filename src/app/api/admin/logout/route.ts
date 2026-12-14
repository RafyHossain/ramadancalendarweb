import { NextResponse } from "next/server";
import {
  ADMIN_COOKIE_NAME,
  isHttpsRequest,
  sessionCookieOptions,
} from "@/lib/admin-auth";

export async function POST(request: Request) {
  const response = NextResponse.json({ ok: true });
  response.cookies.set(
    ADMIN_COOKIE_NAME,
    "",
    sessionCookieOptions(0, isHttpsRequest(request)),
  );
  return response;
}
