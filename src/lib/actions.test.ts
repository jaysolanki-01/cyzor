import { describe, expect, it } from "vitest";
import { z } from "zod";
import { intField, parseForm } from "./actions";

const form = (o: Record<string, string>) => Object.entries(o).reduce((f, [k, v]) => (f.append(k, v), f), new FormData());
const schema = z.object({ target: intField(0, 100), order: intField(0, 10, 3) });

describe("intField", () => {
  it("accepts whole numbers, including 0 typed on purpose", () => {
    expect(parseForm(schema, form({ target: "0" }))).toEqual({ data: { target: 0, order: 3 } });
    expect(parseForm(schema, form({ target: " 12 ", order: "5" }))).toEqual({ data: { target: 12, order: 5 } });
  });
  it("rejects a blank field instead of turning it into 0", () => {
    expect(parseForm(schema, form({ target: "" }))).toEqual({ error: "target: Enter a number" });
    expect(parseForm(schema, form({ target: "   " }))).toEqual({ error: "target: Enter a number" });
    expect(parseForm(schema, form({ target: "4", order: "" }))).toEqual({ error: "order: Enter a number" });
  });
  it("rejects text, decimals and out-of-range values", () => {
    expect("error" in parseForm(schema, form({ target: "abc" }))).toBe(true);
    expect("error" in parseForm(schema, form({ target: "1.5" }))).toBe(true);
    expect("error" in parseForm(schema, form({ target: "101" }))).toBe(true);
    expect("error" in parseForm(schema, form({ target: "-1" }))).toBe(true);
  });
  it("uses the fallback only when the field is absent", () => {
    expect(parseForm(z.object({ n: intField(1, 9, 1) }), form({}))).toEqual({ data: { n: 1 } });
    expect("error" in parseForm(z.object({ n: intField(1, 9, 1) }), form({ n: "" }))).toBe(true);
  });
});
