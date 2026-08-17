import { describe, expect, it } from "vitest";

describe("QK Researcher server credential configuration", () => {
  it("validates server-only Gemini and SEC EDGAR credentials with lightweight endpoints", async () => {
    const geminiKey = process.env.GEMINI_API_KEY;
    const secUserAgent = process.env.SEC_EDGAR_USER_AGENT;
    expect(geminiKey).toBeTruthy();
    expect(secUserAgent).toMatch(/\S+\s+\S+/);

    const [gemini, sec] = await Promise.all([
      fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(geminiKey!)}`, {
        signal: AbortSignal.timeout(15_000),
      }),
      fetch("https://www.sec.gov/files/company_tickers.json", {
        headers: { "User-Agent": secUserAgent! },
        signal: AbortSignal.timeout(15_000),
      }),
    ]);

    expect(gemini.ok).toBe(true);
    expect(sec.ok).toBe(true);
  }, 25_000);
});
