import { nanoid } from "nanoid";
import { z } from "zod";
import { TRPCError } from "@trpc/server";
import type { ResearchJob } from "../drizzle/schema";
import { addTraceEvent, createResearchJob, getResearchJob, listRecentResearchJobs, updateResearchJob } from "./db";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { publicProcedure, router } from "./_core/trpc";
import { runFinancialResearch, sanitizeTicker, type ResearchOutput } from "./research";
import { COOKIE_NAME } from "../shared/const";

const researchInput = z.object({
  ticker: z.string().min(1).max(16),
  task: z.string().trim().max(1_500).optional(),
  jobId: z.string().min(8).max(48),
  sessionId: z.string().min(8).max(64),
});

function restoreCompletedOutput(job: ResearchJob): ResearchOutput | null {
  if (job.status !== "succeeded" || !job.reportMarkdown || !job.scorecard || !job.reportUrl) return null;
  return {
    ticker: job.ticker,
    companyName: job.companyName ?? job.ticker,
    cik: job.sourceRoute ?? "Persisted research result",
    exchange: job.exchange ?? "Stored research result",
    listingSymbol: job.listingSymbol ?? job.ticker,
    sessionId: job.sessionId,
    reportMarkdown: job.reportMarkdown,
    reportSummary: job.reportSummary ?? "",
    citations: job.citations ?? [],
    financials: job.financials ?? [],
    scorecard: job.scorecard,
    reportUrl: job.reportUrl,
  };
}

export const appRouter = router({
  system: systemRouter,
  auth: router({
    me: publicProcedure.query(opts => opts.ctx.user),
    logout: publicProcedure.mutation(({ ctx }) => {
      ctx.res.clearCookie(COOKIE_NAME, { ...getSessionCookieOptions(ctx.req), maxAge: -1 });
      return { success: true } as const;
    }),
  }),
  research: router({
    configuration: publicProcedure.query(() => ({
      geminiReady: Boolean(process.env.GEMINI_API_KEY?.trim()),
      edgarReady: Boolean(process.env.SEC_EDGAR_USER_AGENT?.trim()),
    })),
    execute: publicProcedure.input(researchInput).mutation(async ({ input }) => {
      let ticker: string;
      try {
        ticker = sanitizeTicker(input.ticker);
      } catch (error) {
        throw new TRPCError({ code: "BAD_REQUEST", message: error instanceof Error ? error.message : "Invalid ticker." });
      }
      const task = input.task?.trim() || `Analyze financial performance, cash generation, reporting currency, and source limitations for ${ticker} using available evidence.`;
      const jobId = input.jobId;
      const sessionId = input.sessionId;
      const existing = await getResearchJob(jobId);
      if (existing.job) {
        const restored = restoreCompletedOutput(existing.job);
        if (restored) return { jobId, output: restored, trace: existing.trace };
        throw new TRPCError({ code: "CONFLICT", message: "This research job is already running. Wait for it to finish or start a new request." });
      }
      let sequence = 0;
      const addTrace = async (event: { kind: "thought" | "tool" | "observation" | "synthesis" | "error"; label: string; detail: string; payload?: Record<string, unknown> }) => {
        sequence += 1;
        await addTraceEvent({ jobId, sequence, ...event });
      };
      try {
        await createResearchJob({ id: jobId, ticker, task, sessionId });
        const output = await runFinancialResearch({ ticker, task, sessionId, onTrace: addTrace });
        await updateResearchJob(jobId, {
          companyName: output.companyName,
          exchange: output.exchange,
          listingSymbol: output.listingSymbol,
          sourceRoute: output.cik,
          status: "succeeded",
          reportMarkdown: output.reportMarkdown,
          reportSummary: output.reportSummary,
          citations: output.citations,
          financials: output.financials,
          scorecard: output.scorecard,
          reportUrl: output.reportUrl,
          completedAt: new Date(),
        });
        const persisted = await getResearchJob(jobId);
        return { jobId, output, trace: persisted.trace };
      } catch (error) {
        const message = error instanceof Error ? error.message : "Research execution failed.";
        try {
          await addTrace({ kind: "error", label: "Research halted", detail: message });
          await updateResearchJob(jobId, { status: "failed", errorMessage: message, completedAt: new Date() });
        } catch {
          // Preserve the original operational error if persistence itself is unavailable.
        }
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message });
      }
    }),
    get: publicProcedure.input(z.object({ jobId: z.string().min(1) })).query(async ({ input }) => getResearchJob(input.jobId)),
    history: publicProcedure.query(async () => listRecentResearchJobs()),
  }),
});

export type AppRouter = typeof appRouter;
