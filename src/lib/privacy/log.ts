import { db } from "@/lib/db";
import { COOKIE_POLICY_VERSION } from "./policy";
export type ConsentActionKind = "grant" | "withdraw" | "update" | "accept_terms" | "accept_privacy";
export async function logConsent(args: {
  userId?: string | null;
  action: ConsentActionKind;
  payload: unknown;
}): Promise<void> {
  await db.consentLog.create({
    data: {
      userId: args.userId ?? null,
      action: args.action,
      payload: args.payload as object,
      policyVer: COOKIE_POLICY_VERSION,
    },
  });
}
