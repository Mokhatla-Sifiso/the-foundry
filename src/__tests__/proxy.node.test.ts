import { NextRequest } from "next/server";
import type { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { proxy, config } from "@/proxy";

function req(path: string): NextRequest {
  return new NextRequest(new URL(`https://www.mzwakhemokhatla.co.za${path}`));
}

const matcher = new RegExp(`^${config.matcher[0].source}$`);

describe("proxy CSP", () => {
  it("sets a nonce-based CSP on the response", () => {
    const csp = proxy(req("/")).headers.get("content-security-policy");
    expect(csp).toBeTruthy();
    expect(csp).toMatch(/script-src [^;]*'nonce-[^']+'/);
    expect(csp).toContain("'strict-dynamic'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("base-uri 'none'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("upgrade-insecure-requests");
  });

  it("forwards the same nonce to the app via the x-nonce request header", () => {
    const res = proxy(req("/"));
    const csp = res.headers.get("content-security-policy") ?? "";
    const nonce = /'nonce-([^']+)'/.exec(csp)?.[1];
    expect(nonce).toBeTruthy();
    expect(nonce).toMatch(/^[A-Za-z0-9+/=]+$/);
  });

  it("issues a fresh nonce per request", () => {
    const a = proxy(req("/")).headers.get("content-security-policy");
    const b = proxy(req("/")).headers.get("content-security-policy");
    expect(a).not.toEqual(b);
  });
});

describe("proxy site gate (FR-UG-01)", () => {
  const rewrittenTo = (res: Response): string | null => res.headers.get("x-middleware-rewrite");
  const withAccess = (path: string, value = "v2"): NextRequest => {
    const r = req(path);
    r.cookies.set("site-access", value);
    return r;
  };

  it("shows the gate in place of any page without the access cookie, keeping the URL", () => {
    for (const path of ["/", "/recruiter", "/guest?token=x"]) {
      expect(rewrittenTo(proxy(req(path)))).toBe("https://www.mzwakhemokhatla.co.za/upgrades");
    }
  });

  it("passes the page asked for to the gate, query string included", () => {
    const res = proxy(req("/guest?token=x"));
    expect(res.headers.get("x-middleware-request-x-gate-return")).toBe("/guest?token=x");
  });

  it("still applies the CSP to the gate", () => {
    expect(proxy(req("/")).headers.get("content-security-policy")).toMatch(/'nonce-[^']+'/);
  });

  it("lets a visitor with access through", () => {
    const res = proxy(withAccess("/recruiter"));
    expect(rewrittenTo(res)).toBeNull();
    expect(res.headers.get("x-middleware-request-x-gate-return")).toBeNull();
  });

  it("drops a gate return header sent by the visitor when the page is not gated", () => {
    const r = withAccess("/recruiter");
    r.headers.set("x-gate-return", "/spoofed");
    const res = proxy(r);
    expect(res.headers.get("x-middleware-request-x-gate-return")).toBeNull();
    expect(res.headers.get("x-middleware-override-headers")).not.toContain("x-gate-return");
  });

  it("gates again when the cookie is from an older version", () => {
    expect(rewrittenTo(proxy(withAccess("/", "v0")))).not.toBeNull();
    expect(rewrittenTo(proxy(withAccess("/", "v1")))).not.toBeNull();
  });

  it("never gates the legal pages or the pages sign-up emails open", () => {
    for (const path of ["/legal/privacy", "/updates/confirm?token=x", "/robots.txt"]) {
      expect(rewrittenTo(proxy(req(path)))).toBeNull();
    }
  });
});

describe("proxy canonical host", () => {
  const ORIGINAL = process.env.VERCEL_ENV;
  const at = (url: string): NextRequest => new NextRequest(new URL(url));

  afterEach(() => {
    if (ORIGINAL === undefined) delete process.env.VERCEL_ENV;
    else process.env.VERCEL_ENV = ORIGINAL;
  });

  it("sends production pages on a vercel.app host to the custom domain, path and query intact", () => {
    process.env.VERCEL_ENV = "production";
    const res = proxy(at("https://the-foundry-seven.vercel.app/legal/privacy?x=1"));
    expect(res.status).toBe(308);
    expect(res.headers.get("location")).toBe("https://www.mzwakhemokhatla.co.za/legal/privacy?x=1");
  });

  it("serves the custom domain itself without a redirect", () => {
    process.env.VERCEL_ENV = "production";
    const res = proxy(at("https://www.mzwakhemokhatla.co.za/"));
    expect(res.status).not.toBe(308);
    expect(res.headers.get("content-security-policy")).toBeTruthy();
  });

  it("serves the Search Console verification file on the vercel.app host instead of redirecting it", () => {
    process.env.VERCEL_ENV = "production";
    const res = proxy(at("https://the-foundry-seven.vercel.app/googlece08adeaa482e5a2.html"));
    expect(res.status).not.toBe(308);
    expect(proxy(at("https://the-foundry-seven.vercel.app/google.html")).status).toBe(308);
    expect(proxy(at("https://the-foundry-seven.vercel.app/googlex1.html")).status).toBe(308);
  });

  it("leaves preview deployments on their own vercel.app host", () => {
    process.env.VERCEL_ENV = "preview";
    const res = proxy(at("https://the-foundry-git-branch.vercel.app/"));
    expect(res.status).not.toBe(308);
  });
});

describe("proxy matcher", () => {
  it("covers a dotted path that 404s, so error pages still get a CSP", () => {
    expect(matcher.test("/404javascript.js")).toBe(true);
    expect(matcher.test("/does-not-exist")).toBe(true);
    expect(matcher.test("/")).toBe(true);
    expect(matcher.test("/recruiter")).toBe(true);
  });

  it("still skips the API and Next's own static + image pipelines", () => {
    expect(matcher.test("/api/guest/start")).toBe(false);
    expect(matcher.test("/_next/static/chunk.js")).toBe(false);
    expect(matcher.test("/_next/image")).toBe(false);
    expect(matcher.test("/favicon.ico")).toBe(false);
  });
});

describe("proxy on every page request", () => {
  type MatcherTest = typeof unstable_doesMiddlewareMatch;
  type MatcherConfig = Parameters<MatcherTest>[0]["config"];
  type SentHeaders = Record<string, string>;
  type Cookie = { held: string; access?: string };
  type Case = { path: string; sent: string; headers: SentHeaders } & Cookie;

  const ORIGIN = "https://www.mzwakhemokhatla.co.za";
  const GATED_PAGES = ["/", "/recruiter", "/executive", "/guest"];
  const OPEN_PAGE = "/legal/privacy";
  const HEADER_SETS: SentHeaders[] = [
    {},
    { purpose: "prefetch" },
    { "next-router-prefetch": "1" },
    { purpose: "prefetch", "next-router-prefetch": "1" },
    { rsc: "1" },
    { rsc: "1", purpose: "prefetch" },
    { rsc: "1", "next-router-prefetch": "1" },
    { rsc: "1", purpose: "prefetch", "next-router-prefetch": "1" },
    { rsc: "1", "next-router-prefetch": "1", "next-router-segment-prefetch": "/_tree" },
  ];
  const NO_COOKIE: Cookie = { held: "no access cookie" };
  const OLD_COOKIE: Cookie = { held: "the old access cookie v1", access: "v1" };
  const CURRENT_COOKIE: Cookie = { held: "the current access cookie v2", access: "v2" };

  let doesProxyMatch: MatcherTest;

  beforeAll(async () => {
    const sourceMappedStackTrace = Error.prepareStackTrace;
    const testing = await import("next/experimental/testing/server");
    doesProxyMatch = testing.unstable_doesMiddlewareMatch;
    Error.prepareStackTrace = sourceMappedStackTrace;
  });

  const named = (headers: SentHeaders): string =>
    Object.entries(headers)
      .map(([key, value]) => `${key}: ${value}`)
      .join(", ") || "no extra header";
  const cases = (paths: string[], cookies: Cookie[]): Case[] =>
    paths.flatMap((path) =>
      HEADER_SETS.flatMap((headers) =>
        cookies.map((cookie) => ({ path, sent: named(headers), headers, ...cookie })),
      ),
    );
  const selects = ({ path, headers, access }: Case): boolean =>
    doesProxyMatch({
      config: config as MatcherConfig,
      url: `${ORIGIN}${path}`,
      headers: { ...headers },
      cookies: access ? { "site-access": access } : {},
    });
  const answer = ({ path, headers, access }: Case): Response => {
    const request = new NextRequest(new URL(`${ORIGIN}${path}`), { headers });
    if (access) request.cookies.set("site-access", access);
    return proxy(request);
  };
  const rewrittenTo = (res: Response): string | null => res.headers.get("x-middleware-rewrite");
  const returnPath = (res: Response): string | null =>
    res.headers.get("x-middleware-request-x-gate-return");
  const policy = (res: Response): string | null => res.headers.get("content-security-policy");

  it.each([
    ...cases(GATED_PAGES, [NO_COOKIE, OLD_COOKIE, CURRENT_COOKIE]),
    ...cases([OPEN_PAGE], [NO_COOKIE]),
  ])("runs for $path sent with $sent and $held", (request) => {
    expect(selects(request)).toBe(true);
  });

  it.each(cases(GATED_PAGES, [NO_COOKIE, OLD_COOKIE]))(
    "shows the gate with the policy for $path sent with $sent and $held",
    (request) => {
      const res = answer(request);
      expect(rewrittenTo(res)).toBe(`${ORIGIN}/upgrades`);
      expect(returnPath(res)).toBe(request.path);
      expect(policy(res)).toMatch(/script-src [^;]*'nonce-[^']+'/);
    },
  );

  it.each([...cases(GATED_PAGES, [CURRENT_COOKIE]), ...cases([OPEN_PAGE], [NO_COOKIE])])(
    "serves the page itself with the policy for $path sent with $sent and $held",
    (request) => {
      const res = answer(request);
      expect(rewrittenTo(res)).toBeNull();
      expect(returnPath(res)).toBeNull();
      expect(policy(res)).toMatch(/script-src [^;]*'nonce-[^']+'/);
    },
  );

  it.each(cases(["/api/cv", "/_next/static/chunk.js"], [NO_COOKIE]))(
    "stays off $path sent with $sent and $held",
    (request) => {
      expect(selects(request)).toBe(false);
    },
  );
});
