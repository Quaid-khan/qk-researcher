import { describe, expect, it } from "vitest";
import type { FinancialMetric } from "../drizzle/schema";
import { buildScorecard, formatDollars, latestFact, sanitizeTicker } from "./research";

describe("QK Researcher research utilities", () => {
  it("normalizes valid listed-company tickers", () => {
    expect(sanitizeTicker(" msft ")).toBe("MSFT");
    expect(sanitizeTicker("brk.b")).toBe("BRK.B");
  });

  it("rejects unsafe ticker input", () => {
    expect(() => sanitizeTicker("MSFT; DROP TABLE")).toThrow("valid listed-company ticker");
  });

  it("formats XBRL USD facts for report presentation", () => {
    expect(formatDollars(1234000000)).toBe("$1.23B");
    expect(formatDollars(null)).toBe("Not reported");
  });

  it("chooses the newest SEC fact across compatible XBRL tags", () => {
    const fact = latestFact({
      "us-gaap": {
        Revenues: { units: { USD: [{ val: 31940000000, form: "10-K", end: "2009-12-31", filed: "2010-01-28" }] } },
        RevenueFromContractWithCustomerExcludingAssessedTax: { units: { USD: [{ val: 245122000000, form: "10-K", end: "2024-06-30", filed: "2024-07-30" }] } },
      },
    }, ["Revenues", "RevenueFromContractWithCustomerExcludingAssessedTax"]);
    expect(fact?.tag).toBe("RevenueFromContractWithCustomerExcludingAssessedTax");
    expect(fact?.entry.val).toBe(245122000000);
  });

  it("builds coverage and trace-sensitive execution scorecards", () => {
    const financials: FinancialMetric[] = [
      { label: "Revenue", tag: "Revenue", value: 10, unit: "USD", period: "2024-12-31", filed: "2025-01-01" },
      { label: "Net income", tag: "NetIncomeLoss", value: null, unit: "USD", period: "Not reported", filed: "" },
    ];
    const scorecard = buildScorecard(financials, 3);
    expect(scorecard.completeness).toBe(50);
    expect(scorecard.reasoningQuality).toBe(75);
    expect(scorecard.factualAccuracy).toBe(100);
  });
});
