import { describe, expect, it } from "vitest";
import { dashboardStats } from "./dashboard";

const t = (o: Partial<Parameters<typeof dashboardStats>[0][number]>) =>
  ({ service_id: "s1", status: "todo", target: 4, delivered: 0, due_date: null, ...o }) as Parameters<typeof dashboardStats>[0][number];

describe("dashboardStats", () => {
  const names = new Map([["s1", "SEO"], ["s2", "Social"]]);
  it("counts open, overdue and awaiting", () => {
    const s = dashboardStats(
      [t({ status: "done", delivered: 4, due_date: "2027-01-01" }), t({ status: "review", due_date: "2027-01-05" }), t({ due_date: "2027-01-20" }), t({ due_date: "2027-01-10" })],
      names, "2027-01-10",
    );
    expect(s).toMatchObject({ total: 4, open: 3, overdue: 1, awaiting: 1, delivery: 25 });
  });
  it("does not call an approved task overdue", () => {
    expect(dashboardStats([t({ status: "done", delivered: 4, due_date: "2020-01-01" })], names, "2027-01-10").overdue).toBe(0);
  });
  it("groups by service with a fallback for manual work", () => {
    const s = dashboardStats([t({ status: "done", delivered: 4 }), t({ service_id: null }), t({ service_id: "s2" })], names, "2027-01-10");
    expect(s.services.map((x) => [x.name, x.percent, x.approved, x.total])).toEqual([
      ["Other work", 0, 0, 1], ["SEO", 100, 1, 1], ["Social", 0, 0, 1],
    ]);
  });
  it("handles no tasks", () => {
    expect(dashboardStats([], names, "2027-01-10")).toMatchObject({ delivery: null, open: 0, services: [] });
  });
});
