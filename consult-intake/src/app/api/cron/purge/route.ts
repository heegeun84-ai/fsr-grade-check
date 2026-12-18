import { NextResponse } from "next/server";
import { safeEqual } from "@/lib/crypto";
import { purgeExpired } from "@/lib/service";

export const dynamic = "force-dynamic";

// Vercel Cron이 매일 호출(vercel.json). CRON_SECRET이 Authorization: Bearer 로 전달된다.
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  const auth = req.headers.get("authorization") || "";
  if (!secret || !safeEqual(auth, `Bearer ${secret}`)) return NextResponse.json({ ok: false }, { status: 401 });
  const r = await purgeExpired("cron");
  return NextResponse.json({ ok: true, ...r });
}
