import { inspect } from "node:util";

type LimitResult = { success: boolean };
type LimitImpl = (id: string) => Promise<LimitResult>;

function mockUpstash(limitImpl: LimitImpl): {
  redisCtor: jest.Mock;
  ratelimitCtor: jest.Mock & { slidingWindow: jest.Mock };
} {
  const redisCtor = jest.fn().mockImplementation(() => ({ __redis: true }));
  const ratelimitCtor = jest.fn().mockImplementation(() => ({ limit: limitImpl })) as jest.Mock & {
    slidingWindow: jest.Mock;
  };
  ratelimitCtor.slidingWindow = jest.fn().mockReturnValue("sliding-window");
  jest.doMock("@upstash/redis", () => ({ Redis: redisCtor }));
  jest.doMock("@upstash/ratelimit", () => ({ Ratelimit: ratelimitCtor }));
  return { redisCtor, ratelimitCtor };
}

describe("rate-limit", () => {
  const ORIGINAL_ENV = process.env;

  beforeEach(() => {
    jest.resetModules();
    process.env = { ...ORIGINAL_ENV };
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    delete process.env.KV_REST_API_URL;
    delete process.env.KV_REST_API_TOKEN;
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  afterAll(() => {
    process.env = ORIGINAL_ENV;
  });

  describe("rateLimit: no credentials", () => {
    it("returns true when no Upstash/KV credentials are configured", async () => {
      const { ratelimitCtor } = mockUpstash(async () => ({ success: false }));
      const { rateLimit } = await import("@/lib/rate-limit");
      await expect(rateLimit("otp-send", "1.2.3.4")).resolves.toBe(true);
      expect(ratelimitCtor).not.toHaveBeenCalled();
    });

    it("warns once in production when credentials are missing", async () => {
      (process.env as Record<string, string>).NODE_ENV = "production";
      const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
      mockUpstash(async () => ({ success: true }));
      const { rateLimit } = await import("@/lib/rate-limit");
      await rateLimit("otp-send", "ip");
      await rateLimit("otp-verify", "ip");
      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn.mock.calls[0]?.[0]).toContain("[rate-limit]");
    });
  });

  describe("rateLimit: with credentials", () => {
    it("returns success=true from the limiter", async () => {
      process.env.UPSTASH_REDIS_REST_URL = "https://example.upstash.io";
      process.env.UPSTASH_REDIS_REST_TOKEN = "token-abc";
      const { redisCtor, ratelimitCtor } = mockUpstash(async () => ({
        success: true,
      }));
      const { rateLimit } = await import("@/lib/rate-limit");
      await expect(rateLimit("otp-send", "1.2.3.4")).resolves.toBe(true);
      expect(redisCtor).toHaveBeenCalledWith({
        url: "https://example.upstash.io",
        token: "token-abc",
      });
      expect(ratelimitCtor).toHaveBeenCalledTimes(1);
    });

    it("returns success=false when the limiter blocks the request", async () => {
      process.env.UPSTASH_REDIS_REST_URL = "https://example.upstash.io";
      process.env.UPSTASH_REDIS_REST_TOKEN = "token-abc";
      mockUpstash(async () => ({ success: false }));
      const { rateLimit } = await import("@/lib/rate-limit");
      await expect(rateLimit("otp-verify", "1.2.3.4")).resolves.toBe(false);
    });

    it("falls back to KV_REST_API_* credentials", async () => {
      process.env.KV_REST_API_URL = "https://kv.example.com";
      process.env.KV_REST_API_TOKEN = "kv-token";
      const { redisCtor } = mockUpstash(async () => ({ success: true }));
      const { rateLimit } = await import("@/lib/rate-limit");
      await expect(rateLimit("cv-download", "1.2.3.4")).resolves.toBe(true);
      expect(redisCtor).toHaveBeenCalledWith({
        url: "https://kv.example.com",
        token: "kv-token",
      });
    });

    it("caches the limiter per kind (constructs it only once)", async () => {
      process.env.UPSTASH_REDIS_REST_URL = "https://example.upstash.io";
      process.env.UPSTASH_REDIS_REST_TOKEN = "token-abc";
      const { ratelimitCtor } = mockUpstash(async () => ({ success: true }));
      const { rateLimit } = await import("@/lib/rate-limit");
      await rateLimit("access-request", "a");
      await rateLimit("access-request", "b");
      expect(ratelimitCtor).toHaveBeenCalledTimes(1);
    });

    it("applies the launch-update policies under their own prefixes", async () => {
      process.env.UPSTASH_REDIS_REST_URL = "https://example.upstash.io";
      process.env.UPSTASH_REDIS_REST_TOKEN = "token-abc";
      const { ratelimitCtor } = mockUpstash(async () => ({ success: true }));
      const { rateLimit } = await import("@/lib/rate-limit");
      await rateLimit("updates-subscribe", "1.2.3.4");
      await rateLimit("updates-confirm", "1.2.3.4");
      expect(ratelimitCtor.slidingWindow.mock.calls).toEqual([
        [5, "10 m"],
        [10, "10 m"],
      ]);
      expect(ratelimitCtor.mock.calls.map(([options]) => options.prefix)).toEqual([
        "rl:updates-subscribe",
        "rl:updates-confirm",
      ]);
    });

    it("lets the first request through (returns true) when the limiter throws", async () => {
      process.env.UPSTASH_REDIS_REST_URL = "https://example.upstash.io";
      process.env.UPSTASH_REDIS_REST_TOKEN = "token-abc";
      const error = jest.spyOn(console, "error").mockImplementation(() => {});
      mockUpstash(async () => {
        throw new Error("redis down");
      });
      const { rateLimit } = await import("@/lib/rate-limit");
      await expect(rateLimit("otp-send", "1.2.3.4")).resolves.toBe(true);
      expect(error).toHaveBeenCalled();
    });
  });

  describe("clientIp", () => {
    it("uses the first entry of a multi-value x-forwarded-for header", async () => {
      mockUpstash(async () => ({ success: true }));
      const { clientIp } = await import("@/lib/rate-limit");
      const headers = new Headers({
        "x-forwarded-for": "1.1.1.1, 2.2.2.2, 3.3.3.3",
      });
      expect(clientIp(headers)).toBe("1.1.1.1");
    });

    it("trims whitespace around the forwarded IP", async () => {
      mockUpstash(async () => ({ success: true }));
      const { clientIp } = await import("@/lib/rate-limit");
      const headers = new Headers({ "x-forwarded-for": "   4.4.4.4   " });
      expect(clientIp(headers)).toBe("4.4.4.4");
    });

    it("falls back to x-real-ip when x-forwarded-for is absent", async () => {
      mockUpstash(async () => ({ success: true }));
      const { clientIp } = await import("@/lib/rate-limit");
      const headers = new Headers({ "x-real-ip": "9.9.9.9" });
      expect(clientIp(headers)).toBe("9.9.9.9");
    });

    it("returns 'unknown' when no IP headers are present", async () => {
      mockUpstash(async () => ({ success: true }));
      const { clientIp } = await import("@/lib/rate-limit");
      expect(clientIp(new Headers())).toBe("unknown");
    });
  });

  describe("rateLimit: what a change to the limiter must leave as it is", () => {
    type RateLimit = typeof import("@/lib/rate-limit").rateLimit;
    type Kind = Parameters<RateLimit>[0];

    const KINDS: { kind: Kind; limit: number }[] = [
      { kind: "otp-send", limit: 5 },
      { kind: "otp-verify", limit: 10 },
      { kind: "cv-download", limit: 30 },
      { kind: "access-request", limit: 8 },
      { kind: "contact", limit: 4 },
      { kind: "updates-subscribe", limit: 5 },
      { kind: "updates-confirm", limit: 10 },
    ];
    const EMAIL = "visitor@example.com";
    const ADDRESS = "203.0.113.7";
    const STORE = "https://example.upstash.io";
    const KEY = "token-abc";
    const CONSOLE = ["log", "info", "warn", "error", "debug", "trace"] as const;

    const written = (): string =>
      CONSOLE.flatMap((method) => jest.mocked(console[method]).mock.calls.flat())
        .map((value) => inspect(value, { depth: null }))
        .join("\n");
    const check = async (
      rateLimit: RateLimit,
      kind: Kind,
      who: string,
      times: number,
    ): Promise<boolean[]> => {
      const answers: boolean[] = [];
      for (let i = 0; i < times; i += 1) answers.push(await rateLimit(kind, who));
      return answers;
    };
    const settings = (cause: string): void => {
      (process.env as Record<string, string>).NODE_ENV = "production";
      if (cause === "no-credentials") return;
      process.env.UPSTASH_REDIS_REST_URL = STORE;
      process.env.UPSTASH_REDIS_REST_TOKEN = KEY;
    };
    const inProduction = async (cause: string, store: LimitImpl): Promise<RateLimit> => {
      settings(cause);
      mockUpstash(store);
      return (await import("@/lib/rate-limit")).rateLimit;
    };

    beforeEach(() => {
      for (const method of CONSOLE) jest.spyOn(console, method).mockImplementation(() => {});
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it("lets 50 requests through without a line outside production when there are no credentials", async () => {
      mockUpstash(async () => ({ success: false }));
      const { rateLimit } = await import("@/lib/rate-limit");
      await expect(check(rateLimit, "otp-send", EMAIL, 50)).resolves.not.toContain(false);
      expect(written()).toBe("");
    });

    describe("with a store that answers", () => {
      const store = jest.fn<ReturnType<LimitImpl>, [string]>();

      it.each(KINDS)("gives the store's answer for $kind and writes no line", async ({ kind }) => {
        const rateLimit = await inProduction("store", store.mockResolvedValue({ success: true }));
        await expect(check(rateLimit, kind, EMAIL, 50)).resolves.not.toContain(false);
        store.mockResolvedValue({ success: false });
        await expect(check(rateLimit, kind, EMAIL, 2)).resolves.toEqual([false, false]);
        store.mockResolvedValue({ success: true });
        await expect(rateLimit(kind, EMAIL)).resolves.toBe(true);
        expect(written()).toBe("");
      });

      it.each(["cacheBlock", "denyList"])(
        "keeps a refusal the store gives with the reason %s, and writes no line",
        async (reason) => {
          const rateLimit = await inProduction("store", async () => ({ success: false, reason }));
          await expect(check(rateLimit, "otp-send", EMAIL, 6)).resolves.not.toContain(true);
          expect(written()).toBe("");
        },
      );

      it("gives the store every kind's own limit over ten minutes, under its own prefix", async () => {
        process.env.UPSTASH_REDIS_REST_URL = STORE;
        process.env.UPSTASH_REDIS_REST_TOKEN = KEY;
        const { ratelimitCtor } = mockUpstash(async () => ({ success: true }));
        const { rateLimit } = await import("@/lib/rate-limit");
        for (const { kind } of KINDS) await rateLimit(kind, ADDRESS);
        const windows = ratelimitCtor.slidingWindow.mock.calls;
        expect(windows).toEqual(KINDS.map(({ limit }) => [limit, "10 m"]));
        const prefixes = ratelimitCtor.mock.calls.map(([options]) => options.prefix);
        expect(prefixes).toEqual(KINDS.map(({ kind }) => `rl:${kind}`));
      });
    });

    describe("with the real limiter package and a store that never answers", () => {
      type Package = typeof import("@upstash/ratelimit");
      type Store = ConstructorParameters<Package["Ratelimit"]>[0]["redis"];

      const real = (): Package => jest.requireActual<Package>("@upstash/ratelimit");
      const never = (): Promise<never> => new Promise<never>(() => {});
      const silent: Store = { evalsha: never, get: never, set: never };

      beforeEach(() => {
        jest.useFakeTimers();
      });

      it("is told allowed with the reason timeout after five seconds, and not before", async () => {
        const { Ratelimit } = real();
        const limiter = new Ratelimit({
          redis: silent,
          limiter: Ratelimit.slidingWindow(5, "10 m"),
          prefix: "rl:otp-send",
          analytics: false,
        });
        const settled = jest.fn();
        const answer = limiter.limit(EMAIL);
        void answer.then(settled);
        await jest.advanceTimersByTimeAsync(4999);
        expect(settled).not.toHaveBeenCalled();
        await jest.advanceTimersByTimeAsync(1);
        await expect(answer).resolves.toMatchObject({ success: true, reason: "timeout" });
      });
    });
  });
});
