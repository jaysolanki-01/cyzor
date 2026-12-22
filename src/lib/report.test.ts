import { describe, expect, it } from "vitest";
import { buildSnapshot, changeOf, reportState, snapshotHash, unapprovedCounted, type ReportTask } from "./report";

const services = [{ id: "s1", name: "SEO + AEO + GEO" }, { id: "s2", name: "Social media marketing" }];
const task = (o: Partial<ReportTask>): ReportTask => ({ title: "Blog articles", service_id: "s1", status: "done", target: 4, delivered: 4, unit: "article", ...o });
const base = {
  clientName: "Demo Bakery Co", month: "2027-02", notes: " Good month. ", nextPlan: "More reels.",
  services, sources: ["search_console" as const],
  metrics: [
    { source: "search_console" as const, key: "clicks", month: "2027-01-01", value: 100 },
    { source: "search_console" as const, key: "clicks", month: "2027-02-01", value: 150 },
    { source: "search_console" as const, key: "average_position", month: "2027-01-01", value: 12 },
    { source: "search_console" as const, key: "average_position", month: "2027-02-01", value: 9 },
  ],
};

describe("changeOf", () => {
  it("treats a lower number as better for lowerIsBetter metrics", () => {
    expect(changeOf(12, 9, true)).toEqual({ delta: -3, change: "Improved" });
    expect(changeOf(9, 12, true)).toEqual({ delta: 3, change: "Worse" });
    expect(changeOf(100, 150, false)).toEqual({ delta: 50, change: "Improved" });
  });
  it("handles equal and missing values", () => {
    expect(changeOf(5, 5, false).change).toBe("No change");
    expect(changeOf(null, 5, false)).toEqual({ delta: null, change: "No data" });
  });
});

describe("buildSnapshot", () => {
  it("counts only approved work as delivered and groups by service", () => {
    const s = buildSnapshot({ ...base, tasks: [task({}), task({ title: "Reels", service_id: "s2", status: "review", target: 4, delivered: 4 }), task({ title: "Extra", service_id: null, status: "done", target: 1, delivered: 1 })] });
    expect(s.services.map((x) => [x.name, x.percent])).toEqual([["Other work", 100], ["SEO + AEO + GEO", 100], ["Social media marketing", 0]]);
    expect(s.services[2].tasks[0]).toMatchObject({ planned: 4, delivered: 0 });
    expect(s.summary).toMatchObject({ approvedTasks: 2, totalTasks: 3, notes: "Good month." });
  });
  it("lists open work and leaves out internal data", () => {
    const s = buildSnapshot({ ...base, tasks: [task({}), task({ title: "Reels", status: "doing", delivered: 2 })] });
    expect(s.openWork).toEqual([{ title: "Reels", service: "SEO + AEO + GEO", planned: 4, delivered: 2, unit: "article" }]);
    const json = JSON.stringify(s).toLowerCase();
    for (const banned of ["overdue", "assignee", "minutes", "review_note", "time"]) expect(json).not.toContain(banned);
  });
  it("computes results with last month, this month and change", () => {
    const s = buildSnapshot({ ...base, tasks: [task({})] });
    const m = Object.fromEntries(s.results[0].metrics.map((x) => [x.key, x]));
    expect(m.clicks).toMatchObject({ last: 100, current: 150, delta: 50, change: "Improved" });
    expect(m.average_position).toMatchObject({ last: 12, current: 9, delta: -3, change: "Improved" });
    expect(m.impressions).toMatchObject({ last: null, current: null, change: "No data" });
    expect(s.results[0].lastMonthLabel).toBe("January 2027");
  });
  it("omits results for sources the client does not use", () => {
    expect(buildSnapshot({ ...base, sources: [], tasks: [task({})] }).results).toEqual([]);
  });
});

describe("snapshotHash and reportState", () => {
  const snap = () => buildSnapshot({ ...base, tasks: [task({})] });
  it("is stable and ignores key order", () => {
    const a = snap(); const b = JSON.parse(JSON.stringify(a));
    const reordered = Object.fromEntries(Object.entries(b).reverse()) as typeof a;
    expect(snapshotHash(a)).toBe(snapshotHash(reordered));
  });
  it("changes when data changes", () => {
    const h = snapshotHash(snap());
    expect(snapshotHash(buildSnapshot({ ...base, tasks: [task({ delivered: 3 })] }))).not.toBe(h);
    expect(snapshotHash(buildSnapshot({ ...base, notes: "other", tasks: [task({})] }))).not.toBe(h);
  });
  it("reports draft, approved and changed", () => {
    const h = snapshotHash(snap());
    expect(reportState(null, h)).toBe("draft");
    expect(reportState({ status: "draft", snapshot_hash: null }, h)).toBe("draft");
    expect(reportState({ status: "approved", snapshot_hash: h }, h)).toBe("approved");
    expect(reportState({ status: "approved", snapshot_hash: h }, "x")).toBe("changed");
  });
});

describe("unapprovedCounted", () => {
  it("returns tasks with delivered work that are not approved", () => {
    const list = unapprovedCounted([task({}), task({ status: "review" }), task({ status: "doing", delivered: 0 })]);
    expect(list).toHaveLength(1);
  });
});
