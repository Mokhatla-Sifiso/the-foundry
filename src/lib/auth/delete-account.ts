import { db } from "@/lib/db";
import { isGiven } from "./validation";
export type Deletion = "deleted" | "standing" | "unknown" | "refused";
export async function deleteAccount(userId: string, email: string): Promise<Deletion> {
  if (!isGiven(userId) || !isGiven(email)) return "refused";
  const requests = { where: { email } };
  const codes = { where: { identifier: `sign-in-otp-${email.toLowerCase()}` } };
  try {
    await db.$transaction([
      db.accessRequest.deleteMany(requests),
      db.verification.deleteMany(codes),
      db.user.delete({ where: { id: userId, email } }),
    ]);
    return "deleted";
  } catch (err) {
    const found = await Promise.all([
      db.user.count({ where: { id: userId } }),
      db.accessRequest.count(requests),
      db.verification.count(codes),
    ]).catch(() => null);
    if (found?.every((rows) => rows === 0)) return "deleted";
    console.error("[recruiter/account] delete failed", err);
    return found && found[0] > 0 ? "standing" : "unknown";
  }
}
