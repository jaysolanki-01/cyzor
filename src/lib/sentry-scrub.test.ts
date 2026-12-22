import { describe, expect, it } from "vitest";
import { scrubEvent, scrubText } from "./sentry-scrub";

describe("scrubText", () => {
  it("redacts query secrets, bearer tokens, JWTs and Google refresh tokens", () => {
    expect(scrubText("GET /auth/callback?code=abc123&state=xyz&next=/dashboard")).toBe("GET /auth/callback?code=[redacted]&state=[redacted]&next=/dashboard");
    expect(scrubText("Authorization: Bearer abcdefghijklmnop")).toContain("Bearer [redacted]");
    expect(scrubText("jwt eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTYifQ.sig_part")).not.toContain("eyJ");
    expect(scrubText("failed with 1//0gABCDEFGHIJKLMNOPQRSTUVWXYZ")).not.toContain("1//0g");
  });
  it("leaves ordinary text alone", () => {
    expect(scrubText("Task not found for client")).toBe("Task not found for client");
  });
});

describe("scrubEvent", () => {
  it("drops cookies, bodies, sensitive headers and user data", () => {
    const e = scrubEvent({
      request: { url: "https://x.test/cb?code=secret1", cookies: { a: "b" }, data: { proposal: "p" }, query_string: "code=1", headers: { Cookie: "c", "X-Papr-Signature": "s", Accept: "json" } },
      user: { email: "a@b.test", ip_address: "1.2.3.4" },
    });
    expect(e.request).toEqual({ url: "https://x.test/cb?code=[redacted]", headers: { Accept: "json" } });
    expect(e.user).toBeUndefined();
  });
  it("redacts sensitive keys deeply in extra and contexts", () => {
    const e = scrubEvent({
      extra: { refresh_token: "r", nested: { SUPABASE_SERVICE_ROLE_KEY: "k", ok: 1, list: [{ password: "p", n: 2 }] } },
      contexts: { app: { authorization: "a", name: "cyzor" } },
    });
    expect(e.extra).toEqual({ refresh_token: "[redacted]", nested: { SUPABASE_SERVICE_ROLE_KEY: "[redacted]", ok: 1, list: [{ password: "[redacted]", n: 2 }] } });
    expect(e.contexts).toEqual({ app: { authorization: "[redacted]", name: "cyzor" } });
  });
  it("scrubs exception messages and breadcrumbs", () => {
    const e = scrubEvent({ message: "x?token=abc", exception: { values: [{ value: "Bearer abcdefghijkl failed" }] }, breadcrumbs: [{ message: "fetch ?code=zzz", data: { access_token: "t" } }] });
    expect(e.message).toBe("x?token=[redacted]");
    expect(e.exception!.values![0].value).toContain("[redacted]");
    expect(e.breadcrumbs![0]).toEqual({ message: "fetch ?code=[redacted]", data: { access_token: "[redacted]" } });
  });
});
