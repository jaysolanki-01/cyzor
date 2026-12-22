import { expect, test } from "@playwright/test";

test("signed-out visitors are sent to the login page from every app route", async ({ page }) => {
  for (const path of ["/dashboard", "/tasks", "/time", "/approvals", "/results", "/report", "/admin"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/login$/);
  }
});

test("login page shows invite-only form and works on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 700 });
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await expect(page.getByText("Access is by invitation")).toBeVisible();
  await expect(page.getByRole("button", { name: "Send sign-in link" })).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(overflow).toBe(false);
});

test("rejects an invalid email", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Work email").fill("not-an-email");
  await page.getByRole("button", { name: "Send sign-in link" }).click();
  await expect(page.getByText("Error: Enter a valid email address.")).toBeVisible();
});

test("webhook and cron paths are not behind the login redirect", async ({ request }) => {
  const res = await request.get("/api/cron/none", { maxRedirects: 0 });
  expect(res.status()).toBe(404);
});

test("cron endpoint rejects calls without the secret", async ({ request }) => {
  const res = await request.get("/api/cron/generate-tasks", { maxRedirects: 0 });
  expect(res.status()).toBe(401);
  const bad = await request.get("/api/cron/generate-tasks", { headers: { authorization: "Bearer wrong" }, maxRedirects: 0 });
  expect(bad.status()).toBe(401);
});

test("report PDF endpoint is not reachable signed out", async ({ request }) => {
  const res = await request.get("/api/reports/pdf?mode=draft", { maxRedirects: 0 });
  expect([302, 307, 401]).toContain(res.status());
});

test("Google connect endpoints require sign-in", async ({ request }) => {
  for (const path of ["/api/integrations/google/start?client=x", "/api/integrations/google/callback?code=x"]) {
    const res = await request.get(path, { maxRedirects: 0 });
    expect([302, 307, 401, 403]).toContain(res.status());
  }
});

test("health endpoint is public and reports an unreachable database as 503 without details", async ({ request }) => {
  const res = await request.get("/api/health", { maxRedirects: 0 });
  expect(res.status()).toBe(503);
  expect(await res.json()).toEqual({ ok: false, db: false });
});

test("pages send security headers", async ({ request }) => {
  const res = await request.get("/login");
  const h = res.headers();
  expect(h["x-content-type-options"]).toBe("nosniff");
  expect(h["x-frame-options"]).toBe("DENY");
  expect(h["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  expect(h["strict-transport-security"]).toContain("max-age");
});
