const { chromium } = require("@playwright/test");
const { ACCESS_COOKIE, ACCESS_VALUE, GATE_PATH } = require("./src/lib/gate/access.ts");

const ADDRESS = "https://localhost:4173";

const PAGES = [
  { path: GATE_PATH, accessibility: 1, scriptBytes: 222_000 },
  { path: "/", accessibility: 0.95, scriptBytes: 257_000 },
  { path: "/legal/terms", accessibility: 1, scriptBytes: 214_000 },
];

function atLeast(minScore) {
  return ["error", { minScore, aggregationMethod: "median" }];
}

function atMost(maxNumericValue) {
  return ["error", { maxNumericValue, aggregationMethod: "median" }];
}

function limits({ path, accessibility, scriptBytes }) {
  return {
    matchingUrlPattern: `^${ADDRESS}${path}$`,
    assertions: {
      "categories:performance": atLeast(0.9),
      "categories:accessibility": atLeast(accessibility),
      "categories:best-practices": atLeast(0.96),
      "categories:seo": atLeast(1),
      "largest-contentful-paint": atMost(2500),
      "cumulative-layout-shift": atMost(0.05),
      "total-blocking-time": atMost(200),
      "resource-summary:script:size": atMost(scriptBytes),
    },
  };
}

module.exports = {
  ci: {
    collect: {
      startServerCommand: "node e2e/serve.mjs",
      startServerReadyPattern: "Ready in",
      url: PAGES.map(({ path }) => `${ADDRESS}${path}`),
      numberOfRuns: 3,
      chromePath: chromium.executablePath(),
      settings: {
        preset: "desktop",
        chromeFlags: "--headless=new --no-sandbox --ignore-certificate-errors",
        extraHeaders: { Cookie: `${ACCESS_COOKIE}=${ACCESS_VALUE}` },
        skipAudits: [
          "csp-xss",
          "has-hsts",
          "origin-isolation",
          "clickjacking-mitigation",
          "trusted-types-xss",
        ],
      },
    },
    assert: { assertMatrix: PAGES.map(limits) },
    upload: { target: "filesystem", outputDir: "lighthouse-reports" },
  },
};
