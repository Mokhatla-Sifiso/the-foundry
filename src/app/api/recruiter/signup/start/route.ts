import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { auth } from "@/lib/auth/server";
import { isWhitelisted } from "@/lib/auth/admin";
import { MAX_EMAIL_LENGTH, validateSignup, WRONG_ADDRESS } from "@/lib/auth/validation";
import { recruiterBypassAllows } from "@/lib/auth/bypass";
import { rateLimit, clientIp } from "@/lib/rate-limit";
import { isSameOrigin, NOT_FROM_THIS_SITE } from "@/lib/request";
const NOT_SENT = "Could not send your code. Please try again in a few minutes.";

function isRefusedAddress(err: unknown): boolean {
  return (err as { body?: { code?: unknown } } | null)?.body?.code === "INVALID_EMAIL";
}

export async function POST(request: Request): Promise<Response> {
  try {
    if (!isSameOrigin(request.headers)) {
      return NextResponse.json({ message: NOT_FROM_THIS_SITE }, { status: 403 });
    }
    const payload = await request.json().catch(() => null);
    const email = typeof payload?.email === "string" ? payload.email.trim().toLowerCase() : "";
    if (email.length > MAX_EMAIL_LENGTH) {
      return NextResponse.json(WRONG_ADDRESS, { status: 400 });
    }
    const hdrs = await headers();
    const ip = clientIp(hdrs);
    const allowed =
      (await rateLimit("otp-send", `ip:${ip}`)) &&
      (!email || (await rateLimit("otp-send", `email:${email}`)));
    if (!allowed) {
      return NextResponse.json(
        { message: "Too many code requests. Please wait a few minutes and try again." },
        { status: 429 },
      );
    }
    const allowPersonalEmail = email
      ? (await isWhitelisted(email)) || recruiterBypassAllows(email)
      : false;
    const result = validateSignup(payload, { allowPersonalEmail });
    if (!result.ok) {
      return NextResponse.json(
        { message: result.error.message, field: result.error.field },
        { status: 400 },
      );
    }
    await auth.api.sendVerificationOTP({
      body: { email: result.value.email, type: "sign-in" },
      headers: hdrs,
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[recruiter/signup/start]", err);
    if (isRefusedAddress(err)) return NextResponse.json(WRONG_ADDRESS, { status: 400 });
    return NextResponse.json({ message: NOT_SENT }, { status: 500 });
  }
}
