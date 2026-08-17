import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { CompletedReportContent, getReportEntityMetadata, ReportEntityMetadata, restoreArchivedOutput } from "./Home";

describe("international report metadata", () => {
  it("exposes exchange, listing, and route labels for rendered report metadata", () => {
    expect(getReportEntityMetadata("Pakistan Stock Exchange (PSX)", "HBL.KA", "PSX:HBL")).toEqual([
      { label: "EXCHANGE", value: "Pakistan Stock Exchange (PSX)" },
      { label: "LISTING", value: "HBL.KA" },
      { label: "ROUTE", value: "PSX:HBL" },
    ]);
  });

  it("renders explicit exchange, listing, and route provenance for a completed international report", () => {
    const markup = renderToStaticMarkup(createElement(ReportEntityMetadata, { exchange: "Pakistan Stock Exchange (PSX)", listingSymbol: "HBL.KA", route: "PSX:HBL" }));
    expect(markup).toContain("EXCHANGE");
    expect(markup).toContain("Pakistan Stock Exchange (PSX)");
    expect(markup).toContain("LISTING");
    expect(markup).toContain("HBL.KA");
    expect(markup).toContain("ROUTE");
    expect(markup).toContain("PSX:HBL");
  });

  it("reconstructs a completed archived HBL report with its persisted international provenance", () => {
    const restored = restoreArchivedOutput({
      status: "succeeded",
      ticker: "HBL",
      companyName: "Habib Bank Limited",
      exchange: "Pakistan Stock Exchange (PSX)",
      listingSymbol: "HBL.KA",
      sourceRoute: "PSX:HBL.KA",
      sessionId: "qk_archive_test",
      reportMarkdown: "# HBL report",
      reportSummary: "Summary",
      citations: [],
      financials: [],
      scorecard: { factualAccuracy: 85 },
      reportUrl: "/manus-storage/reports/hbl.pdf",
    });
    expect(restored).toMatchObject({ companyName: "Habib Bank Limited", exchange: "Pakistan Stock Exchange (PSX)", listingSymbol: "HBL.KA", cik: "PSX:HBL.KA" });
  });

  it("renders every requested HBL archive provenance label and limitation in the completed report panel", () => {
    const output = restoreArchivedOutput({
      status: "succeeded", ticker: "HBL", companyName: "Habib Bank Limited", exchange: "Pakistan Stock Exchange (PSX)", listingSymbol: "HBL.KA", sourceRoute: "PSX:HBL.KA", sessionId: "qk_archive_test", reportSummary: "Summary", reportUrl: "/manus-storage/reports/hbl.pdf",
      reportMarkdown: "# HBL report\nInternational provider-backed metrics must be verified against issuer or exchange disclosures before relying on material conclusions.",
      citations: [{ label: "Pakistan Stock Exchange issuer profile", source: "HBL — PSX", url: "https://dps.psx.com.pk/company/HBL", excerpt: "Exchange-hosted issuer profile." }],
      financials: [{ label: "Revenue", tag: "annualTotalRevenue", value: 338112493000, unit: "PKR", period: "2025-12-31", filed: "Provider-reported annual statement", source: "Yahoo Finance fundamentals" }],
      scorecard: { factualAccuracy: 85, completeness: 75, reasoningQuality: 100, conflictHandling: 70, memory: 100, budget: 100, basis: "Provider route." },
    });
    const markup = renderToStaticMarkup(createElement(CompletedReportContent, { output: output! }));
    expect(markup).toContain("Pakistan Stock Exchange (PSX)");
    expect(markup).toContain("HBL.KA");
    expect(markup).toContain("PSX:HBL.KA");
    expect(markup).toContain("PKR");
    expect(markup).toContain("Yahoo Finance fundamentals");
    expect(markup).toContain("must be verified against issuer or exchange disclosures");
  });
});
