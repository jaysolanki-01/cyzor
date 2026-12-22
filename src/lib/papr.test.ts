import { describe, expect, it, vi } from "vitest";
import { sign } from "./hmac";
import { handlePaprWebhook } from "./papr";

const secret = "s3cret";
const now = 1_800_000_000;
const payload = {
  event: "proposal.accepted", proposal_id: "prop-1", accepted_at: "2027-01-05T10:00:00Z",
  client: { external_ref: "ext-1", name: "Fictional Cafe" },
  services: [{ key: "seo", start_month: "2027-01", targets: {} }],
};
const send = async (over: Partial<Parameters<typeof handlePaprWebhook>[0]> & { body?: unknown } = {}) => {
  const rawBody = typeof over.body === "string" ? over.body : JSON.stringify(over.body ?? payload);
  const ts = over.timestamp ?? String(now);
  const proc = vi.fn(async () => ({ data: { status: "processed", client_id: "c1", unknown_services: [] }, error: null }));
  const res = await handlePaprWebhook({
    secret, rawBody, timestamp: ts, signature: `sha256=${sign(secret, ts, rawBody)}`, nowSeconds: now, process: proc, ...over,
  });
  return { res, proc };
};

describe("handlePaprWebhook", () => {
  it("processes a valid signed event", async () => {
    const { res, proc } = await send();
    expect(res).toEqual({ status: 200, body: { status: "processed", client_id: "c1", unknown_services: [] } });
    expect(proc).toHaveBeenCalledWith("prop-1", expect.objectContaining({ proposal_id: "prop-1" }));
  });
  it("rejects a bad signature without touching the database", async () => {
    const { res, proc } = await send({ signature: "sha256=" + "0".repeat(64) });
    expect(res.status).toBe(401);
    expect(proc).not.toHaveBeenCalled();
  });
  it("rejects a tampered body", async () => {
    const rawBody = JSON.stringify(payload);
    const proc = vi.fn();
    const res = await handlePaprWebhook({ secret, rawBody: rawBody.replace("Cafe", "Cafx"), timestamp: String(now), signature: `sha256=${sign(secret, String(now), rawBody)}`, nowSeconds: now, process: proc });
    expect(res.status).toBe(401);
    expect(proc).not.toHaveBeenCalled();
  });
  it("rejects old timestamps even when correctly signed", async () => {
    const { res, proc } = await send({ timestamp: String(now - 600) });
    expect(res.status).toBe(401);
    expect(String(res.body.error)).toContain("Timestamp");
    expect(proc).not.toHaveBeenCalled();
  });
  it("fails closed when no secret is configured", async () => {
    const { res, proc } = await send({ secret: undefined });
    expect(res.status).toBe(500);
    expect(proc).not.toHaveBeenCalled();
  });
  it("ignores other event types after verifying the signature", async () => {
    const { res, proc } = await send({ body: { event: "proposal.sent" } });
    expect(res).toEqual({ status: 200, body: { status: "ignored", event: "proposal.sent" } });
    expect(proc).not.toHaveBeenCalled();
  });
  it("returns 400 with a reason for an invalid payload", async () => {
    const { res } = await send({ body: { ...payload, services: [{ key: "seo", start_month: "January" }] } });
    expect(res.status).toBe(400);
    expect(String(res.body.error)).toContain("start_month");
    expect((await send({ body: "not json" })).res.status).toBe(400);
    expect((await send({ body: { ...payload, client: { external_ref: "", name: "x" } } })).res.status).toBe(400);
  });
  it("passes a duplicate result through as success", async () => {
    const proc = vi.fn(async () => ({ data: { status: "duplicate" }, error: null }));
    const rawBody = JSON.stringify(payload);
    const res = await handlePaprWebhook({ secret, rawBody, timestamp: String(now), signature: sign(secret, String(now), rawBody), nowSeconds: now, process: proc });
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("duplicate");
  });
  it("returns 500 when processing fails so PAPR retries", async () => {
    const proc = vi.fn(async () => ({ data: null, error: { message: "db down" } }));
    const rawBody = JSON.stringify(payload);
    const res = await handlePaprWebhook({ secret, rawBody, timestamp: String(now), signature: sign(secret, String(now), rawBody), nowSeconds: now, process: proc });
    expect(res.status).toBe(500);
    expect(JSON.stringify(res.body)).not.toContain("db down");
  });
  it("rejects oversized bodies", async () => {
    const { res } = await send({ body: JSON.stringify({ ...payload, pad: "x".repeat(300_000) }) });
    expect(res.status).toBe(413);
  });
});
