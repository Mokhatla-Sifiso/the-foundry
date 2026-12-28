import { readFileSync } from "node:fs";

type Route = { GET: (request: Request) => Response | Promise<Response>; dynamic?: unknown };

const SOURCE = "src/app/api/version/route.ts";
const COMMIT = "0123456789abcdef0123456789abcdef01234567";
const OTHER = "89abcdef0123456789abcdef0123456789abcdef";
const NEARBY = ["NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA", "VERCEL_GIT_PREVIOUS_SHA", "GITHUB_SHA"];
const GUARDED = [
  "@/lib/db",
  "@/lib/rate-limit",
  "@prisma/client",
  "@upstash/redis",
  "@upstash/ratelimit",
  "resend",
];
const ORIGINAL_ENV = process.env;

const route = (): Route => {
  readFileSync(SOURCE);
  return jest.requireActual<Route>("@/app/api/version/route");
};
const ask = async (commit?: string): Promise<Response> => {
  if (commit === undefined) delete process.env.VERCEL_GIT_COMMIT_SHA;
  else process.env.VERCEL_GIT_COMMIT_SHA = commit;
  return route().GET(new Request("https://mzwakhe.dev/api/version"));
};

describe("GET /api/version", () => {
  beforeEach(() => {
    process.env = { ...ORIGINAL_ENV };
    for (const name of NEARBY) delete process.env[name];
  });

  afterAll(() => {
    process.env = ORIGINAL_ENV;
  });

  it("answers 200 with the status and the commit, in exactly two fields, and is not stored", async () => {
    const res = await ask(COMMIT);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toStrictEqual({ status: "ok", commit: COMMIT });
  });

  it.each([
    ["is missing", undefined],
    ["is empty", ""],
    ["has 7 characters", COMMIT.slice(0, 7)],
    ["has 39 characters", COMMIT.slice(1)],
    ["has 41 characters", `${COMMIT}0`],
    ["has a capital letter", COMMIT.toUpperCase()],
    ["has a letter after f", `g${COMMIT.slice(1)}`],
    ["has a space in front of a good commit", ` ${COMMIT}`],
    ["has a line break after a good commit", `${COMMIT}\n`],
    ["has a good commit on its second line", `main\n${COMMIT}`],
  ])("answers 200 with the commit unknown when the value %s", async (_, value) => {
    const res = await ask(value);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toStrictEqual({ status: "ok", commit: "unknown" });
  });

  it("never takes the commit from another variable", async () => {
    for (const name of NEARBY) process.env[name] = OTHER;
    expect(await (await ask()).json()).toStrictEqual({ status: "ok", commit: "unknown" });
    expect(await (await ask(COMMIT)).json()).toStrictEqual({ status: "ok", commit: COMMIT });
    expect(
      readFileSync(SOURCE, "utf8").match(/process\.env(?!\.VERCEL_GIT_COMMIT_SHA\b)/g),
    ).toBeNull();
  });

  it("reads the commit when it is asked, not when it is loaded", async () => {
    route();
    expect(await (await ask(COMMIT)).json()).toMatchObject({ commit: COMMIT });
    expect(await (await ask(OTHER)).json()).toMatchObject({ commit: OTHER });
    expect(await (await ask()).json()).toMatchObject({ commit: "unknown" });
  });

  it("is always run on the server, and offers GET and no other method", () => {
    expect(route().dynamic).toBe("force-dynamic");
    expect(typeof route().GET).toBe("function");
    for (const method of ["HEAD", "OPTIONS", "POST", "PUT", "PATCH", "DELETE"]) {
      expect(route()).not.toHaveProperty(method);
    }
  });

  it("loads without the database, the limiter, the store or the mail service", () => {
    const loaded: string[] = [];
    for (const name of GUARDED) {
      jest.doMock(name, () => {
        loaded.push(name);
        return {};
      });
    }
    jest.isolateModules(() => {
      route();
    });
    for (const name of GUARDED) jest.dontMock(name);
    expect(loaded).toEqual([]);
  });
});
