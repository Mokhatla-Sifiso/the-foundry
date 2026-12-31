import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { auth } from "@/lib/auth/server";
import { getSessionContext } from "@/lib/auth/admin";
import { deleteAccount } from "@/lib/auth/delete-account";
import { isSameOrigin, NOT_FROM_THIS_SITE } from "@/lib/request";
const SIGNED_OUT = { message: "Sign in required." };
const STANDING = {
  message: "That didn't work, so nothing was deleted. Please try again.",
  state: "standing",
};
const UNKNOWN = {
  message:
    "I can't tell whether your account was deleted. Wait a minute, then reload this page. If your account still shows, try again. If you're asked to sign in, it was most likely deleted. To be sure, write to the address in the Privacy Policy. Requesting access again would make a new account.",
  state: "unknown",
};
export async function DELETE(request: Request): Promise<Response> {
  try {
    if (!isSameOrigin(request.headers)) {
      return NextResponse.json({ message: NOT_FROM_THIS_SITE }, { status: 403 });
    }
    const ctx = await getSessionContext();
    if (!ctx) {
      return NextResponse.json(SIGNED_OUT, { status: 401 });
    }
    if (ctx.isAdmin) {
      return NextResponse.json(
        {
          message:
            "Admin accounts can't be deleted from here. Remove the email from the admin whitelist first.",
        },
        { status: 403 },
      );
    }
    const outcome = await deleteAccount(ctx.userId, ctx.email);
    if (outcome === "refused") return NextResponse.json(SIGNED_OUT, { status: 401 });
    if (outcome === "standing") return NextResponse.json(STANDING, { status: 500 });
    if (outcome === "unknown") return NextResponse.json(UNKNOWN, { status: 500 });
    try {
      await auth.api.signOut({ headers: await headers() });
    } catch {}
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[recruiter/account] delete failed", err);
    return NextResponse.json(UNKNOWN, { status: 500 });
  }
}
