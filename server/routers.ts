import { nanoid } from "nanoid";
import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { addTraceEvent, createResearchJob, getResearchJob, listRecentResearchJobs, updateResearchJob } from "./db";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { publicProcedure, router } from "./_core/trpc";
import { runFinancialResearch, sanitizeTicker } from "./research";
import { COOKIE_NAME } from "../shared/const";

const researchInput = z.object({
  ticker: z.string().min(1).max(16),
  task: z.string().trim().max(1_500).optional(),
  jobId: z.string().min(8).max(48),
  sessionId: z.string().min(8).max(64),
});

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
      const task = input.task?.trim() || `Analyze financial performance, cash generation, and key disclosure limitations for ${ticker} using SEC EDGAR evidence.`;
      const jobId = input.jobId;
      const sessionId = input.sessionId;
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
