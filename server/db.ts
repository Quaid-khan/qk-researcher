import { desc, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/mysql2";
import {
  InsertUser,
  researchJobs,
  researchTraceEvents,
  ResearchJob,
  TraceKind,
  users,
} from "../drizzle/schema";
import { ENV } from "./_core/env";

let _db: ReturnType<typeof drizzle> | null = null;

export async function getDb() {
  if (!_db && process.env.DATABASE_URL) {
    try {
      _db = drizzle(process.env.DATABASE_URL);
    } catch (error) {
      console.warn("[Database] Failed to connect:", error);
      _db = null;
    }
  }
  return _db;
}

export async function upsertUser(user: InsertUser): Promise<void> {
  if (!user.openId) throw new Error("User openId is required for upsert");
  const db = await getDb();
  if (!db) return;
  const values: InsertUser = { openId: user.openId, lastSignedIn: user.lastSignedIn ?? new Date() };
  const updateSet: Record<string, unknown> = { lastSignedIn: values.lastSignedIn };
  for (const key of ["name", "email", "loginMethod"] as const) {
    if (user[key] !== undefined) {
      values[key] = user[key] ?? null;
      updateSet[key] = user[key] ?? null;
    }
  }
  values.role = user.role ?? (user.openId === ENV.ownerOpenId ? "admin" : "user");
  updateSet.role = values.role;
  await db.insert(users).values(values).onDuplicateKeyUpdate({ set: updateSet });
}

export async function getUserByOpenId(openId: string) {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(users).where(eq(users.openId, openId)).limit(1);
  return result[0];
}

function requireDb(db: Awaited<ReturnType<typeof getDb>>) {
  if (!db) throw new Error("Research persistence is unavailable. Try again shortly.");
  return db;
}

export async function createResearchJob(input: {
  id: string;
  ticker: string;
  task: string;
  sessionId: string;
}) {
  const db = requireDb(await getDb());
  await db.insert(researchJobs).values({
    ...input,
    companyName: null,
    exchange: null,
    listingSymbol: null,
    sourceRoute: null,
    status: "running",
    reportMarkdown: null,
    reportSummary: null,
    citations: null,
    financials: null,
    scorecard: null,
    reportUrl: null,
    errorMessage: null,
    createdAt: new Date(),
    completedAt: null,
  });
}

export async function updateResearchJob(
  id: string,
  update: Partial<Pick<ResearchJob, "companyName" | "exchange" | "listingSymbol" | "sourceRoute" | "status" | "reportMarkdown" | "reportSummary" | "citations" | "financials" | "scorecard" | "reportUrl" | "errorMessage" | "completedAt">>,
) {
  const db = requireDb(await getDb());
  await db.update(researchJobs).set(update).where(eq(researchJobs.id, id));
}

export async function addTraceEvent(input: {
  jobId: string;
  sequence: number;
  kind: TraceKind;
  label: string;
  detail: string;
  payload?: Record<string, unknown>;
}) {
  const db = requireDb(await getDb());
  await db.insert(researchTraceEvents).values({ ...input, payload: input.payload ?? null });
}

export async function getResearchJob(id: string) {
  const db = requireDb(await getDb());
  const job = await db.select().from(researchJobs).where(eq(researchJobs.id, id)).limit(1);
  const trace = await db
    .select()
    .from(researchTraceEvents)
    .where(eq(researchTraceEvents.jobId, id))
    .orderBy(researchTraceEvents.sequence);
  return { job: job[0], trace };
}

export async function listRecentResearchJobs() {
  const db = requireDb(await getDb());
  return db.select().from(researchJobs).orderBy(desc(researchJobs.createdAt)).limit(12);
}
