import { describe, expect, it, vi } from "vitest";
import { runGenerateTasks } from "./cron";

const ok = () => vi.fn(async () => ({ data: 7, error: null }));
const base = { secret: "s", authorization: "Bearer s" };

describe("runGenerateTasks", () => {
  it("rejects missing, wrong or unconfigured secrets without generating", async () => {
    const gen = ok();
    expect((await runGenerateTasks({ ...base, authorization: null, now: new Date(), generate: gen })).status).toBe(401);
    expect((await runGenerateTasks({ ...base, authorization: "Bearer x", now: new Date(), generate: gen })).status).toBe(401);
    expect((await runGenerateTasks({ secret: undefined, authorization: "Bearer undefined", now: new Date(), generate: gen })).status).toBe(401);
    expect(gen).not.toHaveBeenCalled();
  });
  it("generates on the 1st (IST) for that month", async () => {
    const gen = ok();
    const r = await runGenerateTasks({ ...base, now: new Date("2027-01-31T18:35:00Z"), generate: gen }); // 00:05 IST on 1 Feb
    expect(r).toEqual({ status: 200, body: { created: 7, month: "2027-02" } });
    expect(gen).toHaveBeenCalledWith("2027-02-01");
  });
  it("also generates on any later day, so a missed run on the 1st is repaired", async () => {
    const gen = ok();
    const r = await runGenerateTasks({ ...base, now: new Date("2027-02-02T18:35:00Z"), generate: gen });
    expect(r.status).toBe(200);
    expect(gen).toHaveBeenCalledWith("2027-02-01");
  });
  it("returns 500 without details when generation fails", async () => {
    const r = await runGenerateTasks({ ...base, now: new Date(), generate: async () => ({ data: null, error: { message: "db down: password=x" } }) });
    expect(r.status).toBe(500);
    expect(JSON.stringify(r.body)).not.toContain("password");
  });
});
