import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth/admin";
import type { ConsentChoices } from "@/lib/privacy/consent";
import { logConsent } from "@/lib/privacy/log";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { isSameOrigin, NOT_FROM_THIS_SITE } from "@/lib/request";

const ACTIONS = ["grant", "withdraw", "update"] as const;
const MAX_CHARACTERS = 1000;

type Action = (typeof ACTIONS)[number];

function refuse(message: string, status = 400): Response {
  return NextResponse.json({ message }, { status });
}

function readJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function readRecord(value: unknown, keys: readonly string[]): Record<string, unknown> | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const sent = Object.keys(value);
  const known = sent.length === keys.length && keys.every((key) => sent.includes(key));
  return known ? (value as Record<string, unknown>) : null;
}

function readChoices(value: unknown): ConsentChoices | null {
  const sent = readRecord(value, ["necessary", "functional", "analytics"]);
  if (!sent) return null;
  const { necessary, functional, analytics } = sent;
  if (necessary !== true || typeof functional !== "boolean" || typeof analytics !== "boolean") {
    return null;
  }
  return { necessary, functional, analytics };
}

export async function POST(request: Request): Promise<Response> {
  try {
    if (!isSameOrigin(request.headers)) return refuse(NOT_FROM_THIS_SITE, 403);
    if (!(await rateLimit("privacy-consent", `ip:${clientIp(request.headers)}`))) {
      return refuse("Too many requests. Please wait a few minutes.", 429);
    }
    const text = await request.text();
    if (text.length > MAX_CHARACTERS) return refuse("Request too large.");
    const body = readRecord(readJson(text), ["action", "choices"]);
    const action = ACTIONS.find((known): known is Action => known === body?.action);
    if (!action) return refuse("Invalid consent action.");
    const choices = readChoices(body?.choices);
    if (!choices) return refuse("Invalid consent choices.");
    const ctx = await getSessionContext();
    await logConsent({ userId: ctx?.userId, action, payload: choices });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[privacy/consent]", err);
    return NextResponse.json({ message: "Could not record consent." }, { status: 500 });
  }
}
