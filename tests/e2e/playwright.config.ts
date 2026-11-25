import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests",
  outputDir: "/tmp/pw-output",
  workers: 1,
  fullyParallel: false,
  timeout: 120_000,
  expect: { timeout: 10_000 },
  reporter: [["list"], ["html", { outputFolder: "/tmp/pw-report", open: "never" }]],
  use: {
    baseURL: "https://redmarket.test:8444",
    trace: "off",
    launchOptions: { chromiumSandbox: false },
  },
  projects: [{ name: "chromium", use: { browserName: "chromium" } }],
});
