import type { rateLimit as RateLimit } from "@/lib/rate-limit";

const LIMIT = {
  kind: "privacy-consent" as string as Parameters<typeof RateLimit>[0],
  requests: 30,
};
const ORIGINAL_ENV = process.env;
const slidingWindow = jest.fn();
const Ratelimit = Object.assign(jest.fn(), { slidingWindow });

describe("the limit of the address that saves a privacy choice", () => {
  beforeEach(() => {
    jest.resetModules();
    jest.doMock("@upstash/redis", () => ({ Redis: jest.fn() }));
    jest.doMock("@upstash/ratelimit", () => ({ Ratelimit }));
    Ratelimit.mockReset().mockImplementation(() => ({ limit: async () => ({ success: true }) }));
    slidingWindow.mockReset().mockReturnValue("sliding-window");
    process.env = { ...ORIGINAL_ENV, NODE_ENV: "production" };
    for (const name of ["UPSTASH_REDIS_REST", "KV_REST_API"])
      for (const part of ["URL", "TOKEN"]) delete process.env[`${name}_${part}`];
    jest.spyOn(console, "warn").mockImplementation(() => undefined);
    jest.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    process.env = ORIGINAL_ENV;
  });

  it(`lets ${LIMIT.requests} requests of one network address through, and not the next`, async () => {
    const { rateLimit } = await import("@/lib/rate-limit");
    const answers: boolean[] = [];
    for (let i = 0; i <= LIMIT.requests; i += 1)
      answers.push(await rateLimit(LIMIT.kind, "ip:1.2.3.4"));
    expect(answers).toEqual([...Array<boolean>(LIMIT.requests).fill(true), false]);
    await expect(rateLimit(LIMIT.kind, "ip:5.6.7.8")).resolves.toBe(true);
    expect(Ratelimit).not.toHaveBeenCalled();
  });

  it("gives the store the same limit over ten minutes, under its own prefix", async () => {
    process.env.UPSTASH_REDIS_REST_URL = "https://example.upstash.io";
    process.env.UPSTASH_REDIS_REST_TOKEN = "token-abc";
    const { rateLimit } = await import("@/lib/rate-limit");
    await expect(rateLimit(LIMIT.kind, "ip:1.2.3.4")).resolves.toBe(true);
    expect(slidingWindow.mock.calls).toEqual([[LIMIT.requests, "10 m"]]);
    expect(Ratelimit.mock.calls).toEqual([
      [expect.objectContaining({ prefix: `rl:${LIMIT.kind}` })],
    ]);
  });
});
