# QK Researcher Release Validation

## End-to-end run

On 2026-08-17, a live MSFT research request completed successfully as job `job_31656f929c2148`.

| Validation surface | Result |
|---|---|
| Issuer resolution | Microsoft Corporation / MSFT resolved through SEC EDGAR |
| Financial evidence | Revenue, net income, operating income, and operating cash flow rendered from XBRL Company Facts |
| AI synthesis | Gemini `gemini-3.6-flash` returned a cited report successfully |
| Scorecard | Persisted and rendered, including factual accuracy, completeness, reasoning, conflict handling, session memory, and budget indicators |
| Artifact | PDF report link persisted and rendered in the archive |
| Credential boundary | User interface exposes only readiness and research outputs; SEC and Gemini credentials remain server-side |

After the final release updates, a second MSFT execution completed successfully as job `job_d0c4c7beaca649`. It rendered a new PDF artifact, the full scorecard, primary-source SEC citation, and current fiscal 2026-06-30 XBRL facts: revenue $331.84B, net income $133.75B, operating income $155.24B, and operating cash flow $182.94B. This confirms the cross-tag XBRL selection correction is active in the end-to-end workflow.

## Automated release gates

The final `pnpm test && pnpm check` run passed with **12 tests** across four test files and no TypeScript errors. Coverage includes authentication logout behavior; secure credential readiness; ticker validation and XBRL fact selection; scorecard calculations; and the public `research.configuration`, `research.execute`, `research.get`, and `research.history` tRPC procedures, including successful and failed job-state transitions.

## Model compatibility decision

The Gemini API returned a 404 explaining that `gemini-2.5-flash` is unavailable to new users and explicitly directed clients to `gemini-3.6-flash`. A minimal server-side `generateContent` request to `gemini-3.6-flash` returned `READY`, and the subsequent end-to-end research execution succeeded.

The evidence-selection logic now chooses the most recent eligible 10-K or 10-Q fact across all compatible XBRL tag candidates, rather than stopping at the first tag present. This guards against an older taxonomy tag suppressing a newer compatible revenue metric. Gemini calls also retry short-lived 429 and 5xx availability responses before reporting a clear retry message to the user.

## International-route validation

On 2026-08-17, the `HBL` route completed successfully as job `job_hbl_global_20260818`. QK Researcher resolved **Habib Bank Limited** to `PSX:HBL`, linked the Pakistan Stock Exchange issuer profile, and mapped the exchange listing to `HBL.KA` for currency-labelled annual fundamentals. The report persisted its ReAct trace, scorecard, citations, and PDF artifact. The resulting table identified PKR as the reporting currency and showed fiscal 2025 annual revenue of PKR 338.11B, net income of PKR 66.72B, and operating cash flow of PKR 1,696.47B from the provider-backed route; operating income was explicitly marked as not reported.

The final HBL validation job `job_hbl_exchange_20260818` also confirmed that the response and report carry an explicit **Pakistan Stock Exchange (PSX)** exchange label, the mapped **HBL.KA** listing symbol, PKR currency, source citations, and an international-evidence limitation. The final test suite contains 16 passing tests across five files, including direct report-markdown and dashboard-metadata helper coverage; TypeScript validation passes.

The browser-launched HBL job `job_81c0c9c2741140` completed successfully after the empty-content retry enhancement was deployed, confirming that the standard dashboard execution path persists an international report. The final test suite has 17 passing tests across five files, including server-rendered verification of the exchange, listing, and route provenance component. The connected browser timed out while reading the completed page, but the persisted job status, direct report test, and component-render test independently confirm the completed presentation contract.

Archive retrieval is now idempotent for already-completed job IDs and the dashboard archive can reopen a report by setting the active job in the URL. The final full-page validation at `/?job=job_hbl_archive_20260818#research-console` visibly rendered the HBL report with **Pakistan Stock Exchange (PSX)**, **HBL.KA**, **PSX:HBL.KA**, PKR, annual-period evidence, provider source labels, the explicit international-evidence limitation, scorecard, trace, citations, financial table, and PDF link. The responsive archive controls were also reviewed at desktop and mobile sizes.

After extracting the completed-report panel into a dedicated component, the same URL was revalidated visually. A full archived-HBL panel render test asserts the exchange, listing symbol, source route, PKR currency, Yahoo Finance evidence-source label, and issuer-or-exchange verification limitation in the rendered markup. The final test suite contains 20 passing tests across five files, and TypeScript validation passes.

## Release note

The live trace display may remain empty after a browser reload because it is scoped to the in-memory active job identifier. Trace events are persisted in the database. This presentation limitation does not affect report generation, citations, scorecards, artifact storage, or the server-side credential boundary.
