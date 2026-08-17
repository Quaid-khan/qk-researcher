import { trpc } from "@/lib/trpc";
import {
  Activity,
  ArrowRight,
  Bot,
  BrainCircuit,
  CheckCircle2,
  ChevronRight,
  Database,
  Download,
  ExternalLink,
  FileText,
  Gauge,
  Loader2,
  LockKeyhole,
  Radar,
  Search,
  ShieldCheck,
  Sparkles,
  TerminalSquare,
  Zap,
} from "lucide-react";
import React, { FormEvent, useEffect, useState } from "react";
import type { EvaluationScorecard, FinancialMetric, ReportCitation } from "../../../drizzle/schema";

const scoreLabels = [
  ["Factual accuracy", "factualAccuracy"],
  ["Completeness", "completeness"],
  ["Reasoning quality", "reasoningQuality"],
  ["Conflict handling", "conflictHandling"],
  ["Session memory", "memory"],
  ["Budget discipline", "budget"],
] as const;

function CircuitCorner({ className = "" }: { className?: string }) {
  return <span aria-hidden="true" className={`circuit-corner ${className}`} />;
}

function MetricChip({ icon: Icon, label, value }: { icon: typeof Activity; label: string; value: string }) {
  return (
    <div className="metric-chip">
      <Icon size={15} strokeWidth={1.8} />
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function formatMetric(value: number | null, unit: string) {
  if (value === null) return "Not reported";
  const number = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 }).format(value);
  return unit === "USD" ? `$${number}` : `${unit} ${number}`;
}

export function getReportEntityMetadata(exchange: string, listingSymbol: string, route: string) {
  return [
    { label: "EXCHANGE", value: exchange },
    { label: "LISTING", value: listingSymbol },
    { label: "ROUTE", value: route },
  ];
}

export function ReportEntityMetadata({ exchange, listingSymbol, route }: { exchange: string; listingSymbol: string; route: string }) {
  return <div className="report-entity-meta">{getReportEntityMetadata(exchange, listingSymbol, route).map(item => <span key={item.label}>{item.label} <b>{item.value}</b></span>)}</div>;
}

type RenderedReport = {
  ticker: string;
  companyName: string;
  cik: string;
  exchange: string;
  listingSymbol: string;
  reportMarkdown: string;
  citations: ReportCitation[];
  financials: FinancialMetric[];
};

export function CompletedReportContent({ output }: { output: RenderedReport }) {
  const reportLines = output.reportMarkdown.split("\n").filter(Boolean);
  return <div className="report-content">
    <ReportEntityMetadata exchange={output.exchange} listingSymbol={output.listingSymbol} route={output.cik} />
    <div className="report-narrative">{reportLines.map((line, index) => line.startsWith("#") ? <h3 key={`${line}-${index}`}>{line.replace(/^#+\s*/, "")}</h3> : line.startsWith("|") ? null : <p key={`${line}-${index}`}>{line}</p>)}</div>
    <div className="financial-table-wrap"><h3>FINANCIAL EVIDENCE</h3><table><thead><tr><th>Metric</th><th>Reported value</th><th>Currency</th><th>Period end</th><th>Filed</th><th>Evidence source</th></tr></thead><tbody>{output.financials.map(row => <tr key={row.label}><td>{row.label}</td><td>{formatMetric(row.value, row.unit)}</td><td>{row.unit}</td><td>{row.period}</td><td>{row.filed || "—"}</td><td>{row.source ?? "SEC EDGAR Company Facts"}</td></tr>)}</tbody></table></div>
    <div className="citation-list"><h3>PRIMARY-SOURCE CITATIONS</h3>{output.citations.map((citation, index) => <a key={citation.url} href={citation.url} target="_blank" rel="noreferrer"><span>[{index + 1}]</span><div><b>{citation.label}</b><p>{citation.excerpt}</p></div><ExternalLink size={15} /></a>)}</div>
  </div>;
}

type ArchivedResearchJob = {
  status: string;
  ticker: string;
  companyName: string | null;
  exchange: string | null;
  listingSymbol: string | null;
  sourceRoute: string | null;
  sessionId: string;
  reportMarkdown: string | null;
  reportSummary: string | null;
  citations: ReportCitation[] | null;
  financials: FinancialMetric[] | null;
  scorecard: EvaluationScorecard | null;
  reportUrl: string | null;
};

export function restoreArchivedOutput(job: ArchivedResearchJob | null | undefined) {
  if (!job || job.status !== "succeeded" || !job.reportMarkdown || !job.scorecard) return undefined;
  return {
    ticker: job.ticker,
    companyName: job.companyName ?? job.ticker,
    cik: job.sourceRoute ?? "Persisted research result",
    exchange: job.exchange ?? "Stored research result",
    listingSymbol: job.listingSymbol ?? job.ticker,
    sessionId: job.sessionId,
    reportMarkdown: job.reportMarkdown,
    reportSummary: job.reportSummary ?? "",
    citations: Array.isArray(job.citations) ? job.citations : [],
    financials: Array.isArray(job.financials) ? job.financials : [],
    scorecard: job.scorecard,
    reportUrl: job.reportUrl ?? "",
  };
}

export default function Home() {
  const [ticker, setTicker] = useState("MSFT");
  const [task, setTask] = useState("Analyze financial performance, cash generation, reporting currency, and source limitations using available evidence.");
  const [activeJobId, setActiveJobId] = useState<string | null>(() => new URLSearchParams(window.location.search).get("job"));
  const [visibleTrace, setVisibleTrace] = useState(0);
  const configQuery = trpc.research.configuration.useQuery();
  const historyQuery = trpc.research.history.useQuery(undefined, { refetchInterval: 15_000 });
  const executeMutation = trpc.research.execute.useMutation({
    onSuccess: () => historyQuery.refetch(),
  });
  const jobQuery = trpc.research.get.useQuery(
    { jobId: activeJobId ?? "pending" },
    {
      enabled: Boolean(activeJobId),
      refetchInterval: () => (executeMutation.isPending ? 900 : false),
    },
  );
  const trace = jobQuery.data?.trace ?? executeMutation.data?.trace ?? [];
  const persistedJob = jobQuery.data?.job;
  const restoredOutput = restoreArchivedOutput(persistedJob);
  const output = executeMutation.data?.jobId === activeJobId ? executeMutation.data.output : restoredOutput;
  const isRunning = executeMutation.isPending;

  useEffect(() => {
    setVisibleTrace(0);
    if (!trace.length) return;
    const timer = window.setInterval(() => {
      setVisibleTrace(current => {
        if (current >= trace.length) {
          window.clearInterval(timer);
          return current;
        }
        return current + 1;
      });
    }, isRunning ? 450 : 220);
    return () => window.clearInterval(timer);
  }, [trace.length, isRunning, activeJobId]);

  const surfacedTrace = trace.slice(0, Math.max(visibleTrace, isRunning ? 1 : trace.length));

  function launchResearch(event: FormEvent) {
    event.preventDefault();
    const trimmedTicker = ticker.trim();
    if (!trimmedTicker || isRunning) return;
    const entropy = crypto.randomUUID().replaceAll("-", "");
    setVisibleTrace(0);
    setActiveJobId(`job_${entropy.slice(0, 14)}`);
    executeMutation.mutate({
      ticker: trimmedTicker,
      task: task.trim(),
      jobId: `job_${entropy.slice(0, 14)}`,
      sessionId: `qk_${entropy.slice(14, 26)}`,
    });
  }

  const status = configQuery.data;
  const hasResult = Boolean(output);

  return (
    <div className="qk-app">
      <div className="scanlines" aria-hidden="true" />
      <header className="topbar">
        <a href="#top" className="brand" aria-label="QK Researcher home">
          <span className="brand-mark"><Radar size={20} /></span>
          <span>QK <b>RESEARCHER</b></span>
        </a>
        <div className="system-readout"><span className="pulse-dot" /> SYSTEM / EVIDENCE-FIRST</div>
        <button className="launch-link" onClick={() => document.getElementById("research-console")?.scrollIntoView({ behavior: "smooth" })}>
          LAUNCH CONSOLE <ArrowRight size={15} />
        </button>
      </header>

      <main id="top" className="shell">
        <section className="hero-section">
          <CircuitCorner className="hero-corner" />
          <div className="eyebrow"><span>01</span> AUTONOMOUS FINANCIAL INTELLIGENCE</div>
          <div className="hero-grid">
            <div>
              <p className="hero-kicker">EVIDENCE-FIRST ANALYSIS // SEC EDGAR + GLOBAL ROUTES + GEMINI</p>
              <h1>Turn filings into <em>decision-grade</em> evidence.</h1>
              <p className="hero-copy">QK Researcher deploys a server-side ReAct workflow to resolve U.S. issuers through SEC EDGAR and supported international listings through source-labelled provider routes, then creates a cited report without exposing sensitive credentials.</p>
              <div className="hero-actions">
                <button className="neon-button" onClick={() => document.getElementById("research-console")?.scrollIntoView({ behavior: "smooth" })}>
                  <Zap size={17} fill="currentColor" /> INITIATE RESEARCH
                </button>
                <a className="text-button" href="#capabilities">VIEW SYSTEM SPECS <ChevronRight size={16} /></a>
              </div>
            </div>
            <div className="radar-card hud-panel">
              <CircuitCorner />
              <div className="radar-grid" aria-hidden="true"><span /><span /><span /><i /></div>
              <div className="radar-copy"><span>QK // CORE</span><b>REACT / ACTIVE</b><small>PRIMARY-SOURCE SIGNAL LOCKED</small></div>
            </div>
          </div>
          <div className="metric-row">
            <MetricChip icon={Database} label="SOURCE LAYER" value="SEC + GLOBAL" />
            <MetricChip icon={BrainCircuit} label="SYNTHESIS" value="GEMINI" />
            <MetricChip icon={FileText} label="ARTIFACT" value="PDF REPORT" />
            <MetricChip icon={ShieldCheck} label="KEYS" value="SERVER-SIDE" />
          </div>
        </section>

        <section id="capabilities" className="capabilities-grid">
          {[
            [Search, "U.S. + international routing", "Use SEC EDGAR for U.S. issuers and supported exchange-qualified routes for international listings."],
            [Bot, "ReAct trace", "Observe the research path: entity resolution, tools, evidence, synthesis, and scorecard."],
            [FileText, "Cited reports", "Render financial evidence tables, source-aware narrative, and downloadable PDF artifacts."],
            [LockKeyhole, "Secure proxy", "API keys remain in the server environment; the browser receives only research output."],
          ].map(([Icon, title, copy], index) => {
            const CapabilityIcon = Icon as typeof Search;
            return <article key={title as string} className="capability-card hud-panel"><span className="card-index">0{index + 1}</span><CapabilityIcon size={21} /><h2>{title as string}</h2><p>{copy as string}</p></article>;
          })}
        </section>

        <section id="research-console" className="console-section">
          <div className="section-heading"><div><p className="eyebrow"><span>02</span> RESEARCH EXECUTION CONSOLE</p><h2>Evidence in. Intelligence out.</h2></div><div className="configuration-status"><span className={status?.geminiReady && status?.edgarReady ? "status-led ready" : "status-led"} /> {status?.geminiReady && status?.edgarReady ? "PRODUCTION KEYS READY" : "SECRETS REQUIRED"}</div></div>
          <div className="research-layout">
            <form onSubmit={launchResearch} className="research-form hud-panel">
              <CircuitCorner />
              <label>ISSUER TICKER OR EXCHANGE SYMBOL <span>// REQUIRED</span></label>
              <div className="ticker-field"><span>$</span><input value={ticker} onChange={event => setTicker(event.target.value.toUpperCase())} maxLength={16} aria-label="Issuer ticker or exchange symbol" placeholder="MSFT, HBL, or HBL.KA" /></div>
              <label>RESEARCH DIRECTIVE <span>// OPTIONAL</span></label>
              <textarea value={task} onChange={event => setTask(event.target.value)} maxLength={1500} aria-label="Research directive" />
              <div className="form-meta"><span><Activity size={14} /> SEC + INTERNATIONAL EVIDENCE ROUTES</span><span>MAX 1,500 CHARS</span></div>
              <button className="neon-button wide" disabled={isRunning} type="submit">
                {isRunning ? <><Loader2 size={17} className="spin" /> REACT AGENT EXECUTING</> : <><Sparkles size={17} /> RUN QK RESEARCHER</>}
              </button>
              {executeMutation.error && <p className="error-line">{executeMutation.error.message}</p>}
            </form>

            <aside className="memory-panel hud-panel">
              <CircuitCorner />
              <div className="panel-label"><Database size={16} /> SESSION MEMORY STATUS</div>
              <div className="memory-orb"><span>{activeJobId ? "LIVE" : "IDLE"}</span></div>
              <dl>
                <div><dt>SESSION ID</dt><dd>{activeJobId ? activeJobId.replace("job_", "qk_") : "Awaiting execution"}</dd></div>
                <div><dt>SUB-TASK LOG</dt><dd>{trace.length} persisted events</dd></div>
                <div><dt>VECTOR LAYER</dt><dd>CHROMADB ADAPTER / READY</dd></div>
                <div><dt>DURABLE STORE</dt><dd>MYSQL + OBJECT STORAGE</dd></div>
              </dl>
            </aside>
          </div>
        </section>

        <section className="results-grid">
          <article className="trace-panel hud-panel">
            <CircuitCorner />
            <div className="panel-title"><TerminalSquare size={18} /><div><span>03 // LIVE REACT TRACE</span><h2>Agent execution telemetry</h2></div><div className={isRunning ? "live-badge active" : "live-badge"}>{isRunning ? "STREAMING" : "STANDBY"}</div></div>
            <div className="trace-feed">
              {!surfacedTrace.length && <div className="empty-trace"><TerminalSquare size={22} /><p>Awaiting research directive.</p><span>Each persisted agent event appears here as the analysis advances.</span></div>}
              {surfacedTrace.map(event => <div key={event.id} className={`trace-event ${event.kind}`}><span className="trace-seq">{String(event.sequence).padStart(2, "0")}</span><div><b>{event.label}</b><p>{event.detail}</p></div><span className="trace-kind">{event.kind}</span></div>)}
            </div>
          </article>

          <article className="scorecard-panel hud-panel">
            <CircuitCorner />
            <div className="panel-title"><Gauge size={18} /><div><span>04 // EVALUATION VECTOR</span><h2>Execution scorecard</h2></div></div>
            {output ? <><div className="score-grid">{scoreLabels.map(([label, key]) => <div key={key} className="score-row"><div><span>{label}</span><b>{output.scorecard[key]}</b></div><i><i style={{ width: `${output.scorecard[key]}%` }} /></i></div>)}</div><p className="score-basis">{output.scorecard.basis}</p></> : <div className="empty-card"><Gauge size={28} /><p>Metrics populate after a completed research run.</p></div>}
          </article>
        </section>

        <section className="report-section hud-panel">
          <CircuitCorner />
          <div className="panel-title"><FileText size={18} /><div><span>05 // SYNTHESIZED OUTPUT</span><h2>{output ? `${output.companyName} (${output.ticker})` : "Research report staging area"}</h2></div>{output?.reportUrl && <a className="download-button" href={output.reportUrl} target="_blank" rel="noreferrer"><Download size={16} /> DOWNLOAD PDF</a>}</div>
          {!hasResult && <div className="empty-report"><FileText size={34} /><p>Run a research directive to generate an evidence-backed financial report, XBRL statement table, and citation set.</p></div>}
          {output && <CompletedReportContent output={output} />}
        </section>

        <section className="downloads-section">
          <div className="section-heading"><div><p className="eyebrow"><span>06</span> ARTIFACT ARCHIVE</p><h2>Generated reports &amp; scorecards</h2></div><p className="archive-note">Persisted research artifacts remain linked to their execution metadata.</p></div>
          <div className="archive-list">
            {!historyQuery.data?.length && <div className="archive-empty">No persisted reports yet. Execute a research directive to build the archive.</div>}
            {historyQuery.data?.map(job => <button type="button" className="archive-row" key={job.id} onClick={() => { setActiveJobId(job.id); setVisibleTrace(0); window.history.replaceState(null, "", `?job=${encodeURIComponent(job.id)}#research-console`); }}><div className="archive-file"><FileText size={17} /><div><b>{job.companyName || job.ticker} / {job.ticker}</b><span>{job.status.toUpperCase()} · {new Date(job.createdAt).toLocaleString()}</span></div></div><div className="archive-actions">{job.reportUrl && <a href={job.reportUrl} target="_blank" rel="noreferrer" onClick={event => event.stopPropagation()}><Download size={15} /> PDF</a>}<span>{job.scorecard ? "OPEN REPORT" : "TRACE AVAILABLE"}</span></div></button>)}
          </div>
        </section>
      </main>
      <footer><span>QK RESEARCHER // PRIMARY-SOURCE FINANCIAL INTELLIGENCE</span><span>RESEARCH AND ANALYSIS ONLY — NOT PERSONALIZED FINANCIAL ADVICE.</span></footer>
    </div>
  );
}
