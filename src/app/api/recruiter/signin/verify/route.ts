import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { auth } from "@/lib/auth/server";
import { isWhitelisted } from "@/lib/auth/admin";
import { db } from "@/lib/db";
import { fetchAccount } from "@/lib/auth/profile";
import { rateLimit, clientIp } from "@/lib/rate-limit";
import { isEmail } from "@/lib/auth/validation";
import { isSameOrigin, NOT_FROM_THIS_SITE } from "@/lib/request";
const OTP_RE = /^\d{6}$/;
export async function POST(request: Request): Promise<Response> {
  try {
    if (!isSameOrigin(request.headers)) {
      return NextResponse.json({ message: NOT_FROM_THIS_SITE }, { status: 403 });
    }
    const payload = await request.json().catch(() => null);
    const email = typeof payload?.email === "string" ? payload.email.trim().toLowerCase() : "";
    const otp = typeof payload?.otp === "string" ? payload.otp.trim() : "";
    if (!isEmail(email)) {
      return NextResponse.json({ message: "Enter a valid email address." }, { status: 400 });
    }
    if (!OTP_RE.test(otp)) {
      return NextResponse.json({ message: "Enter the 6-digit code." }, { status: 400 });
    }
    const hdrs = await headers();
    if (!(await rateLimit("otp-verify", `ip:${clientIp(hdrs)}`))) {
      return NextResponse.json(
        { message: "Too many attempts. Please wait a few minutes and try again." },
        { status: 429 },
      );
    }
    let session;
    try {
      session = await auth.api.signInEmailOTP({
        body: { email, otp },
        headers: hdrs,
        asResponse: false,
      });
    } catch (err) {
      const message =
        err instanceof Error && /expired|invalid|attempt/i.test(err.message)
          ? "That code doesn't match. Try again."
          : "Could not verify the code. Try again.";
      return NextResponse.json({ message }, { status: 401 });
    }
    if (!session?.user?.id) {
      return NextResponse.json({ message: "That code doesn't match. Try again." }, { status: 401 });
    }
    const admin = await isWhitelisted(email);
    if (admin) {
      const whitelist = await db.adminWhitelist.findUnique({ where: { email } });
      if (whitelist && session.user.name !== whitelist.name) {
        await db.user.update({
          where: { id: session.user.id },
          data: { name: whitelist.name, emailVerified: true },
        });
      }
    }
    const account = await fetchAccount(session.user.id);
    return NextResponse.json({ account });
  } catch (err) {
    console.error("[recruiter/signin/verify]", err);
    return NextResponse.json({ message: "Could not finish sign-in." }, { status: 500 });
  }
}
