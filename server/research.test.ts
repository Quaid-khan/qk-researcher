import { describe, expect, it } from "vitest";
import type { FinancialMetric } from "../drizzle/schema";
import { buildReportMarkdown, buildScorecard, formatAmount, formatDollars, latestFact, latestYahooMetric, sanitizeTicker } from "./research";

describe("QK Researcher research utilities", () => {
  it("normalizes valid listed-company tickers", () => {
    expect(sanitizeTicker(" msft ")).toBe("MSFT");
    expect(sanitizeTicker("brk.b")).toBe("BRK.B");
    expect(sanitizeTicker("psx:hbl")).toBe("PSX:HBL");
  });

  it("rejects unsafe ticker input", () => {
    expect(() => sanitizeTicker("MSFT; DROP TABLE")).toThrow("valid listed-company ticker");
  });

  it("formats XBRL USD facts for report presentation", () => {
    expect(formatDollars(1234000000)).toBe("$1.23B");
    expect(formatDollars(null)).toBe("Not reported");
    expect(formatAmount(338112493000, "PKR")).toBe("PKR 338.11B");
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
    expect(buildScorecard(financials, 4, "Yahoo Finance international route").factualAccuracy).toBe(85);
  });

  it("uses the latest currency-labelled annual Yahoo Finance fundamental", () => {
    const metric = latestYahooMetric("Revenue", "annualTotalRevenue", [{
      annualTotalRevenue: [
        { asOfDate: "2024-12-31", currencyCode: "PKR", reportedValue: { raw: 310828900000 } },
        { asOfDate: "2025-12-31", currencyCode: "PKR", reportedValue: { raw: 338112493000 } },
      ],
    }]);
    expect(metric).toMatchObject({ label: "Revenue", value: 338112493000, unit: "PKR", period: "2025-12-31", source: "Yahoo Finance fundamentals" });
  });

  it("retains exchange, currency, source, and limitation labels in the international evidence model", () => {
    const metric = latestYahooMetric("Revenue", "annualTotalRevenue", [{
      annualTotalRevenue: [{ asOfDate: "2025-12-31", currencyCode: "PKR", reportedValue: { raw: 338112493000 } }],
    }]);
    expect(metric).toMatchObject({ unit: "PKR", source: "Yahoo Finance fundamentals" });
    expect(buildScorecard([metric], 4, "Pakistan Stock Exchange + Yahoo Finance").basis).toContain("Verify material facts against issuer or exchange disclosures");
  });

  it("writes exchange, listing, currency, source, and limitation labels into international reports", () => {
    const report = buildReportMarkdown({
      companyName: "Habib Bank Limited",
      ticker: "PSX:HBL",
      task: "Analyze evidence.",
      exchange: "Pakistan Stock Exchange (PSX)",
      listingSymbol: "HBL.KA",
      sourceKind: "Pakistan Stock Exchange + Yahoo Finance",
      summary: "Source-labelled summary.",
      financials: [{ label: "Revenue", tag: "annualTotalRevenue", value: 338112493000, unit: "PKR", period: "2025-12-31", filed: "Provider-reported annual statement", source: "Yahoo Finance fundamentals" }],
      citations: [{ label: "Pakistan Stock Exchange issuer profile", source: "HBL — PSX", url: "https://dps.psx.com.pk/company/HBL", excerpt: "Issuer profile." }],
    });
    expect(report).toContain("Exchange / regulatory route: Pakistan Stock Exchange (PSX)");
    expect(report).toContain("Listing symbol: HBL.KA");
    expect(report).toContain("Reporting currency: PKR");
    expect(report).toContain("Yahoo Finance fundamentals");
    expect(report).toContain("must be verified against issuer or exchange disclosures");
  });
});
