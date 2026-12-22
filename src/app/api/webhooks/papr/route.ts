import { NextResponse, type NextRequest } from "next/server";
import { handlePaprWebhook } from "@/lib/papr";
import { createAdminClient } from "@/lib/supabase/admin";

export async function POST(request: NextRequest) {
  const rawBody = await request.text(); // raw bytes: the signature covers exactly these
  const result = await handlePaprWebhook({
    secret: process.env.PAPR_WEBHOOK_SECRET,
    rawBody,
    timestamp: request.headers.get("x-papr-timestamp"),
    signature: request.headers.get("x-papr-signature"),
    nowSeconds: Math.floor(Date.now() / 1000),
    process: async (proposalId, payload) => {
      const { data, error } = await createAdminClient().rpc("process_papr_event", { p_external_id: proposalId, p_payload: payload });
      return { data, error };
    },
  });
  return NextResponse.json(result.body, { status: result.status });
}
