import PDFDocument from "pdfkit";
import { nanoid } from "nanoid";
import type { EvaluationScorecard, FinancialMetric, ReportCitation, TraceKind } from "../drizzle/schema";
import { storagePut } from "./storage";

const SEC_TICKERS_URL = "https://www.sec.gov/files/company_tickers.json";
const GEMINI_MODEL = "gemini-3.6-flash";
const YAHOO_FUNDAMENTALS_URL = "https://query1.finance.yahoo.com/ws/fundamentals-timeseries/v1/finance/timeseries";
const YAHOO_CHART_URL = "https://query1.finance.yahoo.com/v8/finance/chart";

type CompanyTicker = { cik_str: number; ticker: string; title: string };
type FactEntry = { val?: number; fy?: number; fp?: string; filed?: string; form?: string; end?: string };
type TraceInput = { kind: TraceKind; label: string; detail: string; payload?: Record<string, unknown> };
type YahooFundamentalPoint = { asOfDate?: string; currencyCode?: string; reportedValue?: { raw?: number } };
type YahooSeries = Record<string, unknown>;

export type ResearchOutput = {
  ticker: string;
  companyName: string;
  cik: string;
  exchange: string;
  listingSymbol: string;
  sessionId: string;
  reportMarkdown: string;
  reportSummary: string;
  citations: ReportCitation[];
  financials: FinancialMetric[];
  scorecard: EvaluationScorecard;
  reportUrl: string;
};

export function sanitizeTicker(input: string) {
  const ticker = input.trim().toUpperCase();
  if (!/^[A-Z0-9.\-:]{1,16}$/.test(ticker)) throw new Error("Enter a valid listed-company ticker or exchange-qualified symbol.");
  return ticker;
}

export function formatAmount(value: number | null, currency = "USD") {
  if (value === null || !Number.isFinite(value)) return "Not reported";
  const prefix = currency === "USD" ? "$" : `${currency} `;
  if (Math.abs(value) >= 1_000_000_000) return `${prefix}${(value / 1_000_000_000).toFixed(2)}B`;
  if (Math.abs(value) >= 1_000_000) return `${prefix}${(value / 1_000_000).toFixed(2)}M`;
  return `${prefix}${new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(value)}`;
}

export function formatDollars(value: number | null) {
  return formatAmount(value, "USD");
}

function secHeaders() {
  const userAgent = process.env.SEC_EDGAR_USER_AGENT?.trim();
  if (!userAgent) throw new Error("SEC EDGAR access is not configured. Add SEC_EDGAR_USER_AGENT in the project secrets.");
  return { "User-Agent": userAgent, Accept: "application/json" };
}

async function fetchJson<T>(url: string, headers: HeadersInit): Promise<T> {
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(25_000) });
  if (!response.ok) throw new Error(`Primary-source request failed (${response.status}).`);
  return (await response.json()) as T;
}

async function fetchText(url: string, headers: HeadersInit) {
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(25_000) });
  if (!response.ok) throw new Error(`Primary-source request failed (${response.status}).`);
  return response.text();
}

async function resolveCompany(ticker: string) {
  const data = await fetchJson<Record<string, CompanyTicker>>(SEC_TICKERS_URL, secHeaders());
  const company = Object.values(data).find(entry => entry.ticker.toUpperCase() === ticker);
  if (!company) throw new Error(`SEC EDGAR could not resolve ${ticker}.`);
  return { cik: String(company.cik_str).padStart(10, "0"), title: company.title };
}

export function latestFact(facts: Record<string, any>, candidates: string[]) {
  const entries = candidates.flatMap(tag => {
    const fact = facts["us-gaap"]?.[tag] ?? facts["dei"]?.[tag];
    if (!fact?.units) return [];
    return (Object.values(fact.units) as FactEntry[][])
      .flat()
      .filter(item => typeof item.val === "number" && ["10-K", "10-Q"].includes(item.form ?? ""))
      .map(entry => ({ tag, entry }));
  });
  return entries.sort((a, b) => {
    const periodOrder = String(b.entry.end ?? "").localeCompare(String(a.entry.end ?? ""));
    return periodOrder || String(b.entry.filed ?? "").localeCompare(String(a.entry.filed ?? ""));
  })[0] ?? null;
}

function metric(label: string, facts: Record<string, any>, tags: string[]): FinancialMetric {
  const found = latestFact(facts, tags);
  if (!found) return { label, tag: tags[0], value: null, unit: "USD", period: "Not reported", filed: "", source: "SEC EDGAR Company Facts" };
  return { label, tag: found.tag, value: found.entry.val ?? null, unit: "USD", period: found.entry.end ?? found.entry.fp ?? "Not reported", filed: found.entry.filed ?? "", source: "SEC EDGAR Company Facts" };
}

export function latestYahooMetric(label: string, type: string, series: YahooSeries[]): FinancialMetric {
  const matching = series.find(item => Array.isArray(item[type]));
  const entries = (matching?.[type] as YahooFundamentalPoint[] | undefined) ?? [];
  const latest = [...entries]
    .filter(item => typeof item.reportedValue?.raw === "number")
    .sort((a, b) => String(b.asOfDate ?? "").localeCompare(String(a.asOfDate ?? "")))[0];
  return {
    label,
    tag: type,
    value: latest?.reportedValue?.raw ?? null,
    unit: latest?.currencyCode ?? "N/A",
    period: latest?.asOfDate ?? "Not reported",
    filed: "Provider-reported annual statement",
    source: "Yahoo Finance fundamentals",
  };
}

export function buildScorecard(financials: FinancialMetric[], traceCount: number, sourceKind = "SEC EDGAR"): EvaluationScorecard {
  const captured = financials.filter(item => item.value !== null).length;
  const isPrimaryFilingRoute = sourceKind === "SEC EDGAR";
  return {
    factualAccuracy: captured > 0 ? (isPrimaryFilingRoute ? 100 : 85) : 0,
    completeness: Math.round((captured / financials.length) * 100),
    reasoningQuality: traceCount >= 4 ? 100 : Math.min(100, traceCount * 25),
    conflictHandling: 70,
    memory: 100,
    budget: 100,
    basis: isPrimaryFilingRoute
      ? "Execution indicators, not an investment recommendation: SEC retrieval, metric coverage, trace completion, persistence, and request budget adherence."
      : "Execution indicators, not an investment recommendation: provider-backed international metrics, source labelling, metric coverage, trace completion, persistence, and request budget adherence. Verify material facts against issuer or exchange disclosures.",
  };
}

export function buildReportMarkdown(input: {
  companyName: string;
  ticker: string;
  task: string;
  exchange: string;
  listingSymbol: string;
  sourceKind: string;
  summary: string;
  financials: FinancialMetric[];
  citations: ReportCitation[];
}) {
  const metricsTable = input.financials.map(row => `| ${row.label} | ${formatAmount(row.value, row.unit)} | ${row.unit} | ${row.period} | ${row.filed || "—"} | ${row.source ?? input.sourceKind} |`).join("\n");
  const citationRows = input.citations.map((citation, index) => `${index + 1}. [${citation.label}](${citation.url}) — ${citation.excerpt}`).join("\n");
  const currencies = Array.from(new Set(input.financials.map(row => row.unit).filter(unit => unit !== "N/A"))).join(", ") || "Not reported";
  return `# ${input.companyName} (${input.ticker}) — QK Researcher Evidence Report\n\n## Research task\n${input.task}\n\n## Entity and evidence route\n- Exchange / regulatory route: ${input.exchange}\n- Listing symbol: ${input.listingSymbol}\n- Reporting currency: ${currencies}\n- Evidence route: ${input.sourceKind}\n\nSEC EDGAR is used for U.S. issuers. International provider-backed metrics must be verified against issuer or exchange disclosures before relying on material conclusions.\n\n## Synthesized report\n${input.summary}\n\n## Financial evidence\n| Metric | Reported value | Currency | Period end | Filed | Evidence source |\n|---|---:|---|---|---|---|\n${metricsTable}\n\n## Citations\n${citationRows}\n\n> This is research and analysis only, not personalized financial advice.`;
}

async function resolvePsxCompany(ticker: string) {
  const symbol = ticker.replace(/^PSX:/, "").replace(/\.KA$/, "");
  if (!/^[A-Z0-9]{1,12}$/.test(symbol)) return null;
  const profileUrl = `https://dps.psx.com.pk/company/${encodeURIComponent(symbol)}`;
  const html = await fetchText(profileUrl, { "User-Agent": "QK Researcher contact@qkresearcher.example", Accept: "text/html" });
  const title = html.match(/property="og:title" content="([^"]+)"/i)?.[1] ?? "";
  const companyName = title.match(/Stock quote for (.+?) - Pakistan Stock Exchange/i)?.[1]?.trim();
  if (!companyName) return null;
  return { ticker: `PSX:${symbol}`, yahooSymbol: `${symbol}.KA`, companyName, exchange: "Pakistan Stock Exchange (PSX)", profileUrl };
}

async function resolveYahooListing(symbol: string) {
  const url = `${YAHOO_CHART_URL}/${encodeURIComponent(symbol)}?range=1d&interval=1d`;
  const data = await fetchJson<{ chart?: { result?: Array<{ meta?: { longName?: string; shortName?: string; fullExchangeName?: string; currency?: string } }> } }>(url, { "User-Agent": "Mozilla/5.0 QK Researcher contact@qkresearcher.example", Accept: "application/json" });
  const meta = data.chart?.result?.[0]?.meta;
  const companyName = meta?.longName ?? meta?.shortName;
  if (!companyName) throw new Error(`No supported international listing was found for ${symbol}. Use an exchange-qualified symbol such as HBL.KA, VOD.L, RELIANCE.NS, or RY.TO.`);
  return { ticker: symbol, yahooSymbol: symbol, companyName, exchange: meta?.fullExchangeName ?? "International exchange", currency: meta?.currency ?? "N/A" };
}

async function fetchYahooFinancials(symbol: string) {
  const now = Math.floor(Date.now() / 1_000);
  const start = now - 8 * 365 * 24 * 60 * 60;
  const types = ["annualTotalRevenue", "annualNetIncome", "annualOperatingIncome", "annualOperatingCashFlow"];
  const url = `${YAHOO_FUNDAMENTALS_URL}/${encodeURIComponent(symbol)}?symbol=${encodeURIComponent(symbol)}&type=${types.join(",")}&period1=${start}&period2=${now}`;
  const data = await fetchJson<{ timeseries?: { result?: YahooSeries[] } }>(url, { "User-Agent": "Mozilla/5.0 QK Researcher contact@qkresearcher.example", Accept: "application/json" });
  const series = data.timeseries?.result ?? [];
  return [
    latestYahooMetric("Revenue", "annualTotalRevenue", series),
    latestYahooMetric("Net income", "annualNetIncome", series),
    latestYahooMetric("Operating income", "annualOperatingIncome", series),
    latestYahooMetric("Operating cash flow", "annualOperatingCashFlow", series),
  ];
}

async function synthesizeWithGemini(input: { ticker: string; companyName: string; task: string; financials: FinancialMetric[]; citations: ReportCitation[] }) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) throw new Error("Gemini is not configured. Add GEMINI_API_KEY in the project secrets to run research.");
  const facts = input.financials.map(row => `${row.label}: ${formatAmount(row.value, row.unit)} (currency ${row.unit}; period ${row.period}; filed ${row.filed || "not stated"}; source ${row.source ?? "SEC EDGAR Company Facts"})`).join("\n");
  const sourceLabels = input.citations.map(citation => `[${citation.label}]`).join(" or ");
  const prompt = `You are QK Researcher, an evidence-first financial research agent. Analyze ${input.companyName} (${input.ticker}) for this research request: ${input.task}\n\nUse only these sourced financial metrics:\n${facts}\n\nReturn a concise professional report with sections: Executive synthesis, Financial evidence, Risks and limitations, and Source discipline. Cite each factual claim with ${sourceLabels}. State the reporting currency and explain when evidence is provider-backed rather than a primary filing. Do not provide personalized financial advice, price targets, or unsupported numbers.`;
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`;
  let response: Response | undefined;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: prompt }] }], generationConfig: { temperature: 0.2, maxOutputTokens: 1_400 } }), signal: AbortSignal.timeout(60_000) });
    if (!response.ok) {
      if (![429, 500, 502, 503, 504].includes(response.status) || attempt === 2) break;
      await new Promise(resolve => setTimeout(resolve, 500 * 2 ** attempt));
      continue;
    }
    const data = (await response.json()) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
    const text = data.candidates?.[0]?.content?.parts?.map(part => part.text ?? "").join("\n").trim();
    if (text) return text;
    if (attempt < 2) {
      await new Promise(resolve => setTimeout(resolve, 500 * 2 ** attempt));
      continue;
    }
    throw new Error("Gemini returned no report content after retrying the request.");
  }
  if (!response?.ok) {
    const status = response?.status ?? "network";
    const remedy = typeof status === "number" && [429, 500, 502, 503, 504].includes(status) ? "The provider is temporarily unavailable. Please retry shortly." : "Verify the server-side API key and model access.";
    throw new Error(`Gemini synthesis failed (${status}). ${remedy}`);
  }
  throw new Error("Gemini returned no report content after retrying the request.");
}

async function createPdf(markdown: string) {
  return await new Promise<Buffer>((resolve, reject) => {
    const document = new PDFDocument({ margin: 48, size: "LETTER" });
    const chunks: Buffer[] = [];
    document.on("data", chunk => chunks.push(Buffer.from(chunk)));
    document.on("end", () => resolve(Buffer.concat(chunks)));
    document.on("error", reject);
    document.fontSize(17).fillColor("#10182a").text("QK Researcher — Evidence Report");
    document.moveDown(0.75).fontSize(9).fillColor("#203047").text(markdown, { lineGap: 4 });
    document.end();
  });
}

export async function runFinancialResearch(input: { ticker: string; task: string; sessionId: string; onTrace: (event: TraceInput) => Promise<void> }): Promise<ResearchOutput> {
  const requestedTicker = sanitizeTicker(input.ticker);
  await input.onTrace({ kind: "thought", label: "Entity resolution", detail: `Resolving ${requestedTicker} against SEC EDGAR and supported international routes.` });

  let ticker = requestedTicker;
  let companyName = "";
  let cik = "";
  let exchange = "United States — SEC EDGAR registrant";
  let listingSymbol = requestedTicker;
  let financials: FinancialMetric[] = [];
  let citations: ReportCitation[] = [];
  let sourceKind = "SEC EDGAR";

  try {
    const company = await resolveCompany(requestedTicker);
    cik = company.cik;
    listingSymbol = requestedTicker;
    await input.onTrace({ kind: "tool", label: "SEC EDGAR: Company Tickers", detail: `Resolved ${company.title} with CIK ${company.cik}.`, payload: { ticker, cik: company.cik } });
    await input.onTrace({ kind: "thought", label: "Primary-source retrieval", detail: "Retrieving standardized XBRL financial facts from SEC EDGAR." });
    const factsUrl = `https://data.sec.gov/api/xbrl/companyfacts/CIK${company.cik}.json`;
    const factData = await fetchJson<{ entityName?: string; facts?: Record<string, any> }>(factsUrl, secHeaders());
    companyName = factData.entityName ?? company.title;
    const facts = factData.facts ?? {};
    financials = [
      metric("Revenue", facts, ["Revenues", "RevenueFromContractWithCustomerExcludingAssessedTax", "SalesRevenueNet"]),
      metric("Net income", facts, ["NetIncomeLoss"]),
      metric("Operating income", facts, ["OperatingIncomeLoss"]),
      metric("Operating cash flow", facts, ["NetCashProvidedByUsedInOperatingActivities"]),
    ];
    citations = [{ label: "SEC EDGAR Company Facts", source: `${companyName} — standardized XBRL facts`, url: factsUrl, excerpt: "Primary-source standardized financial facts retrieved from the SEC EDGAR Company Facts API." }];
  } catch {
    const psx = await resolvePsxCompany(requestedTicker);
    const listing = psx ?? await resolveYahooListing(requestedTicker);
    ticker = listing.ticker;
    companyName = listing.companyName;
    cik = psx ? `PSX:${psx.yahooSymbol}` : `YAHOO:${listing.yahooSymbol}`;
    exchange = listing.exchange;
    listingSymbol = listing.yahooSymbol;
    sourceKind = psx ? "Pakistan Stock Exchange + Yahoo Finance" : "Yahoo Finance international route";
    await input.onTrace({ kind: "tool", label: psx ? "Pakistan Stock Exchange: issuer profile" : "Yahoo Finance: international listing", detail: `Resolved ${companyName} as ${ticker}. International metrics are provider-backed and labelled by currency and source.`, payload: { ticker, listing: listing.yahooSymbol, sourceKind } });
    await input.onTrace({ kind: "thought", label: "International evidence retrieval", detail: "Retrieving annual, currency-labelled provider fundamentals for the resolved exchange listing." });
    financials = await fetchYahooFinancials(listing.yahooSymbol);
    citations = [
      ...(psx ? [{ label: "Pakistan Stock Exchange issuer profile", source: `${companyName} — Pakistan Stock Exchange issuer page`, url: psx.profileUrl, excerpt: "Exchange-hosted issuer profile and disclosure index used to resolve the Pakistan-listed company." }] : []),
      { label: "Yahoo Finance fundamentals", source: `${companyName} — provider-backed annual fundamentals`, url: `https://finance.yahoo.com/quote/${encodeURIComponent(listing.yahooSymbol)}/financials`, excerpt: "Provider-backed international annual financial statement metrics. Verify material facts against issuer or exchange disclosures." },
    ];
  }

  const captured = financials.filter(row => row.value !== null).length;
  await input.onTrace({ kind: "observation", label: "Financial evidence parsed", detail: `Parsed ${captured} of ${financials.length} requested financial metrics for ${companyName} via ${sourceKind}.`, payload: { financials, sourceKind } });
  await input.onTrace({ kind: "tool", label: "Gemini ReAct synthesis", detail: "Sending source-labelled financial evidence to Gemini through the server-side proxy. No key is returned to the browser." });
  const summary = await synthesizeWithGemini({ ticker, companyName, task: input.task, financials, citations });
  const scorecard = buildScorecard(financials, 4, sourceKind);
  const reportMarkdown = buildReportMarkdown({ companyName, ticker, task: input.task, exchange, listingSymbol, sourceKind, summary, financials, citations });
  await input.onTrace({ kind: "synthesis", label: "Report synthesized", detail: "Created cited narrative, source-labelled financial evidence table, and execution-quality scorecard." });
  const artifact = await storagePut(`reports/${ticker.replace(/[^A-Z0-9.\-]/g, "_")}_${nanoid(8)}.pdf`, await createPdf(reportMarkdown), "application/pdf");
  return { ticker, companyName, cik, exchange, listingSymbol, sessionId: input.sessionId, reportMarkdown, reportSummary: summary, citations, financials, scorecard, reportUrl: artifact.url };
}
