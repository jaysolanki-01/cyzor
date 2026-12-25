import { describe, expect, it } from "vitest";
import { shouldLeaveLogin } from "./login-redirect";

const q = (s = "") => new URLSearchParams(s);
describe("shouldLeaveLogin", () => {
  it("sends a signed-in user from /login to the app", () => expect(shouldLeaveLogin(true, "/login", q())).toBe(true));
  it("keeps a deactivated user on /login so the notice shows (no redirect loop)", () => {
    expect(shouldLeaveLogin(true, "/login", q("error=inactive"))).toBe(false);
    expect(shouldLeaveLogin(true, "/login", q("error=callback"))).toBe(false);
  });
  it("ignores other paths and signed-out visitors", () => {
    expect(shouldLeaveLogin(true, "/dashboard", q())).toBe(false);
    expect(shouldLeaveLogin(false, "/login", q())).toBe(false);
  });
});
