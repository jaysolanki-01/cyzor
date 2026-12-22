import { describe, expect, it } from "vitest";
import { addMonths, currentMonthIST, monthEnd, monthLabel, monthStart, parseMonth, todayIST } from "./dates";

describe("dates (Asia/Kolkata)", () => {
  it("uses IST for today: 20:00 UTC on 31 Jan is already 1 Feb in India", () => {
    const t = new Date("2027-01-31T20:00:00Z");
    expect(todayIST(t)).toBe("2027-02-01");
    expect(currentMonthIST(t)).toBe("2027-02");
  });
  it("keeps the month when IST and UTC agree", () => {
    expect(currentMonthIST(new Date("2027-01-15T05:00:00Z"))).toBe("2027-01");
  });
  it("adds months across year boundaries", () => {
    expect(addMonths("2026-12", 1)).toBe("2027-01");
    expect(addMonths("2027-01", -1)).toBe("2026-12");
    expect(addMonths("2027-01", 14)).toBe("2028-03");
  });
  it("computes month bounds", () => {
    expect(monthStart("2027-02")).toBe("2027-02-01");
    expect(monthEnd("2027-02")).toBe("2027-02-28");
    expect(monthEnd("2028-02")).toBe("2028-02-29");
    expect(monthEnd("2027-12")).toBe("2027-12-31");
  });
  it("rejects bad months and falls back", () => {
    expect(parseMonth("2027-13", new Date("2027-03-10T00:00:00Z"))).toBe("2027-03");
    expect(parseMonth(undefined, new Date("2027-03-10T00:00:00Z"))).toBe("2027-03");
    expect(() => monthStart("nope")).toThrow();
  });
  it("labels months", () => {
    expect(monthLabel("2027-01")).toBe("January 2027");
  });
});
