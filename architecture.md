# QK Researcher Production Architecture

## Deployment Boundary

QK Researcher runs as a managed full-stack TypeScript application. The public React client communicates only with server-side tRPC procedures. The managed server owns all outbound calls to SEC EDGAR and Gemini, so `GEMINI_API_KEY` and `SEC_EDGAR_USER_AGENT` are never bundled into the browser application or returned in API responses.

| Layer | Responsibility | Persistence / security boundary |
|---|---|---|
| React client | Ticker/task input, live trace polling, report rendering, artifact links | Receives only sanitized research output and generated file URLs |
| tRPC server | Validates input, resolves SEC entities, retrieves XBRL facts, calls Gemini, records trace steps | Reads secrets only from server environment |
| MySQL | Stores research jobs, event trace, report summary, citations, financial data, and scorecard | Durable job and session metadata |
| S3-compatible storage | Stores generated PDF report artifacts | Database stores only generated artifact URL / metadata |
| SEC EDGAR + Gemini | Primary financial source and synthesis model | Called from the server through outbound HTTPS |

## Research Execution

The client assigns a non-sensitive job ID and begins a tRPC mutation. While that request remains active, the client polls the `research.get` procedure for persisted trace events. The server inserts each ReAct-stage event in order: entity resolution, SEC retrieval, XBRL observation, Gemini synthesis, and report finalization. This gives the UI incremental trace updates while keeping execution request-scoped for managed Autoscale hosting.

## ChromaDB Compatibility

ChromaDB is designed as the vector-memory interface, but a filesystem-resident ChromaDB instance is not reliable on stateless Autoscale storage. The production baseline therefore persists session-memory metadata, trace events, and reports in MySQL/S3. A dedicated Python/ChromaDB service can be connected later through a server-only `PYTHON_AGENT_URL` secret when a persistent runtime is provisioned; it must not be exposed to the browser. The current website remains functional without an always-on Python process.

## Financial-Research Safety

Each report uses SEC EDGAR Company Facts as the primary numerical source and labels execution scores as operational indicators rather than investment ratings. Reports include a research-only disclaimer and source links so a reader can verify cited primary disclosures.

## Validation Note

The public dashboard renders with both server-only readiness indicators enabled after credential validation. The first MSFT execution exposed a database-driver incompatibility with generated `DEFAULT` placeholders when inserting nullable job fields. QK Researcher now explicitly initializes nullable persistence columns before job creation; unit and type checks passed after the correction. A live Gemini probe confirmed that `gemini-2.5-flash` is unavailable to new users despite appearing in the model list. QK Researcher therefore uses `gemini-3.6-flash`, the model explicitly returned by the API as the supported replacement for this key.

## International Issuer Routing

SEC EDGAR remains the primary evidence route for U.S. issuers. When an input cannot be resolved through the SEC directory, QK Researcher first checks a supported Pakistan Stock Exchange issuer route, including a direct `HBL` resolution to Habib Bank Limited. It then retrieves annual, currency-labelled statement metrics for the mapped exchange listing (`HBL.KA`) through a provider-backed international fundamentals route. Other exchange-qualified symbols, such as `VOD.L`, `RELIANCE.NS`, and `RY.TO`, can use the same international listing path when the provider exposes coverage.

International provider metrics are visibly labelled with their currency and source, and the report states that material facts should be verified against issuer or exchange disclosures. This is deliberately not described as universal coverage: no single free public source provides complete, equally reliable filings and fundamentals for every company in every jurisdiction.
