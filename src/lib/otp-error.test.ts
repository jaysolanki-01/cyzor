import { describe, expect, it } from "vitest";
import { classifyOtpError } from "./otp-error";

describe("classifyOtpError", () => {
  it("treats success and uninvited-email rejections the same", () => {
    expect(classifyOtpError(null)).toBe("sent");
    expect(classifyOtpError({ status: 422 })).toBe("sent");
    expect(classifyOtpError({ status: 400 })).toBe("sent");
  });
  it("reports rate limits", () => expect(classifyOtpError({ status: 429 })).toBe("rate_limited"));
  it("reports provider, SMTP and network failures", () => {
    expect(classifyOtpError({ status: 500 })).toBe("unavailable");
    expect(classifyOtpError({ status: 503 })).toBe("unavailable");
    expect(classifyOtpError({})).toBe("unavailable");
    expect(classifyOtpError({ status: 0 })).toBe("unavailable");
  });
});
