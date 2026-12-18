import { describe, expect, it } from "vitest";
import { planSchema, planPrompt } from "@/lib/llm/prompts/plan";
import { parseWithSchema } from "@/lib/llm/json";

describe("search plan schema", () => {
  it("accepts a well-formed plan and defaults optional fields", () => {
    const r = parseWithSchema('{"concepts":["restitution"],"queries":["benin bronzes restitution"]}', planSchema);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.data).toEqual({ concepts: ["restitution"], academic_terms: [], queries: ["benin bronzes restitution"], include_foundational: true, notes: "" });
  });
  it("rejects plans without queries", () => {
    expect(parseWithSchema('{"concepts":["a"],"queries":[]}', planSchema).ok).toBe(false);
  });
  it("puts the idea, thesis and years in the prompt", () => {
    const m = planPrompt({ topic: "Benin bronzes", thesis: "museums should return them", yearFrom: 2016, yearTo: 2024 });
    expect(m[1].content).toContain("Idea: Benin bronzes");
    expect(m[1].content).toContain("2016–2024");
    expect(m[1].content).toContain("museums should return them");
  });
});
