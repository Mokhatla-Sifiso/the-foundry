const SITE = "https://www.mzwakhemokhatla.co.za";
const VERSION = "/api/version";
const PAGES = [
  { path: "/", gated: true },
  { path: "/privacy", gated: true },
  { path: "/legal/privacy", gated: false },
];
const SECURITY_HEADERS = [
  "Strict-Transport-Security",
  "X-Content-Type-Options",
  "X-Frame-Options",
  "Referrer-Policy",
  "X-XSS-Protection",
  "X-DNS-Prefetch-Control",
  "Cross-Origin-Opener-Policy",
  "Cross-Origin-Resource-Policy",
  "Permissions-Policy",
];
const COMMIT = /^[0-9a-f]{40}$/;
const LOCAL = /^http:\/\/127\.0\.0\.1:([1-9][0-9]{0,4})$/;
const TRIES = 3;
const LIMIT_MS = 10_000;
const WAIT_MS = 30_000;

const expected = process.env.EXPECTED_COMMIT ?? "";
const args = process.argv.slice(2);
const local =
  args.length === 2 && args[0] === "--address" && Number(LOCAL.exec(args[1])?.[1]) <= 65535;
if (!COMMIT.test(expected)) {
  console.error("Refused to start: EXPECTED_COMMIT is not 40 characters from 0-9a-f.");
  process.exit(1);
}
if (args.length > 0 && !local) {
  console.error("Refused to start: only --address http://127.0.0.1:<port> is allowed.");
  process.exit(1);
}

const base = local ? args[1] : SITE;
const wait = local ? 0 : WAIT_MS;
let checks = 0;
let failed = 0;

function report(passed, path, check) {
  checks += 1;
  if (!passed) failed += 1;
  console.log(`${passed ? "OK" : "FAILED"} ${base}${path} ${check}`);
}

async function read(path) {
  try {
    const answer = await fetch(base + path, {
      method: "GET",
      redirect: "manual",
      signal: AbortSignal.timeout(LIMIT_MS),
    });
    return { status: answer.status, headers: answer.headers, body: await answer.text() };
  } catch (error) {
    if (error?.name === "TimeoutError") {
      return { failed: `no answer within ${LIMIT_MS / 1000} seconds` };
    }
    const code = /^[A-Z_]+$/.test(error?.cause?.code ?? "") ? ` (${error.cause.code})` : "";
    return { failed: `no answer, the connection failed${code}` };
  }
}

function deployed(answer) {
  if (answer?.status !== 200) return null;
  try {
    const { status, commit } = JSON.parse(answer.body);
    return status === "ok" && (commit === "unknown" || COMMIT.test(commit)) ? commit : null;
  } catch {
    return null;
  }
}

function securityHeaders(path, headers) {
  const lacking = SECURITY_HEADERS.filter((name) => !headers.get(name));
  const named = lacking.length === 0 ? "" : `, missing or empty: ${lacking.join(", ")}`;
  report(lacking.length === 0, path, `the nine security headers${named}`);
}

function earlyFonts(headers, body) {
  const entries = (headers.get("Link") ?? "").match(/<[^>]*>[^<]*/g) ?? [];
  const tags = body.match(/<link\b[^>]*>/gi) ?? [];
  return [
    ...entries
      .filter((entry) => /;\s*as\s*=\s*"?font"?\s*(?:[;,]|$)/i.test(entry.trim()))
      .map((entry) => entry.slice(1, entry.indexOf(">"))),
    ...tags
      .filter((tag) => /\srel=["']?preload["']?[\s/>]/i.test(tag))
      .filter((tag) => /\sas=["']?font["']?[\s/>]/i.test(tag))
      .map((tag) => /\shref=["']([^"']*)["']/i.exec(tag)?.[1] ?? ""),
  ];
}

let answer = null;
let found = null;
for (let attempt = 1; attempt <= TRIES; attempt += 1) {
  answer = await read(VERSION);
  found = deployed(answer);
  const said = found ? `commit ${found}` : `status ${answer.status}, no usable commit`;
  console.log(`Try ${attempt} of ${TRIES}: ${base}${VERSION} gave ${answer.failed ?? said}`);
  if (!found || found === "unknown" || found === expected || attempt === TRIES) break;
  await new Promise((resolve) => setTimeout(resolve, wait));
}
if (!answer.failed) {
  report(found === expected, VERSION, "the commit is the expected one");
  securityHeaders(VERSION, answer.headers);
} else {
  report(false, VERSION, "cannot be reached");
}

for (const { path, gated } of PAGES) {
  const page = await read(path);
  if (page.failed) {
    report(false, path, "cannot be reached");
    continue;
  }
  const gate = /<form\b[^>]*\saction=["']\/api\/site-access["'][^>]*>/i.test(page.body);
  const fonts = earlyFonts(page.headers, page.body);
  const name = (fonts[0] ?? "").split(/[?#]/)[0].split("/").pop();
  const right = name.startsWith("onest-latin.") && name.endsWith(".woff2");
  const other = fonts.length === 1 && !right ? ", for another font" : "";
  report(page.status === 200, path, `status 200, answered ${page.status}`);
  report(gate === gated, path, gated ? "the gate is shown" : "the gate is not shown");
  report(Boolean(page.headers.get("Content-Security-Policy")), path, "the content policy");
  securityHeaders(path, page.headers);
  report(
    fonts.length === 1 && right,
    path,
    `one early request for the font onest-latin, found ${fonts.length}${other}`,
  );
}

console.log(`${checks - failed} of ${checks} checks passed.`);
process.exitCode = failed === 0 ? 0 : 1;
