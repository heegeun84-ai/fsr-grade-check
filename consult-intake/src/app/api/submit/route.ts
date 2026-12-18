import { NextResponse } from "next/server";
import { clientIp, rateLimit } from "@/lib/ratelimit";
import { submit, type SubmitPayload } from "@/lib/service";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!rateLimit("submit:" + clientIp(req.headers), 10, 10 * 60 * 1000))
    return NextResponse.json({ ok: false, code: "rate" }, { status: 429 });
  const len = Number(req.headers.get("content-length") || 0);
  if (len > 100_000) return NextResponse.json({ ok: false, code: "too_large" }, { status: 413 });
  let body: SubmitPayload;
  try {
    body = (await req.json()) as SubmitPayload;
  } catch {
    return NextResponse.json({ ok: false, code: "bad_request" }, { status: 400 });
  }
  try {
    const r = await submit(body);
    return NextResponse.json(r, { status: r.ok ? 200 : r.code === "validation" || r.code === "consent" ? 422 : 410 });
  } catch (e) {
    // 입력값은 로그에 남기지 않는다.
    console.error("submit failed:", e instanceof Error ? e.message : "unknown");
    return NextResponse.json({ ok: false, code: "server" }, { status: 500 });
  }
}
