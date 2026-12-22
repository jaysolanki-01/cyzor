import { describe, expect, it } from "vitest";
import { deliveryPercent } from "./delivery";

describe("deliveryPercent", () => {
  it("returns null with no measurable tasks", () => {
    expect(deliveryPercent([])).toBeNull();
    expect(deliveryPercent([{ target: 0, delivered: 0, status: "done" }])).toBeNull();
  });
  it("counts unapproved tasks as zero", () => {
    expect(deliveryPercent([
      { target: 10, delivered: 10, status: "review" },
      { target: 10, delivered: 10, status: "done" },
    ])).toBe(50);
  });
  it("caps over-delivery at 100% per task", () => {
    expect(deliveryPercent([{ target: 4, delivered: 9, status: "done" }])).toBe(100);
  });
  it("averages partial delivery", () => {
    expect(deliveryPercent([
      { target: 12, delivered: 6, status: "done" },
      { target: 4, delivered: 4, status: "done" },
    ])).toBe(75);
  });
});
