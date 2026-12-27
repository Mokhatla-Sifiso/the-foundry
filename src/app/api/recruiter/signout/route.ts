import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { auth } from "@/lib/auth/server";
import { isSameOrigin, NOT_FROM_THIS_SITE } from "@/lib/request";
export async function POST(request: Request): Promise<Response> {
  try {
    if (!isSameOrigin(request.headers)) {
      return NextResponse.json({ message: NOT_FROM_THIS_SITE }, { status: 403 });
    }
    const hdrs = await headers();
    await auth.api.signOut({ headers: hdrs });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[recruiter/signout]", err);
    return NextResponse.json({ message: "Could not sign out." }, { status: 500 });
  }
}
