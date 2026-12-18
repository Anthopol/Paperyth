import { describe, expect, it } from "vitest";
import { validateSection, describeReport, repairSingleBrackets } from "@/lib/citations/validate";
import { parseTokens, citedAliases } from "@/lib/citations/tokens";

const allowed = ["P1", "P2", "P3"];

describe("citation validation (never invent citations)", () => {
  it("removes a fake alias and logs it", () => {
    const { text, report } = validateSection("Research by Adeyemi (2019) found X [[P9]].", allowed);
    expect(text).toBe("Research by Adeyemi (2019) found X.");
    expect(report.removed).toEqual([{ alias: "P9", reason: "not_in_collection" }]);
    expect(citedAliases(text).size).toBe(0);
  });

  it("keeps valid aliases and strips invalid ones from mixed tokens", () => {
    const { text, report } = validateSection("Both agree [[P1, P7,P2]]. Another view [[P3]].", allowed);
    expect(text).toBe("Both agree [[P1,P2]]. Another view [[P3]].");
    expect(report.totalRefs).toBe(4);
    expect(report.validRefs).toBe(3);
    expect(report.invalidRatio).toBeCloseTo(0.25);
    expect(report.needsRegeneration).toBe(true); // > 20% invalid
  });

  it("drops malformed tokens", () => {
    const { text, report } = validateSection("Claim [[Smith 2019]] and [[]] and [[P]] and [[P1]].", allowed);
    expect(text).toBe("Claim and and and [[P1]].");
    expect(report.malformed).toEqual(["[[Smith 2019]]", "[[]]", "[[P]]"]);
  });

  it("handles text with no tokens: flags uncited claims for regeneration", () => {
    const r = validateSection("Research by Okafor (2021) found that museums resisted.", allowed);
    expect(r.report.totalRefs).toBe(0);
    expect(r.report.uncitedClaims).toHaveLength(1);
    expect(r.report.needsRegeneration).toBe(true);
  });

  it("does not flag neutral connective prose", () => {
    const r = validateSection("This section turns to the wider picture.\n\nIt is worth pausing here.", allowed);
    expect(r.report.needsRegeneration).toBe(false);
  });

  it("accepts a fully cited section", () => {
    const r = validateSection("Adeyemi (2019) argues X [[P1]]. Weiss shows Y [[P2,P3]].\n\nLater work found Z [[P3]].", allowed);
    expect(r.report).toMatchObject({ totalRefs: 4, validRefs: 4, invalidRatio: 0, needsRegeneration: false });
  });

  it("repairs single-bracket citations into tokens, then validates them", () => {
    expect(repairSingleBrackets("as shown [P2, P3] and [P9]")).toBe("as shown [[P2,P3]] and [[P9]]");
    const r = validateSection("as shown [P2] and [P9].", allowed);
    expect(r.text).toBe("as shown [[P2]] and.");
  });

  it("is case-insensitive about aliases and dedupes within a token", () => {
    expect(validateSection("x [[p1,P1]].", allowed).text).toBe("x [[P1]].");
  });

  it("parses token positions", () => {
    const t = parseTokens("a [[P1]] b [[P2,x]]");
    expect(t.map((x) => [x.aliases, x.malformed])).toEqual([[["P1"], false], [["P2"], true]]);
  });

  it("summarises a report for the regeneration prompt", () => {
    const r = validateSection("Okafor found it [[P8]].", allowed).report;
    expect(describeReport(r)).toMatch(/P8/);
  });
});
