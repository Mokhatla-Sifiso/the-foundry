import { Ratelimit, type Duration } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

type Kind =
  | "otp-send"
  | "otp-verify"
  | "cv-download"
  | "access-request"
  | "contact"
  | "updates-subscribe"
  | "updates-confirm"
  | "privacy-consent";

const POLICY: Record<Kind, { limit: number; minutes: number }> = {
  "otp-send": { limit: 5, minutes: 10 },
  "otp-verify": { limit: 10, minutes: 10 },
  "cv-download": { limit: 30, minutes: 10 },
  "access-request": { limit: 8, minutes: 10 },
  contact: { limit: 4, minutes: 10 },
  "updates-subscribe": { limit: 5, minutes: 10 },
  "updates-confirm": { limit: 10, minutes: 10 },
  "privacy-consent": { limit: 30, minutes: 10 },
};

let redis: Redis | null | undefined;
let warned = false;
const limiters = new Map<Kind, Ratelimit>();

function getRedis(): Redis | null {
  if (redis !== undefined) return redis;
  const url = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN;
  redis = url && token ? new Redis({ url, token }) : null;
  if (!redis && process.env.NODE_ENV === "production" && !warned) {
    warned = true;
    console.warn(
      "[rate-limit] No Upstash/KV credentials found; requests are counted in server memory only. " +
        "Set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN (or KV_REST_API_URL / KV_REST_API_TOKEN).",
    );
  }
  return redis;
}

function getLimiter(kind: Kind): Ratelimit | null {
  const client = getRedis();
  if (!client) return null;
  const existing = limiters.get(kind);
  if (existing) return existing;
  const { limit, minutes } = POLICY[kind];
  const window: Duration = `${minutes} m`;
  const limiter = new Ratelimit({
    redis: client,
    limiter: Ratelimit.slidingWindow(limit, window),
    prefix: `rl:${kind}`,
    analytics: false,
    ephemeralCache: false,
  });
  limiters.set(kind, limiter);
  return limiter;
}

const MEMORY_MAX_KEYS = 5000;
const MINUTE_MS = 60_000;
const memory = new Map<string, { attempts: number[]; expiresAt: number }>();
let nextSweep: ReturnType<typeof setTimeout> | undefined;

function forgetExpired(): void {
  const now = Date.now();
  for (const [key, { attempts, expiresAt }] of memory) {
    const clockWentBack = attempts.some((at) => at > now + MINUTE_MS);
    if (expiresAt <= now || clockWentBack) memory.delete(key);
  }
}

function scheduleSweep(): void {
  if (nextSweep !== undefined || memory.size === 0) return;
  const due = Math.min(...Array.from(memory.values(), ({ expiresAt }) => expiresAt));
  nextSweep = setTimeout(
    () => {
      nextSweep = undefined;
      forgetExpired();
      scheduleSweep();
    },
    Math.min(due - Date.now(), MINUTE_MS),
  );
  if (typeof nextSweep === "object") nextSweep.unref();
}

function memoryAllows(kind: Kind, identifier: string): boolean {
  const { limit, minutes } = POLICY[kind];
  const key = `${kind}:${identifier}`;
  const now = Date.now();
  const windowMs = minutes * 60_000;
  const recent = (memory.get(key)?.attempts ?? []).filter((at) => at > now - windowMs);
  const allowed = recent.length < limit;
  if (allowed) recent.push(now);
  memory.delete(key);
  if (memory.size >= MEMORY_MAX_KEYS) {
    const oldest = memory.keys().next().value;
    if (oldest !== undefined) memory.delete(oldest);
  }
  memory.set(key, { attempts: recent, expiresAt: Math.max(...recent) + windowMs });
  scheduleSweep();
  return allowed;
}

export async function rateLimit(kind: Kind, identifier: string): Promise<boolean> {
  forgetExpired();
  let cause: string;
  try {
    const limiter = getLimiter(kind);
    if (limiter) {
      const { success, reason } = await limiter.limit(identifier);
      if (reason !== "timeout") return success;
      cause = "timeout";
    } else {
      if (process.env.NODE_ENV !== "production") return true;
      cause = "no-credentials";
    }
  } catch (err) {
    cause = `error:${err instanceof Error ? err.name : "unknown"}`;
  }
  const allowed = memoryAllows(kind, identifier);
  console.error(
    `[rate-limit] store not used, counted in server memory: cause=${cause} kind=${kind} allowed=${allowed}`,
  );
  return allowed;
}

export function clientIp(headerList: Headers): string {
  return (
    headerList.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    headerList.get("x-real-ip") ??
    "unknown"
  );
}
