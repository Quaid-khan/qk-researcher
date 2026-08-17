import { int, json, mysqlEnum, mysqlTable, text, timestamp, varchar } from "drizzle-orm/mysql-core";

export const users = mysqlTable("users", {
  id: int("id").autoincrement().primaryKey(),
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: mysqlEnum("role", ["admin", "user"]).default("user").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

export type TraceKind = "thought" | "tool" | "observation" | "synthesis" | "error";

export type ReportCitation = {
  label: string;
  source: string;
  url: string;
  excerpt: string;
};

export type FinancialMetric = {
  label: string;
  tag: string;
  value: number | null;
  unit: string;
  period: string;
  filed: string;
  source?: string;
};

export type EvaluationScorecard = {
  factualAccuracy: number;
  completeness: number;
  reasoningQuality: number;
  conflictHandling: number;
  memory: number;
  budget: number;
  basis: string;
};

export const researchJobs = mysqlTable("researchJobs", {
  id: varchar("id", { length: 48 }).primaryKey(),
  ticker: varchar("ticker", { length: 16 }).notNull(),
  companyName: varchar("companyName", { length: 255 }),
  exchange: varchar("exchange", { length: 255 }),
  listingSymbol: varchar("listingSymbol", { length: 32 }),
  sourceRoute: varchar("sourceRoute", { length: 128 }),
  task: text("task").notNull(),
  status: mysqlEnum("status", ["queued", "running", "succeeded", "failed"]).default("queued").notNull(),
  sessionId: varchar("sessionId", { length: 64 }).notNull(),
  reportMarkdown: text("reportMarkdown"),
  reportSummary: text("reportSummary"),
  citations: json("citations").$type<ReportCitation[]>(),
  financials: json("financials").$type<FinancialMetric[]>(),
  scorecard: json("scorecard").$type<EvaluationScorecard>(),
  reportUrl: varchar("reportUrl", { length: 1024 }),
  errorMessage: text("errorMessage"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  completedAt: timestamp("completedAt"),
});

export const researchTraceEvents = mysqlTable("researchTraceEvents", {
  id: int("id").autoincrement().primaryKey(),
  jobId: varchar("jobId", { length: 48 }).notNull(),
  sequence: int("sequence").notNull(),
  kind: mysqlEnum("kind", ["thought", "tool", "observation", "synthesis", "error"]).notNull(),
  label: varchar("label", { length: 255 }).notNull(),
  detail: text("detail").notNull(),
  payload: json("payload").$type<Record<string, unknown>>(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;
export type ResearchJob = typeof researchJobs.$inferSelect;
export type ResearchTraceEvent = typeof researchTraceEvents.$inferSelect;
