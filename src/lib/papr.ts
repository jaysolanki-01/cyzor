import { z } from "zod";
import { verify } from "@/lib/hmac";

export const MAX_BODY_BYTES = 256 * 1024;

const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "start_month must be YYYY-MM");
export const proposalAccepted = z.object({
  event: z.literal("proposal.accepted"),
  proposal_id: z.string().trim().min(1).max(200),
  accepted_at: z.iso.datetime({ offset: true }),
  client: z.object({ external_ref: z.string().trim().min(1).max(200), name: z.string().trim().min(1).max(200) }),
  services: z.array(z.object({
    key: z.string().trim().min(1).max(100),
    start_month: month,
    targets: z.record(z.string(), z.unknown()).optional(),
  })).max(50),
});
export type ProposalAccepted = z.infer<typeof proposalAccepted>;

export type PaprResult = { status: number; body: Record<string, unknown> };

/**
 * Pure request handling, so it can be tested without HTTP or a database.
 * `process` stores and applies the event atomically (the process_papr_event SQL function).
 */
export async function handlePaprWebhook(input: {
  secret: string | undefined;
  rawBody: string;
  timestamp: string | null;
  signature: string | null;
  nowSeconds: number;
  process: (proposalId: string, payload: ProposalAccepted) => Promise<{ data: unknown; error: { message: string } | null }>;
}): Promise<PaprResult> {
  if (!input.secret) return { status: 500, body: { error: "Webhook is not configured" } };
  if (Buffer.byteLength(input.rawBody) > MAX_BODY_BYTES) return { status: 413, body: { error: "Payload too large" } };

  // Signature first, on the raw bytes, before anything is parsed.
  const v = verify({ secret: input.secret, timestamp: input.timestamp, signature: input.signature, rawBody: input.rawBody, nowSeconds: input.nowSeconds });
  if (!v.ok) return { status: 401, body: { error: v.reason === "stale" ? "Timestamp outside the allowed window" : "Invalid signature" } };

  let json: unknown;
  try { json = JSON.parse(input.rawBody); } catch { return { status: 400, body: { error: "Body is not valid JSON" } }; }

  const eventName = (json as { event?: unknown } | null)?.event;
  if (eventName !== "proposal.accepted") {
    return { status: 200, body: { status: "ignored", event: typeof eventName === "string" ? eventName : null } };
  }
  const parsed = proposalAccepted.safeParse(json);
  if (!parsed.success) {
    const i = parsed.error.issues[0];
    return { status: 400, body: { error: `Invalid payload: ${i.path.join(".") || "body"}: ${i.message}` } };
  }

  const { data, error } = await input.process(parsed.data.proposal_id, parsed.data);
  if (error) {
    console.error("PAPR event failed", parsed.data.proposal_id, error.message);
    return { status: 500, body: { error: "Processing failed, safe to retry" } };
  }
  const r = data as { status?: string; client_id?: string; unknown_services?: string[] } | null;
  return { status: 200, body: { status: r?.status ?? "processed", client_id: r?.client_id, unknown_services: r?.unknown_services ?? [] } };
}
