// @vitest-environment node
import { renderToBuffer } from "@react-pdf/renderer";
import { describe, expect, it } from "vitest";
import { buildSnapshot, formatChange, formatNumber, type ReportSnapshot } from "./report";
import { ReportDocument } from "./report-pdf";

async function pdfText(snapshot: ReportSnapshot, draft: boolean): Promise<string> {
  const buf = await renderToBuffer(<ReportDocument snapshot={snapshot} draft={draft} />);
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buf), useSystemFonts: true }).promise;
  let out = "";
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    out += (await page.getTextContent()).items.map((it) => ("str" in it ? it.str : "")).join(" ") + "\n";
  }
  return out;
}
const squash = (s: string) => s.replace(/\s+/g, "");

const snapshot = buildSnapshot({
  clientName: "Demo Bakery Co", month: "2027-02", notes: "Strong month for organic traffic.", nextPlan: "Launch a reel series and refresh landing pages.",
  services: [{ id: "s1", name: "SEO + AEO + GEO" }, { id: "s2", name: "Social media marketing" }],
  sources: ["search_console"],
  tasks: [
    { title: "Blog articles", service_id: "s1", status: "done", target: 4, delivered: 4, unit: "article" },
    { title: "On-page optimisation", service_id: "s1", status: "doing", target: 10, delivered: 3, unit: "page" },
    { title: "Reels", service_id: "s2", status: "done", target: 4, delivered: 2, unit: "reel" },
  ],
  metrics: [
    { source: "search_console", key: "clicks", month: "2027-01-01", value: 1200 },
    { source: "search_console", key: "clicks", month: "2027-02-01", value: 1500 },
    { source: "search_console", key: "average_position", month: "2027-01-01", value: 12.4 },
    { source: "search_console", key: "average_position", month: "2027-02-01", value: 9.8 },
  ],
});

describe("report PDF matches the snapshot", () => {
  it("contains every value of the approved snapshot and no DRAFT mark", async () => {
    const text = squash(await pdfText(snapshot, false));
    expect(text).toContain(squash("CYZOR by Sarvopaya"));
    expect(text).not.toContain("DRAFT");
    const expected: string[] = [
      snapshot.client, snapshot.monthLabel, snapshot.summary.notes, snapshot.nextPlan,
      `${snapshot.summary.delivery}%`, `${snapshot.summary.approvedTasks} of ${snapshot.summary.totalTasks}`,
    ];
    for (const svc of snapshot.services) {
      expected.push(svc.name);
      for (const t of svc.tasks) expected.push(t.title, String(t.planned), String(t.delivered));
    }
    for (const src of snapshot.results) {
      expected.push(src.label, src.lastMonthLabel);
      for (const m of src.metrics) expected.push(m.label, formatNumber(m.last), formatNumber(m.current), formatChange(m));
    }
    for (const w of snapshot.openWork) expected.push(w.title, `${w.delivered} of ${w.planned} ${w.unit}`);
    for (const e of expected) expect(text, `missing: ${e}`).toContain(squash(e));
  });

  it("marks lower-is-better metrics and shows position as improved when it drops", async () => {
    const text = squash(await pdfText(snapshot, false));
    expect(text).toContain(squash("Average position (lower is better)"));
    expect(text).toContain(squash("-2.6 (Improved)"));
  });

  it("says DRAFT on every page when not approved", async () => {
    const text = await pdfText(snapshot, true);
    expect(text.match(/DRAFT/g)!.length).toBeGreaterThanOrEqual(2);
  });

  it("leaves out internal data", async () => {
    const text = (await pdfText(snapshot, false)).toLowerCase();
    for (const banned of ["overdue", "time logged", "assignee", "review note", "sent back"]) expect(text).not.toContain(banned);
  });

  it("is built from the snapshot only: changing live data cannot change it", async () => {
    const frozen = JSON.parse(JSON.stringify(snapshot)) as ReportSnapshot;
    const before = squash(await pdfText(frozen, false));
    const liveChanged = buildSnapshot({ clientName: "Demo Bakery Co", month: "2027-02", notes: "Edited later", nextPlan: "x", services: [], sources: [], tasks: [], metrics: [] });
    expect(liveChanged.summary.notes).toBe("Edited later");
    expect(squash(await pdfText(frozen, false))).toBe(before);
  });
});
