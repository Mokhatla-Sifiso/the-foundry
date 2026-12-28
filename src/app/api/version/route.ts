export const dynamic = "force-dynamic";

const COMMIT = /^[0-9a-f]{40}$/;

export function GET(): Response {
  const value = process.env.VERCEL_GIT_COMMIT_SHA;
  const commit = value !== undefined && COMMIT.test(value) ? value : "unknown";
  return Response.json({ status: "ok", commit }, { headers: { "Cache-Control": "no-store" } });
}
