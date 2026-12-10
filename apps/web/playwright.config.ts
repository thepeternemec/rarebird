import { defineConfig } from "@playwright/test";
import { tmpdir } from "node:os";
import { join } from "node:path";
import deploymentMode from "../../deployment-mode.json";

// Deliberately no webServer: use an already-running, explicitly selected app.
const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? process.env.E2E_BASE_URL ?? "http://127.0.0.1:3012";
const target = new URL(baseURL);
if (!["localhost", "127.0.0.1", "[::1]"].includes(target.hostname)) {
  throw new Error("UI regression tests require a local PLAYWRIGHT_BASE_URL; they must not target production.");
}

export default defineConfig({
  testDir: "./e2e",
  testMatch: deploymentMode.landingOnly ? "maintenance.spec.ts" : /^(?!.*maintenance\.spec\.ts).*\.spec\.ts$/,
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  // Predictable resource use on developer machines and small CI runners.
  workers: 1,
  timeout: 30_000,
  expect: { timeout: 8_000 },
  reporter: [["list"]],
  outputDir: process.env.PLAYWRIGHT_OUTPUT_DIR ?? join(tmpdir(), "rarebird-playwright-results"),
  use: {
    baseURL,
    browserName: "chromium",
    channel: "chromium",
    launchOptions: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
      ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH }
      : undefined,
    locale: "en-US",
    timezoneId: "UTC",
    deviceScaleFactor: 1,
    reducedMotion: "reduce",
    serviceWorkers: "block",
    actionTimeout: 8_000,
    navigationTimeout: 30_000,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "desktop-dark", use: { viewport: { width: 1440, height: 1000 }, colorScheme: "dark" } },
    { name: "desktop-light", use: { viewport: { width: 1440, height: 1000 }, colorScheme: "light" } },
    { name: "mobile-dark", use: { viewport: { width: 390, height: 844 }, colorScheme: "dark", hasTouch: true } },
    { name: "mobile-light", use: { viewport: { width: 390, height: 844 }, colorScheme: "light", hasTouch: true } },
    { name: "narrow-dark", use: { viewport: { width: 320, height: 800 }, colorScheme: "dark", hasTouch: true } },
    { name: "narrow-light", use: { viewport: { width: 320, height: 800 }, colorScheme: "light", hasTouch: true } },
  ],
});
