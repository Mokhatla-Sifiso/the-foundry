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

  describe("rateLimit: what the store's package is given", () => {
    const LIMITS = {
      "otp-send": 5,
      "otp-verify": 10,
      "cv-download": 30,
      "access-request": 8,
      contact: 4,
      "updates-subscribe": 5,
      "updates-confirm": 10,
      "privacy-consent": 30,
    } as const;
    const KINDS = Object.keys(LIMITS) as (keyof typeof LIMITS)[];

    beforeEach(() => {
      process.env.UPSTASH_REDIS_REST_URL = "https://example.upstash.io";
      process.env.UPSTASH_REDIS_REST_TOKEN = "token-abc";
    });

    it.each(KINDS)("gives %s its limit, its prefix and no memory of its own", async (kind) => {
      const { ratelimitCtor } = mockUpstash(async () => ({ success: true }));
      const { rateLimit } = await import("@/lib/rate-limit");
      await rateLimit(kind, "1.2.3.4");
      expect(ratelimitCtor.slidingWindow.mock.calls).toEqual([[LIMITS[kind], "10 m"]]);
      expect(ratelimitCtor.mock.calls).toEqual([
        [expect.objectContaining({ prefix: `rl:${kind}`, ephemeralCache: false })],
      ]);
    });

    it.each(KINDS)(
      "asks the store again for a refused %s check, and refuses again",
      async (kind) => {
        const evalsha = jest.fn(async () => [-1, LIMITS[kind]]);
        jest.doMock("@upstash/redis", () => ({ Redis: jest.fn(() => ({ evalsha })) }));
        jest.dontMock("@upstash/ratelimit");
        const { rateLimit } = await import("@/lib/rate-limit");
        await expect(rateLimit(kind, "1.2.3.4")).resolves.toBe(false);
        await expect(rateLimit(kind, "1.2.3.4")).resolves.toBe(false);
        expect(evalsha).toHaveBeenCalledTimes(2);
      },
    );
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

  describe("rateLimit: counting in server memory when the store is not used", () => {
    type RateLimit = typeof import("@/lib/rate-limit").rateLimit;
    type Kind = Parameters<RateLimit>[0];

    const CAUSES = ["no-credentials", "error:UrlError", "error:UpstashError", "timeout"];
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
    const MESSAGE = `command failed: ["evalsha","rl:otp-send:${EMAIL}","${ADDRESS}"] at ${STORE} with ${KEY}`;
    const PRIVATE = [EMAIL, ADDRESS, "example.upstash.io", KEY, "command failed", "evalsha"];
    const CONSOLE = ["log", "info", "warn", "error", "debug", "trace"] as const;
    const failure = (name: string): Error => Object.assign(new Error(MESSAGE), { name });

    const upTo = (limit: number): boolean[] => [...Array<boolean>(limit).fill(true), false];
    const lines = (cause: string, kind: Kind, limit: number): string[][] =>
      upTo(limit).map((allowed) => [
        `[rate-limit] store not used, counted in server memory: cause=${cause} kind=${kind} allowed=${allowed}`,
      ]);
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
    const inProduction = async (cause: string, store?: LimitImpl): Promise<RateLimit> => {
      settings(cause);
      const slow: LimitImpl = async () => ({ success: true, reason: "timeout" });
      const failing: LimitImpl = async () => {
        throw failure("UpstashError");
      };
      const { redisCtor } = mockUpstash(store ?? (cause === "timeout" ? slow : failing));
      if (cause === "error:UrlError") {
        redisCtor.mockImplementation(() => {
          throw failure("UrlError");
        });
      }
      return (await import("@/lib/rate-limit")).rateLimit;
    };

    beforeEach(() => {
      for (const method of CONSOLE) jest.spyOn(console, method).mockImplementation(() => {});
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    describe.each(CAUSES)("cause %s", (cause) => {
      it.each(KINDS)("lets $limit $kind checks through and refuses the next", async (policy) => {
        const rateLimit = await inProduction(cause);
        const answers = await check(rateLimit, policy.kind, EMAIL, policy.limit + 1);
        expect(answers).toEqual(upTo(policy.limit));
      });

      it.each(KINDS)("writes one line for each $kind check", async ({ kind, limit }) => {
        const rateLimit = await inProduction(cause);
        await check(rateLimit, kind, EMAIL, limit + 1);
        expect(jest.mocked(console.error).mock.calls).toEqual(lines(cause, kind, limit));
      });

      it("writes no email address, network address, store address, key or error message", async () => {
        const rateLimit = await inProduction(cause);
        await check(rateLimit, "otp-send", EMAIL, 6);
        await check(rateLimit, "otp-send", ADDRESS, 6);
        expect(console.error).toHaveBeenCalledTimes(12);
        for (const secret of PRIVATE) expect(written()).not.toContain(secret);
      });

      it("lets exactly 5 of twenty code requests started together through", async () => {
        const rateLimit = await inProduction(cause);
        const together = Array.from({ length: 20 }, () => rateLimit("otp-send", EMAIL));
        expect((await Promise.all(together)).filter(Boolean)).toHaveLength(5);
      });
    });

    it.each([
      ["a string", `connect failed for ${EMAIL} at ${ADDRESS}`],
      ["a plain object with a name", { name: EMAIL, message: MESSAGE }],
      ["null", null],
      ["undefined", undefined],
    ])(
      "names the cause error:unknown and writes nothing private when %s is thrown",
      async (_, thrown) => {
        const rateLimit = await inProduction("store", async () => {
          throw thrown;
        });
        await expect(check(rateLimit, "otp-send", EMAIL, 6)).resolves.toEqual(upTo(5));
        expect(jest.mocked(console.error).mock.calls).toEqual(
          lines("error:unknown", "otp-send", 5),
        );
        for (const secret of PRIVATE) expect(written()).not.toContain(secret);
      },
    );

    it("lets the person through again after ten minutes, and not before", async () => {
      jest.useFakeTimers({ now: new Date("2026-12-25T00:00:00Z") });
      const rateLimit = await inProduction("no-credentials");
      await expect(check(rateLimit, "otp-send", EMAIL, 6)).resolves.toEqual(upTo(5));
      jest.setSystemTime(new Date("2026-12-25T00:09:59Z"));
      await expect(rateLimit("otp-send", EMAIL)).resolves.toBe(false);
      jest.setSystemTime(new Date("2026-12-25T00:10:00Z"));
      await expect(rateLimit("otp-send", EMAIL)).resolves.toBe(true);
    });

    it("does not count a refused check, so trying again does not lengthen the wait", async () => {
      jest.useFakeTimers({ now: new Date("2026-12-25T00:00:00Z") });
      const rateLimit = await inProduction("no-credentials");
      await check(rateLimit, "otp-send", EMAIL, 5);
      jest.setSystemTime(new Date("2026-12-25T00:05:00Z"));
      await expect(check(rateLimit, "otp-send", EMAIL, 5)).resolves.not.toContain(true);
      jest.setSystemTime(new Date("2026-12-25T00:10:00Z"));
      await expect(check(rateLimit, "otp-send", EMAIL, 6)).resolves.toEqual(upTo(5));
    });

    it("keeps a count for each person and for each kind", async () => {
      const rateLimit = await inProduction("no-credentials");
      await expect(check(rateLimit, "otp-send", EMAIL, 6)).resolves.toEqual(upTo(5));
      await expect(check(rateLimit, "otp-send", "other@example.com", 6)).resolves.toEqual(upTo(5));
      await expect(check(rateLimit, "updates-subscribe", EMAIL, 6)).resolves.toEqual(upTo(5));
      await expect(rateLimit("otp-send", EMAIL)).resolves.toBe(false);
    });

    it("forgets the first person after 5001 different people, and not the latest", async () => {
      const rateLimit = await inProduction("no-credentials");
      await expect(check(rateLimit, "otp-send", "person-0", 6)).resolves.toEqual(upTo(5));
      for (let i = 1; i <= 5000; i += 1) await rateLimit("otp-send", `person-${i}`);
      await expect(check(rateLimit, "otp-send", "person-5000", 5)).resolves.toEqual(upTo(4));
      await expect(rateLimit("otp-send", "person-0")).resolves.toBe(true);
    });

    it("forgets the person not seen for the longest time first", async () => {
      const rateLimit = await inProduction("no-credentials");
      await check(rateLimit, "otp-send", "person-0", 5);
      await check(rateLimit, "otp-send", "person-1", 5);
      for (let i = 2; i <= 4999; i += 1) await rateLimit("otp-send", `person-${i}`);
      await expect(rateLimit("otp-send", "person-0")).resolves.toBe(false);
      await rateLimit("otp-send", "person-5000");
      await expect(rateLimit("otp-send", "person-0")).resolves.toBe(false);
      await expect(rateLimit("otp-send", "person-1")).resolves.toBe(true);
    });

    it("says in the one warning that requests are counted in server memory", async () => {
      const rateLimit = await inProduction("no-credentials");
      await check(rateLimit, "otp-send", EMAIL, 2);
      expect(console.warn).toHaveBeenCalledTimes(1);
      const warning = jest.mocked(console.warn).mock.calls[0]?.[0];
      expect(warning).toContain(
        "No Upstash/KV credentials found; requests are counted in server memory only.",
      );
      expect(warning).not.toContain("NOT rate limited");
    });

    describe("forgetting a key ten minutes after its last counted request", () => {
      const MINUTE = 60_000;
      const OTHER = "other@example.com";
      const outage = (): jest.Mock<ReturnType<LimitImpl>, [string]> =>
        jest.fn<ReturnType<LimitImpl>, [string]>().mockRejectedValueOnce(failure("UpstashError"));
      const pause = (minutes: number): void => {
        jest.setSystemTime(Date.now() + minutes * MINUTE);
      };
      let held: () => string[];

      beforeEach(() => {
        jest.useFakeTimers({ now: new Date("2026-12-25T00:00:00Z") });
        held = () => [];
        const set = Map.prototype.set;
        jest.spyOn(Map.prototype, "set").mockImplementation(function (
          this: Map<string, unknown>,
          key: unknown,
          value: unknown,
        ) {
          const counted = KINDS.some(({ kind }) => String(key).startsWith(`${kind}:`));
          if (counted) held = () => [...this.keys()];
          return set.call(this, key, value);
        });
      });

      it.each(KINDS)(
        "holds the key of one $kind check for ten minutes and then nothing, with no further check",
        async ({ kind }) => {
          const rateLimit = await inProduction("no-credentials");
          await rateLimit(kind, EMAIL);
          jest.advanceTimersByTime(10 * MINUTE - 1);
          expect(held()).toEqual([`${kind}:${EMAIL}`]);
          jest.advanceTimersByTime(1);
          expect(held()).toEqual([]);
          expect(jest.getTimerCount()).toBe(0);
        },
      );

      it("keeps a key in its window, with its count, when another key's time comes", async () => {
        const rateLimit = await inProduction("no-credentials");
        await rateLimit("otp-send", EMAIL);
        jest.advanceTimersByTime(4 * MINUTE);
        await check(rateLimit, "otp-send", OTHER, 5);
        expect(held()).toEqual([`otp-send:${EMAIL}`, `otp-send:${OTHER}`]);
        jest.advanceTimersByTime(6 * MINUTE);
        expect(held()).toEqual([`otp-send:${OTHER}`]);
        await expect(rateLimit("otp-send", OTHER)).resolves.toBe(false);
        jest.advanceTimersByTime(4 * MINUTE - 1);
        expect(held()).toEqual([`otp-send:${OTHER}`]);
        jest.advanceTimersByTime(1);
        expect(held()).toEqual([]);
        expect(jest.getTimerCount()).toBe(0);
      });

      it("does not hold a refused person longer however often they try, and holds a counted one longer", async () => {
        const rateLimit = await inProduction("no-credentials");
        await check(rateLimit, "otp-send", EMAIL, 5);
        await rateLimit("otp-send", OTHER);
        for (let minute = 1; minute <= 9; minute += 1) {
          jest.advanceTimersByTime(MINUTE);
          await expect(rateLimit("otp-send", EMAIL)).resolves.toBe(false);
        }
        await expect(rateLimit("otp-send", OTHER)).resolves.toBe(true);
        expect(jest.getTimerCount()).toBeLessThanOrEqual(held().length);
        jest.advanceTimersByTime(MINUTE);
        expect(held()).toEqual([`otp-send:${OTHER}`]);
        jest.advanceTimersByTime(9 * MINUTE - 1);
        expect(held()).toEqual([`otp-send:${OTHER}`]);
        jest.advanceTimersByTime(1);
        expect(held()).toEqual([]);
      });

      it("removes every key past its time at anybody's check when no timer has fired, wherever it stands", async () => {
        const rateLimit = await inProduction("no-credentials");
        await check(rateLimit, "otp-send", EMAIL, 5);
        await rateLimit("updates-confirm", EMAIL);
        pause(1);
        await rateLimit("otp-send", OTHER);
        pause(1);
        await expect(rateLimit("otp-send", EMAIL)).resolves.toBe(false);
        pause(8);
        await rateLimit("contact", ADDRESS);
        expect(held()).toEqual([`otp-send:${OTHER}`, `contact:${ADDRESS}`]);
      });

      it("removes a key past its time at a check that is itself refused", async () => {
        const rateLimit = await inProduction("no-credentials");
        await rateLimit("otp-send", EMAIL);
        pause(1);
        await check(rateLimit, "otp-send", OTHER, 5);
        pause(9);
        await expect(rateLimit("otp-send", OTHER)).resolves.toBe(false);
        expect(held()).toEqual([`otp-send:${OTHER}`]);
      });

      it("removes a key left from an outage at the first check the store answers, and gives the store's answer", async () => {
        const rateLimit = await inProduction(
          "store",
          outage().mockResolvedValue({ success: false }),
        );
        await expect(rateLimit("otp-send", EMAIL)).resolves.toBe(true);
        expect(held()).toEqual([`otp-send:${EMAIL}`]);
        pause(10);
        await expect(rateLimit("otp-send", OTHER)).resolves.toBe(false);
        expect(held()).toEqual([]);
      });

      it("holds a key that was pushed out and counted again for ten minutes from the new count", async () => {
        const rateLimit = await inProduction("no-credentials");
        await rateLimit("otp-send", EMAIL);
        jest.advanceTimersByTime(MINUTE);
        for (let i = 1; i <= 5000; i += 1) await rateLimit("otp-send", `person-${i}`);
        expect(held()).not.toContain(`otp-send:${EMAIL}`);
        jest.advanceTimersByTime(4 * MINUTE);
        await rateLimit("otp-send", EMAIL);
        jest.advanceTimersByTime(10 * MINUTE - 1);
        expect(held()).toEqual([`otp-send:${EMAIL}`]);
        jest.advanceTimersByTime(1);
        expect(held()).toEqual([]);
        expect(jest.getTimerCount()).toBe(0);
      });

      it("writes nothing when a check or the timer removes a key", async () => {
        const store = outage().mockRejectedValueOnce(failure("UpstashError"));
        const rateLimit = await inProduction("store", store.mockResolvedValue({ success: true }));
        await rateLimit("otp-send", EMAIL);
        pause(5);
        await rateLimit("otp-send", ADDRESS);
        for (const method of CONSOLE) jest.mocked(console[method]).mockClear();
        pause(5);
        await rateLimit("otp-send", OTHER);
        jest.advanceTimersByTime(10 * MINUTE);
        expect(written()).toBe("");
      });

      it("forgets a person counted between two looks at their exact time", async () => {
        const rateLimit = await inProduction("no-credentials");
        await rateLimit("otp-send", EMAIL);
        jest.advanceTimersByTime(MINUTE / 2);
        await rateLimit("otp-send", OTHER);
        jest.advanceTimersByTime(10 * MINUTE - 1);
        expect(held()).toEqual([`otp-send:${OTHER}`]);
        jest.advanceTimersByTime(1);
        expect(held()).toEqual([]);
        expect(jest.getTimerCount()).toBe(0);
      });

      describe("when the server was paused or its clock was set back", () => {
        const KEY_HELD = `otp-send:${EMAIL}`;
        const run = (minutes: number): void => {
          jest.advanceTimersByTime(minutes * MINUTE);
        };
        const setBack = (minutes: number): void => {
          jest.setSystemTime(Date.now() - minutes * MINUTE);
        };

        it("forgets a key within a minute of running again after an hour's pause", async () => {
          const rateLimit = await inProduction("no-credentials");
          await rateLimit("otp-send", EMAIL);
          run(1);
          pause(60);
          expect(held()).toEqual([KEY_HELD]);
          run(1);
          expect(held()).toEqual([]);
          expect(jest.getTimerCount()).toBe(0);
        });

        it("forgets in ten minutes a key counted after the clock went back an hour", async () => {
          const rateLimit = await inProduction("no-credentials");
          await rateLimit("otp-send", EMAIL);
          setBack(60);
          run(10);
          await rateLimit("otp-send", OTHER);
          expect(held()).toContain(`otp-send:${OTHER}`);
          run(10);
          expect(held()).not.toContain(`otp-send:${OTHER}`);
        });

        it("forgets a key counted before the clock went back an hour, at the next look", async () => {
          const rateLimit = await inProduction("no-credentials");
          await rateLimit("otp-send", EMAIL);
          run(3);
          setBack(60);
          expect(held()).toEqual([KEY_HELD]);
          run(1);
          expect(held()).toEqual([]);
          expect(jest.getTimerCount()).toBe(0);
        });

        it("lets a person at the limit through, with a full new count, once the clock went back an hour", async () => {
          const rateLimit = await inProduction("no-credentials");
          await expect(check(rateLimit, "otp-send", EMAIL, 6)).resolves.toEqual(upTo(5));
          setBack(60);
          await expect(check(rateLimit, "otp-send", EMAIL, 6)).resolves.toEqual(upTo(5));
        });

        it("keeps a person at the limit refused and held when the clock goes back exactly a minute", async () => {
          const rateLimit = await inProduction("no-credentials");
          await expect(check(rateLimit, "otp-send", EMAIL, 6)).resolves.toEqual(upTo(5));
          setBack(1);
          await expect(rateLimit("otp-send", EMAIL)).resolves.toBe(false);
          expect(held()).toEqual([KEY_HELD]);
        });

        it("writes nothing when it forgets such a key, and leaves no timer waiting", async () => {
          const rateLimit = await inProduction("no-credentials");
          const timers: number[] = [];
          const step = (move: () => void): void => {
            move();
            timers.push(jest.getTimerCount());
          };
          await rateLimit("otp-send", EMAIL);
          for (const method of CONSOLE) jest.mocked(console[method]).mockClear();
          for (const move of [() => run(1), () => pause(60), () => run(1), () => run(10)])
            step(move);
          expect(held()).toEqual([]);
          expect(written()).toBe("");
          await rateLimit("otp-send", OTHER);
          for (const method of CONSOLE) jest.mocked(console[method]).mockClear();
          for (const move of [() => run(3), () => setBack(60), () => run(1), () => run(70)])
            step(move);
          expect(held()).toEqual([]);
          expect(written()).toBe("");
          expect(Math.max(...timers)).toBeLessThanOrEqual(1);
          expect(jest.getTimerCount()).toBe(0);
        });

        it("forgets a person at the limit within a minute, once the clock went back three minutes", async () => {
          const rateLimit = await inProduction("no-credentials");
          await expect(check(rateLimit, "otp-send", EMAIL, 6)).resolves.toEqual(upTo(5));
          setBack(3);
          run(1);
          expect(held()).toEqual([]);
          expect(jest.getTimerCount()).toBe(0);
          await expect(check(rateLimit, "otp-send", EMAIL, 6)).resolves.toEqual(upTo(5));
        });

        it("forgets only the person counted after the moment the clock went back to", async () => {
          const rateLimit = await inProduction("no-credentials");
          await expect(check(rateLimit, "otp-send", OTHER, 6)).resolves.toEqual(upTo(5));
          await expect(rateLimit("otp-send", EMAIL)).resolves.toBe(true);
          run(4);
          await expect(rateLimit("otp-send", EMAIL)).resolves.toBe(true);
          setBack(3);
          run(1);
          expect(held()).toEqual([`otp-send:${OTHER}`]);
          await expect(rateLimit("otp-send", OTHER)).resolves.toBe(false);
        });
      });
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

      it.each(KINDS)(
        "does not count the store's $kind traffic: after 50 allowed answers and a failure, $limit pass",
        async ({ kind, limit }) => {
          const rateLimit = await inProduction("store", store.mockResolvedValue({ success: true }));
          await check(rateLimit, kind, EMAIL, 50);
          store.mockRejectedValue(failure("UpstashError"));
          await expect(check(rateLimit, kind, EMAIL, limit + 1)).resolves.toEqual(upTo(limit));
        },
      );

      it("takes the store's answer again, without a line, once the store is back", async () => {
        const rateLimit = await inProduction(
          "store",
          store.mockRejectedValue(failure("UpstashError")),
        );
        await expect(check(rateLimit, "otp-send", EMAIL, 6)).resolves.toEqual(upTo(5));
        store.mockResolvedValue({ success: true });
        await expect(check(rateLimit, "otp-send", EMAIL, 50)).resolves.not.toContain(false);
        store.mockResolvedValue({ success: false });
        await expect(rateLimit("otp-send", "other@example.com")).resolves.toBe(false);
        expect(console.error).toHaveBeenCalledTimes(6);
      });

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

      it("counts in memory while the package waits: 5 code requests pass, the 6th does not", async () => {
        settings("timeout");
        jest.doMock("@upstash/redis", () => ({ Redis: jest.fn(() => silent) }));
        jest.doMock("@upstash/ratelimit", real);
        const { rateLimit } = await import("@/lib/rate-limit");
        const answers: boolean[] = [];
        for (let i = 0; i < 6; i += 1) {
          const answer = rateLimit("otp-send", EMAIL);
          await jest.advanceTimersByTimeAsync(5000);
          answers.push(await answer);
        }
        expect(answers).toEqual(upTo(5));
        expect(jest.mocked(console.error).mock.calls).toEqual(lines("timeout", "otp-send", 5));
      });
    });
  });
});
