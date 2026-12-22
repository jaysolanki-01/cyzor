import { renderToBuffer } from "@react-pdf/renderer";
import { createElement } from "react";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { ReportDocument } from "@/lib/report-pdf";
import { loadReport } from "@/lib/report-data";

const query = z.object({
  client: z.uuid(),
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
  mode: z.enum(["approved", "draft"]),
});

/**
 * approved: the frozen snapshot, no DRAFT mark (only when the report is approved).
 * draft: built from live data with a DRAFT mark on every page.
 */
export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  if (user.role !== "admin") return NextResponse.json({ error: "Admins only" }, { status: 403 });

  const q = query.safeParse(Object.fromEntries(request.nextUrl.searchParams));
  if (!q.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });

  const { report, snapshot, client } = await loadReport(q.data.client, q.data.month);
  let doc;
  if (q.data.mode === "approved") {
    if (report?.status !== "approved" || !report.snapshot) return NextResponse.json({ error: "Report is not approved" }, { status: 409 });
    doc = createElement(ReportDocument, { snapshot: report.snapshot, draft: false });
  } else {
    doc = createElement(ReportDocument, { snapshot, draft: true });
  }
  // react-pdf's renderToBuffer is typed for its own Document element.
  const buffer = await renderToBuffer(doc as Parameters<typeof renderToBuffer>[0]);
  const slug = client.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "client";
  const name = `cyzor-${slug}-${q.data.month}${q.data.mode === "draft" ? "-draft" : ""}.pdf`;
  return new NextResponse(new Uint8Array(buffer), {
    headers: { "content-type": "application/pdf", "content-disposition": `attachment; filename="${name}"`, "cache-control": "private, no-store" },
  });
}
