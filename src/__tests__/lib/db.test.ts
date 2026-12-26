type GlobalWithPrisma = typeof globalThis & { prisma?: unknown };

function mockPrisma(): void {
  jest.doMock("@prisma/client", () => ({
    PrismaClient: class {
      opts: unknown;
      tag = "prisma-client";
      constructor(opts?: unknown) {
        this.opts = opts;
      }
      $connect(): string {
        return "connected";
      }
    },
  }));
  jest.doMock("@prisma/adapter-neon", () => ({
    PrismaNeon: class {
      config: unknown;
      constructor(config?: unknown) {
        this.config = config;
      }
    },
  }));
}

describe("db (prisma neon proxy)", () => {
  const ORIGINAL_ENV = process.env;

  beforeEach(() => {
    jest.resetModules();
    process.env = { ...ORIGINAL_ENV };
    delete (globalThis as GlobalWithPrisma).prisma;
  });

  afterAll(() => {
    process.env = ORIGINAL_ENV;
    delete (globalThis as GlobalWithPrisma).prisma;
  });

  it("throws a descriptive error when DATABASE_URL is missing", async () => {
    delete process.env.DATABASE_URL;
    mockPrisma();
    const { db } = await import("@/lib/db");
    expect(() => {
      void (db as unknown as { $connect: unknown }).$connect;
    }).toThrow(/DATABASE_URL is not set/);
  });

  it("returns a bound function for method access when DATABASE_URL is set", async () => {
    process.env.DATABASE_URL = "postgres://user:pass@host/db";
    mockPrisma();
    const { db } = await import("@/lib/db");
    const connect = (db as unknown as { $connect: () => string }).$connect;
    expect(typeof connect).toBe("function");
    expect(connect()).toBe("connected");
  });

  it("returns non-function property values directly", async () => {
    process.env.DATABASE_URL = "postgres://user:pass@host/db";
    mockPrisma();
    const { db } = await import("@/lib/db");
    expect((db as unknown as { tag: string }).tag).toBe("prisma-client");
  });

  it("caches the created client on globalThis", async () => {
    process.env.DATABASE_URL = "postgres://user:pass@host/db";
    mockPrisma();
    const { db } = await import("@/lib/db");
    void (db as unknown as { tag: string }).tag;
    expect((globalThis as GlobalWithPrisma).prisma).toBeDefined();
    const first = (globalThis as GlobalWithPrisma).prisma;
    void (db as unknown as { $connect: unknown }).$connect;
    expect((globalThis as GlobalWithPrisma).prisma).toBe(first);
  });
});

describe("db (the one look without an address)", () => {
  const ORIGINAL_ENV = process.env;
  const WORDS = "DATABASE_URL is not set. Add it to .env.local (pooled Neon connection string).";
  const MODEL = { models: { User: { fields: [] } } };
  const OTHERS = ["user", "$connect", "$transaction", "then", "_engine", "runtimeDataModel"];
  const NEAR = ["_runtimeDataModels", "_RuntimeDataModel", "_runtimeDatamodel", Symbol.iterator];
  let made: unknown[] = [];

  function mockClient(fault?: Error): void {
    jest.doMock("@prisma/client", () => ({
      PrismaClient: class {
        _runtimeDataModel = MODEL;
        tag = "prisma-client";
        constructor() {
          if (fault) throw fault;
        }
      },
    }));
    jest.doMock("@prisma/adapter-neon", () => ({
      PrismaNeon: class {
        constructor(config: { connectionString: string }) {
          made.push(config.connectionString);
        }
      },
    }));
  }

  async function look(...names: (string | symbol)[]): Promise<unknown[]> {
    const { db } = await import("@/lib/db");
    return names.map((name) => {
      try {
        return (db as unknown as Record<string | symbol, unknown>)[name];
      } catch (error) {
        return error;
      }
    });
  }

  beforeEach(() => {
    jest.resetModules();
    process.env = { ...ORIGINAL_ENV };
    delete process.env.DATABASE_URL;
    delete (globalThis as GlobalWithPrisma).prisma;
    made = [];
    mockClient();
  });

  afterAll(() => {
    process.env = ORIGINAL_ENV;
    delete (globalThis as GlobalWithPrisma).prisma;
  });

  it("answers undefined for _runtimeDataModel and makes no client", async () => {
    expect(await look("_runtimeDataModel")).toEqual([undefined]);
    expect(made).toEqual([]);
    expect((globalThis as GlobalWithPrisma).prisma).toBeUndefined();
  });

  it.each([...OTHERS, ...NEAR])("throws today's exact words for %s", async (name) => {
    expect(await look(name)).toEqual([new Error(WORDS)]);
    expect(made).toEqual([]);
  });

  it("still throws for every other name after that one look", async () => {
    const seen = await look("_runtimeDataModel", "user", "_runtimeDataModel", "$connect");
    expect(seen).toEqual([undefined, new Error(WORDS), undefined, new Error(WORDS)]);
    expect(made).toEqual([]);
  });

  it("treats an empty DATABASE_URL as not set", async () => {
    process.env.DATABASE_URL = "";
    expect(await look("_runtimeDataModel", "user")).toEqual([undefined, new Error(WORDS)]);
    expect(made).toEqual([]);
  });

  it.each(["postgres://user:pass@host/db", "   "])(
    "gives the client's own model when DATABASE_URL is %j, and makes the client once",
    async (address) => {
      process.env.DATABASE_URL = address;
      const [first, second, tag] = await look("_runtimeDataModel", "_runtimeDataModel", "tag");
      expect([first === MODEL, second === MODEL, tag]).toEqual([true, true, "prisma-client"]);
      expect(made).toEqual([address]);
    },
  );

  it("gives the client's own model once a client exists, with the address gone", async () => {
    process.env.DATABASE_URL = "postgres://user:pass@host/db";
    await look("tag");
    delete process.env.DATABASE_URL;
    expect((await look("_runtimeDataModel"))[0]).toBe(MODEL);
    expect(made).toHaveLength(1);
  });

  it("uses an address that is set later in the same process", async () => {
    expect(await look("_runtimeDataModel")).toEqual([undefined]);
    process.env.DATABASE_URL = "postgres://user:pass@later/db";
    const [model, tag] = await look("_runtimeDataModel", "tag");
    expect([model === MODEL, tag]).toEqual([true, "prisma-client"]);
    expect(made).toEqual(["postgres://user:pass@later/db"]);
  });

  it.each([{ CI: "true" }, { NODE_ENV: "production" }, { NODE_ENV: "test" }, {}])(
    "answers the same when the other settings are %j",
    async (settings) => {
      const set = ["CI", "NODE_ENV", "DATABASE_URL"];
      const rest = Object.entries(ORIGINAL_ENV).filter(([name]) => !set.includes(name));
      process.env = { ...Object.fromEntries(rest), ...settings } as NodeJS.ProcessEnv;
      expect(await look("_runtimeDataModel", "user")).toEqual([undefined, new Error(WORDS)]);
      expect(made).toEqual([]);
    },
  );

  it("prints nothing, with and without an address", async () => {
    const names = ["log", "info", "warn", "error", "debug"] as const;
    const said = names.map((name) => jest.spyOn(console, name).mockImplementation(() => {}));
    const wrote = [process.stdout, process.stderr].map((stream) =>
      jest.spyOn(stream, "write").mockImplementation(() => true),
    );
    await look("_runtimeDataModel", "user");
    process.env.DATABASE_URL = "postgres://user:pass@host/db";
    await look("_runtimeDataModel", "user");
    const calls = [...said, ...wrote].map((spy) => spy.mock.calls.length);
    [...said, ...wrote].forEach((spy) => spy.mockRestore());
    expect(calls).toEqual([0, 0, 0, 0, 0, 0, 0]);
  });

  it("does not hide an error from making the client", async () => {
    jest.resetModules();
    mockClient(new Error("made up"));
    process.env.DATABASE_URL = "postgres://user:pass@host/db";
    expect(await look("_runtimeDataModel", "user")).toEqual([
      new Error("made up"),
      new Error("made up"),
    ]);
  });

  it.each([
    { VERCEL: "1", VERCEL_ENV: "production" },
    { NEXT_PHASE: "phase-production-build" },
    { GITHUB_ACTIONS: "true" },
    {},
  ])("answers the same when the only settings are %j", async (settings) => {
    process.env = { ...settings } as NodeJS.ProcessEnv;
    expect(await look("_runtimeDataModel", "user")).toEqual([undefined, new Error(WORDS)]);
    expect(made).toEqual([]);
  });

  it("reads no setting but DATABASE_URL", async () => {
    const read: (string | symbol)[] = [];
    for (const settings of [{}, { DATABASE_URL: "postgres://user:pass@host/db" }]) {
      process.env = new Proxy(settings as NodeJS.ProcessEnv, {
        get: (held, name) => (read.push(name), Reflect.get(held, name)),
        has: (held, name) => (read.push(name), Reflect.has(held, name)),
        ownKeys: (held) => (read.push("every name"), Reflect.ownKeys(held)),
      });
      await look("_runtimeDataModel", "user", "_runtimeDataModel");
    }
    expect([...new Set(read)]).toEqual(["DATABASE_URL"]);
  });
});
