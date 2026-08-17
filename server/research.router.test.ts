import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TrpcContext } from "./_core/context";

const mocks = vi.hoisted(() => ({
  addTraceEvent: vi.fn(),
  createResearchJob: vi.fn(),
  getResearchJob: vi.fn(),
  listRecentResearchJobs: vi.fn(),
  runFinancialResearch: vi.fn(),
  sanitizeTicker: vi.fn((value: string) => value.trim().toUpperCase()),
  updateResearchJob: vi.fn(),
}));

vi.mock("./db", () => ({
  addTraceEvent: mocks.addTraceEvent,
  createResearchJob: mocks.createResearchJob,
  getResearchJob: mocks.getResearchJob,
  listRecentResearchJobs: mocks.listRecentResearchJobs,
  updateResearchJob: mocks.updateResearchJob,
}));

vi.mock("./research", () => ({
  runFinancialResearch: mocks.runFinancialResearch,
  sanitizeTicker: mocks.sanitizeTicker,
}));

import { appRouter } from "./routers";

function createCaller() {
  const ctx = {
    user: null,
    req: { protocol: "https", headers: {} },
    res: {},
  } as TrpcContext;
  return appRouter.createCaller(ctx);
}

const baseInput = {
  ticker: "msft",
  task: "Analyze cash generation from SEC evidence.",
  jobId: "job_router_test_123",
  sessionId: "qk_router_test_123",
};

const output = {
  ticker: "MSFT",
  companyName: "Microsoft Corporation",
  cik: "0000789019",
  exchange: "United States — SEC EDGAR registrant",
  listingSymbol: "MSFT",
  sessionId: baseInput.sessionId,
  reportMarkdown: "# Microsoft",
  reportSummary: "Evidence-backed summary.",
  citations: [],
  financials: [],
  scorecard: { factualAccuracy: 100, completeness: 100, reasoningQuality: 100, conflictHandling: 70, memory: 100, budget: 100, basis: "Test basis" },
  reportUrl: "https://storage.example.test/report.pdf",
};

describe("research router", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.GEMINI_API_KEY = "test-key";
    process.env.SEC_EDGAR_USER_AGENT = "QK Researcher test@example.com";
    mocks.createResearchJob.mockResolvedValue(undefined);
    mocks.addTraceEvent.mockResolvedValue(undefined);
    mocks.updateResearchJob.mockResolvedValue(undefined);
    mocks.getResearchJob
      .mockResolvedValueOnce({ job: undefined, trace: [] })
      .mockResolvedValueOnce({ job: { id: baseInput.jobId, status: "succeeded" }, trace: [{ sequence: 1, label: "Entity resolution" }] });
    mocks.listRecentResearchJobs.mockResolvedValue([{ id: "job_history", ticker: "MSFT", status: "succeeded" }]);
    mocks.sanitizeTicker.mockImplementation((value: string) => value.trim().toUpperCase());
    mocks.runFinancialResearch.mockImplementation(async ({ onTrace }: { onTrace: (event: { kind: "thought"; label: string; detail: string }) => Promise<void> }) => {
      await onTrace({ kind: "thought", label: "Entity resolution", detail: "Resolved MSFT." });
      return output;
    });
  });

  it("reports server-side credential readiness without returning secret values", async () => {
    await expect(createCaller().research.configuration()).resolves.toEqual({ geminiReady: true, edgarReady: true });
  });

  it("creates, traces, completes, and returns a successful research job", async () => {
    const result = await createCaller().research.execute(baseInput);

    expect(mocks.createResearchJob).toHaveBeenCalledWith({ id: baseInput.jobId, ticker: "MSFT", task: baseInput.task, sessionId: baseInput.sessionId });
    expect(mocks.addTraceEvent).toHaveBeenCalledWith(expect.objectContaining({ jobId: baseInput.jobId, sequence: 1, kind: "thought" }));
    expect(mocks.updateResearchJob).toHaveBeenCalledWith(baseInput.jobId, expect.objectContaining({ status: "succeeded", companyName: "Microsoft Corporation" }));
    expect(result).toMatchObject({ jobId: baseInput.jobId, output, trace: [{ sequence: 1, label: "Entity resolution" }] });
  });

  it("returns a completed duplicate job without creating or running it again", async () => {
    mocks.getResearchJob.mockReset();
    mocks.getResearchJob.mockResolvedValue({
      job: {
        id: baseInput.jobId,
        ticker: output.ticker,
        companyName: output.companyName,
        exchange: output.exchange,
        listingSymbol: output.listingSymbol,
        sourceRoute: output.cik,
        sessionId: output.sessionId,
        status: "succeeded",
        reportMarkdown: output.reportMarkdown,
        reportSummary: output.reportSummary,
        citations: output.citations,
        financials: output.financials,
        scorecard: output.scorecard,
        reportUrl: output.reportUrl,
      },
      trace: [{ sequence: 1, label: "Entity resolution" }],
    });

    const result = await createCaller().research.execute(baseInput);
    expect(result).toMatchObject({ jobId: baseInput.jobId, output });
    expect(mocks.createResearchJob).not.toHaveBeenCalled();
    expect(mocks.runFinancialResearch).not.toHaveBeenCalled();
  });

  it("rejects invalid tickers before job persistence", async () => {
    mocks.sanitizeTicker.mockImplementation(() => {
      throw new Error("Enter a valid listed-company ticker.");
    });

    await expect(createCaller().research.execute({ ...baseInput, ticker: "MSFT; DROP TABLE" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(mocks.createResearchJob).not.toHaveBeenCalled();
  });

  it("records a failed state and raises a typed error when research execution fails", async () => {
    mocks.runFinancialResearch.mockRejectedValue(new Error("Gemini synthesis failed (503). The provider is temporarily unavailable. Please retry shortly."));

    await expect(createCaller().research.execute(baseInput)).rejects.toMatchObject({ code: "INTERNAL_SERVER_ERROR", message: expect.stringContaining("503") });
    expect(mocks.addTraceEvent).toHaveBeenCalledWith(expect.objectContaining({ kind: "error", sequence: 1, jobId: baseInput.jobId }));
    expect(mocks.updateResearchJob).toHaveBeenCalledWith(baseInput.jobId, expect.objectContaining({ status: "failed", errorMessage: expect.stringContaining("503") }));
  });

  it("returns persisted job detail and history through public read procedures", async () => {
    mocks.getResearchJob.mockReset();
    mocks.getResearchJob.mockResolvedValue({ job: { id: baseInput.jobId, status: "succeeded" }, trace: [{ sequence: 1, label: "Entity resolution" }] });
    await expect(createCaller().research.get({ jobId: baseInput.jobId })).resolves.toMatchObject({ job: { id: baseInput.jobId }, trace: [{ sequence: 1 }] });
    await expect(createCaller().research.history()).resolves.toEqual([{ id: "job_history", ticker: "MSFT", status: "succeeded" }]);
  });
});
