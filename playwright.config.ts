import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  use: {
    baseURL: "http://localhost:3100",
    // Set PW_CHROMIUM_PATH when the browser is not the one Playwright downloaded itself.
    launchOptions: process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {},
  },
  webServer: {
    command: "pnpm exec next dev -p 3100",
    url: "http://localhost:3100/login",
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: {
      NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:9", // unreachable on purpose: signed-out paths only
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "e2e-placeholder",
      PAPR_WEBHOOK_SECRET: "e2e-webhook-secret-not-real",
      CRON_SECRET: "e2e-cron-secret-not-real",
    },
  },
});
