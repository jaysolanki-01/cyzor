import { Document, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import { formatChange, formatNumber, type ReportSnapshot } from "@/lib/report";

// Brand light-mode colours (docs/SPEC.md section 13). Fonts are the built-in Helvetica:
// Sora and Lexend Deca are not embedded yet.
const C = { primary: "#06705C", ink: "#0B1424", muted: "#4A5568", line: "#DCE5E2", danger: "#B42323" };
const s = StyleSheet.create({
  page: { padding: 40, fontSize: 10, color: C.ink, fontFamily: "Helvetica" },
  cover: { padding: 40, justifyContent: "center", fontFamily: "Helvetica", color: C.ink },
  brand: { fontSize: 12, color: C.primary, marginBottom: 40, fontFamily: "Helvetica-Bold" },
  title: { fontSize: 30, fontFamily: "Helvetica-Bold", marginBottom: 8 },
  sub: { fontSize: 16, color: C.muted },
  h1: { fontSize: 16, fontFamily: "Helvetica-Bold", color: C.primary, marginBottom: 10 },
  h2: { fontSize: 11, fontFamily: "Helvetica-Bold", marginTop: 14, marginBottom: 4 },
  p: { marginBottom: 6, lineHeight: 1.4 },
  muted: { color: C.muted },
  row: { flexDirection: "row", borderBottomWidth: 0.5, borderBottomColor: C.line, paddingVertical: 4 },
  head: { fontFamily: "Helvetica-Bold", color: C.muted },
  watermark: { position: "absolute", top: 20, right: 40, fontSize: 14, color: C.danger, fontFamily: "Helvetica-Bold" },
  footer: { position: "absolute", bottom: 20, left: 40, right: 40, fontSize: 8, color: C.muted, flexDirection: "row", justifyContent: "space-between" },
});

const Row = ({ cells, widths, head }: { cells: string[]; widths: number[]; head?: boolean }) => (
  <View style={s.row} wrap={false}>
    {cells.map((c, i) => <Text key={i} style={[{ width: `${widths[i]}%` }, head ? s.head : {}]}>{c}</Text>)}
  </View>
);

/** Renders the report from a snapshot only. `draft` adds the DRAFT mark on every page. */
export function ReportDocument({ snapshot: r, draft }: { snapshot: ReportSnapshot; draft: boolean }) {
  const mark = draft ? <Text style={s.watermark} fixed>DRAFT</Text> : null;
  const footer = (
    <View style={s.footer} fixed>
      <Text>{r.client} · {r.monthLabel}</Text>
      <Text render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
    </View>
  );
  return (
    <Document title={`${r.client} report, ${r.monthLabel}`} author="CYZOR by Sarvopaya">
      <Page size="A4" style={s.cover}>
        {mark}
        <Text style={s.brand}>CYZOR by Sarvopaya</Text>
        <Text style={s.title}>{r.client}</Text>
        <Text style={s.sub}>Monthly report: {r.monthLabel}</Text>
        {draft && <Text style={[s.sub, { color: C.danger, marginTop: 16 }]}>DRAFT: not yet approved</Text>}
      </Page>

      <Page size="A4" style={s.page}>
        {mark}
        <Text style={s.h1}>Summary</Text>
        <Text style={s.p}>Delivery: {r.summary.delivery === null ? "No targets set" : `${r.summary.delivery}%`}</Text>
        <Text style={s.p}>Tasks completed: {r.summary.approvedTasks} of {r.summary.totalTasks}</Text>
        {r.summary.notes ? <Text style={s.p}>{r.summary.notes}</Text> : null}

        <Text style={[s.h1, { marginTop: 20 }]}>Planned against delivered</Text>
        {r.services.length === 0 ? <Text style={s.muted}>No work planned this month.</Text> : r.services.map((svc) => (
          <View key={svc.name} wrap={false}>
            <Text style={s.h2}>{svc.name}: {svc.percent === null ? "No targets" : `${svc.percent}% delivered`}</Text>
            <Row head widths={[55, 15, 15, 15]} cells={["Task", "Unit", "Planned", "Delivered"]} />
            {svc.tasks.map((t) => <Row key={t.title} widths={[55, 15, 15, 15]} cells={[t.title, t.unit, String(t.planned), String(t.delivered)]} />)}
          </View>
        ))}

        {r.results.length > 0 && <Text style={[s.h1, { marginTop: 20 }]}>Results</Text>}
        {r.results.map((src) => (
          <View key={src.source} wrap={false}>
            <Text style={s.h2}>{src.label}</Text>
            <Row head widths={[34, 20, 20, 26]} cells={["Metric", src.lastMonthLabel, r.monthLabel, "Change"]} />
            {src.metrics.map((m) => (
              <Row key={m.key} widths={[34, 20, 20, 26]} cells={[m.label + (m.lowerIsBetter ? " (lower is better)" : ""), formatNumber(m.last), formatNumber(m.current), formatChange(m)]} />
            ))}
          </View>
        ))}

        <Text style={[s.h1, { marginTop: 20 }]}>Work still open</Text>
        {r.openWork.length === 0 ? <Text style={s.muted}>All planned work is complete.</Text> : (
          <View>
            <Row head widths={[45, 30, 25]} cells={["Task", "Service", "Progress"]} />
            {r.openWork.map((t, i) => <Row key={i} widths={[45, 30, 25]} cells={[t.title, t.service, `${t.delivered} of ${t.planned} ${t.unit}`]} />)}
          </View>
        )}

        <Text style={[s.h1, { marginTop: 20 }]}>Next month&apos;s plan</Text>
        <Text style={s.p}>{r.nextPlan || "To be agreed."}</Text>
        {footer}
      </Page>
    </Document>
  );
}
