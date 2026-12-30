import { defineConfig, devices } from "@playwright/test";

const ADDRESS = "https://localhost:4173";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  workers: 2,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  use: { baseURL: ADDRESS, ignoreHTTPSErrors: true, contextOptions: { reducedMotion: "reduce" } },
  webServer: {
    command: "node e2e/serve.mjs",
    url: `${ADDRESS}/legal/terms`,
    ignoreHTTPSErrors: true,
    reuseExistingServer: false,
    gracefulShutdown: { signal: "SIGTERM", timeout: 5_000 },
    timeout: 60_000,
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "webkit", use: { ...devices["Desktop Safari"] } },
    { name: "firefox", use: { ...devices["Desktop Firefox"] } },
    { name: "phone", use: { ...devices["iPhone 13"] } },
  ],
});
