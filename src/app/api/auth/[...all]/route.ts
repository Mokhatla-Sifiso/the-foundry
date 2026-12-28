export const dynamic = "force-dynamic";

function closed(): Response {
  return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
}

export function GET(): Response {
  return closed();
}

export function POST(): Response {
  return closed();
}
