# QK Researcher

> **Evidence-first financial research from primary U.S. filings and clearly labelled international data routes.**

[![Live application](https://img.shields.io/badge/Live%20application-QK%20Researcher-00d9ff?style=flat-square)](https://qkfinresearc-fg3a9dt4.manus.space)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178c6?style=flat-square)](https://www.typescriptlang.org/)
[![License](https://img.shields.io/badge/License-MIT-f72b9b?style=flat-square)](https://opensource.org/license/mit)

QK Researcher is a full-stack research workspace for turning public-company disclosures into **cited financial evidence**, a concise AI synthesis, a live execution trace, a scorecard, and a downloadable PDF report. It keeps provider credentials on the server, labels each evidence route, and separates U.S. SEC filing evidence from provider-backed international metrics.

**Live application:** [qkfinresearc-fg3a9dt4.manus.space](https://qkfinresearc-fg3a9dt4.manus.space)  
**Repository:** [Quaid-khan/qk-researcher](https://github.com/Quaid-khan/qk-researcher)

---

## Why QK Researcher

Financial research is more useful when a conclusion can be traced to the evidence used to produce it. QK Researcher starts with issuer resolution, retrieves available financial facts, records the workflow stages, and then asks Gemini to synthesize only from the supplied evidence. The resulting report carries citations, source labels, a reporting currency, and a limitation statement instead of presenting unsupported assertions.

| Capability | What it delivers |
|---|---|
| **Issuer resolution** | Resolves U.S. issuers through the SEC directory and supports eligible exchange-qualified international listings. |
| **Evidence retrieval** | Uses SEC Company Facts / XBRL data for U.S. registrants; uses clearly marked provider-backed annual metrics for supported international routes. |
| **ReAct trace** | Shows entity resolution, retrieval, observations, synthesis, and failure events while a job runs. |
| **Cited report** | Produces a readable synthesis, evidence table, source links, research limitation statement, and PDF artifact. |
| **Durable archive** | Persists jobs, trace events, report data, scorecards, and PDF links; archived reports can be reopened. |
| **Secure boundary** | Keeps Gemini and SEC request credentials in the server environment, not in the browser. |

---

## Coverage at a glance

### United States: SEC EDGAR first

For U.S. SEC registrants, QK Researcher uses SEC EDGAR issuer data and Company Facts / XBRL evidence as its primary numerical route. The pipeline selects the most recent eligible annual or quarterly fact across compatible XBRL candidates, helping prevent an older taxonomy tag from hiding a newer compatible metric. SEC provides structured company facts through its public data APIs.[1]

Try: `MSFT`, `AAPL`, `NVDA`, or another U.S. SEC reporting issuer.

### International: source-labelled, exchange-aware routes

For a supported non-U.S. listing, QK Researcher records the **exchange**, **listing symbol**, **source route**, **reporting currency**, **period**, and **evidence provider** directly in the report. The validated HBL route resolves Habib Bank Limited through the Pakistan Stock Exchange, maps it to `HBL.KA`, and uses currency-labelled annual fundamentals while directing readers to issuer or exchange disclosures for verification.[2] [3]

Try: `HBL` or `HBL.KA`. Other exchange-qualified symbols can work when the configured provider exposes reliable coverage, for example `VOD.L`, `RELIANCE.NS`, or `RY.TO`.

> **Important:** QK Researcher does not claim universal coverage for every company in every country. International routes are availability-dependent and provider-backed figures must be verified against the issuer’s investor-relations disclosures or the relevant exchange disclosure system before relying on a material conclusion.

---

## What a research run produces

1. **Entity resolution** identifies the issuer and the evidence route.
2. **Financial evidence retrieval** collects revenue, net income, operating income, and operating cash flow when available.
3. **Source-aware synthesis** asks Gemini `gemini-3.6-flash` to write from the provided evidence only.
4. **Evaluation scorecard** records operational checks for factual accuracy, completeness, reasoning quality, conflict handling, session memory, and budget discipline.
5. **PDF artifact and archive entry** preserve the report for later review.

Every completed report displays the identity and provenance of the result:

| Report field | Example international value |
|---|---|
| Exchange | Pakistan Stock Exchange (PSX) |
| Listing | `HBL.KA` |
| Evidence route | `PSX:HBL.KA` |
| Currency | PKR |
| Evidence source | Pakistan Stock Exchange issuer profile / provider fundamentals |
| Limitation | Material facts require issuer or exchange disclosure verification |

---

## Architecture

```text
React dashboard
      │
      ▼
tRPC research procedures ──► issuer resolution ──► SEC EDGAR or supported global route
      │                               │
      │                               ├────────────► Gemini synthesis
      │                               │
      ▼                               ▼
MySQL job + trace store          cited report + scorecard
      │                               │
      └───────────────────────────────┴──────────► PDF artifact in object storage
```

| Layer | Role |
|---|---|
| **React 19 + Tailwind** | Cyberpunk dashboard, research console, live trace, report view, and artifact archive. |
| **Express + tRPC** | Validates input and keeps all financial-data and AI calls server-side. |
| **Drizzle + MySQL/TiDB** | Persists research jobs, trace events, report data, citations, financial rows, and scorecards. |
| **Object storage** | Holds generated PDF report artifacts rather than storing file bytes in the database. |
| **SEC EDGAR + global sources** | Supplies source-labelled financial evidence. |
| **Gemini** | Synthesizes a concise report from the retrieved evidence. |

---

## Security and evidence discipline

QK Researcher is designed so the browser receives **research output**, not credentials. `GEMINI_API_KEY` and `SEC_EDGAR_USER_AGENT` are accessed only by server-side code. The client sees readiness indicators, trace events, citations, and artifact links; it never receives secret values.

Gemini calls retry short-lived availability failures, including transient rate-limit and server errors. An empty provider response is also retried before the job is marked failed. This makes a valid evidence retrieval less likely to be discarded because of a momentary model response anomaly.

The scorecard is an **operational research-quality indicator**, not an investment rating. Reports include a source discipline statement and should be read alongside the cited filing, exchange, or issuer material.

---

## Quick start

### Prerequisites

Install Node.js 22+ and pnpm. You also need a MySQL-compatible database, a server-side Gemini API key, and an SEC-compliant user agent string.

```bash
git clone https://github.com/Quaid-khan/qk-researcher.git
cd qk-researcher
pnpm install
```

Create your local environment configuration. Do not commit this file.

```bash
DATABASE_URL=mysql://USER:PASSWORD@HOST:3306/DATABASE
GEMINI_API_KEY=your_server_side_gemini_key
SEC_EDGAR_USER_AGENT="Your Organization contact@example.com"
```

Apply the database schema and start the development server.

```bash
pnpm db:push
pnpm dev
```

The development application serves through the configured server entry point. Before opening a pull request or deploying a change, run:

```bash
pnpm test
pnpm check
pnpm build
```

---

## Project structure

```text
client/src/pages/Home.tsx      Dashboard, research console, report, archive
server/research.ts             Evidence retrieval, routing, Gemini synthesis, PDF creation
server/routers.ts              Public tRPC research procedures and job restoration
server/db.ts                   Research job and trace persistence helpers
drizzle/schema.ts              MySQL schema for jobs, traces, users, provenance
drizzle/                       Versioned schema migrations and snapshots
architecture.md                Production architecture and security boundary
international-sources.md       Verified HBL / PSX international evidence references
release-validation.md          End-to-end validation record
```

---

## Using the dashboard

Enter a ticker or supported exchange symbol, optionally add a research directive, and select **Run QK Researcher**. The trace viewer begins with issuer resolution and updates as the job progresses. Once complete, the synthesized output contains the narrative, structured evidence table, citations, scorecard, and PDF link.

To reopen an archived result, select its **Open report** row in the artifact archive. A report can also be opened directly with a job identifier in the URL:

```text
/?job=YOUR_JOB_ID#research-console
```

---

## Research-only disclaimer

QK Researcher is an information and research tool. It does **not** provide personalized investment, legal, tax, or financial advice. Do not treat a report, score, model synthesis, or historical financial metric as a recommendation to buy, sell, or hold any security. Verify material information using the cited primary disclosure, issuer investor-relations page, or relevant exchange disclosure system.

---

## References

[1]: https://www.sec.gov/search-filings/edgar-application-programming-interfaces "SEC EDGAR APIs"
[2]: https://dps.psx.com.pk/company/HBL "Pakistan Stock Exchange — HBL issuer profile"
[3]: https://www.hbl.com/investor-relations/annual-accounts "HBL investor relations annual accounts"
