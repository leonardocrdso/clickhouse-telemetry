# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Seat Analyst: a Next.js chat over the team's AI usage telemetry (Claude Code and LAD Code) stored in the internal ClickHouse. The agent (AI SDK + Anthropic API) answers who uses AI little, whose seat can be cut or downgraded from premium to standard, hours spent and estimated cost/tokens, with generative UI: each tool result renders as a React chart or table, and clicking drills down without the LLM. Runs only on the internal network (no auth beyond the same-origin check). The privacy boundary: the model sees people only as aliases (`u-xxxxxxxx`); the browser shows e-mails. `README.md` (pt-BR) has setup and the privacy model.

## Commands

Node 26 is required (`.nvmrc`); it runs the TypeScript scripts and tests natively, no build step. `uv`/`uvx` must be on `PATH` (the app spawns the ClickHouse MCP server with `uvx mcp-clickhouse`).

```bash
npm ci                    # exact lockfile versions
npm run dev               # http://localhost:3000
npm run build             # next build
npm test                  # check-db preflight, then all tests/*.test.ts (no LLM)
npm run check-db          # connects and checks the 5 telemetry tables
npm run typecheck         # tsc --noEmit
npm run lint              # oxlint + oxfmt --check   (lint:fix to apply)
```

Single test file / single test:

```bash
node --env-file .env --test tests/seats.test.ts
node --env-file .env --test --test-name-pattern "rank_by" tests/tools.test.ts
```

`*.e2e.test.ts` hit the real ClickHouse (needs `.env` and the internal network); the others are pure unit tests. Outside the internal network, `check-db` fails with a clear message.

## Configuration

- Secrets only in `.env`, validated all at once by `lib/env.ts` (`getEnv()` is lazy — importing never throws): `ANTHROPIC_API_KEY`, `ANTHROPIC_BASE_URL` (LiteLLM proxy, optional), `CLICKHOUSE_URL`, `CLICKHOUSE_USER`, `CLICKHOUSE_PASSWORD`, `PSEUDONYM_SECRET`. Changing `PSEUDONYM_SECRET` changes every alias (old threads stop revealing e-mails).
- Everything non-secret is in `config.ts`: model list, agent step/SQL-failure limits, ClickHouse database/timeouts/time zone (BRT), usage window and seat thresholds (`lowUsageHours`, `premiumMinHours`, `premiumMinCostUsd`), seat prices (`null` hides the savings column), query caps, privacy `blockedKeys`, MCP command.

## Architecture

Request flow:

```
/api/chat (app/api/chat/route.ts) ─ sanitizes user messages and clicks, streamText with tools from lib/tools/index.ts
  ├─ rank_by · trend_over_time · compare_scatter · show_user · seat_review ─▶ lib/queries/* (fixed SQL on metrics_daily, @clickhouse/client)
  ├─ describe_schema ─▶ system.columns + docs in lib/queries/schema.ts
  ├─ run_query ─▶ ClickHouse MCP over stdio (LLM-written SQL, self-correcting, capped by maxSqlFailures)
  └─ suggest_next_steps ─▶ always last; its presence stops the loop (lib/agent/stop-conditions.ts)
UI: components/tools/toolkit.tsx maps each tool NAME to its React component
/api/drilldown ─▶ lib/queries/users.ts directly (no LLM), validated by lib/drilldown/schema.ts ({kind:"users",filters} | {kind:"user",user})
/api/people ─▶ { alias: e-mail } so the UI reveals e-mails on screen
```

Cross-file contracts to keep in sync:

- **Privacy boundary.** Everything that enters the model goes through `forModel` (`lib/privacy/for-model.ts`): e-mails become aliases, forbidden fields (`workspace.host_paths`, `error`) and user paths are dropped. Each tool's `toModelOutput` returns a sanitized summary; `execute` returns real e-mails for the UI. Aliases are `u-` + 8 hex of an HMAC with `PSEUDONYM_SECRET` (`lib/privacy/aliases.ts`); alias to e-mail in tool inputs and SQL is resolved server-side (`lib/tools/people.ts`). The UI reveals aliases with `revealAliases` (`lib/privacy/reveal.ts`) through `components/people/use-people.ts`.
- **Tool name ↔ component.** The key in `createTools()` (`lib/tools/index.ts`) must match the key in `toolkit` (`components/tools/toolkit.tsx`). Output types shared by both sides are in `lib/tools/outputs.ts`.
- **Each tool has three layers:** zod input schema (closed enums = what the model may ask for; error messages let it self-correct), `execute` (calls `lib/queries`, forwards `abortSignal`, returns all rows for the UI), and `toModelOutput` (returns only a sanitized summary via `lib/tools/model-output.ts`).
- **Presentation hints never fail a call.** Out-of-range limits are clamped/fallen-back (`lib/tools/lenient.ts`, `.catch` in zod) rather than rejected.
- **Free-SQL drill-down.** `run_query` asks the model for `chart.drilldown` (x column + filters used); `components/tools/sql/chart-spec.ts` (`drilldownFor`, `requestFor`) converts a click into `/api/drilldown` filters.
- **UI context.** Drill-downs the user opened are sent with the next chat message (`components/tools/drilldown/ui-context.ts`) and filtered server-side by `recentClicks` (`lib/agent/ui-context.ts`) into the system prompt (`prompts/v1/system.ts`, a JSON object; locale picks the answer language).
- **Metrics catalog.** `lib/queries/catalog.ts` defines metrics and dimensions over `metrics_daily` (always `sum()` + `GROUP BY`). Hours come only from `claude_code.active_time.total`; use of AI also counts `lad_code.prompt.count`. Seat classification is pure logic in `lib/seats.ts`.
- **Time.** `metrics_daily.day` is already a BRT day; daily charts say so. `ts` columns in free SQL need `toTimeZone(ts, 'America/Sao_Paulo')`.
- **Cost is an estimate** (API list price), never an invoice; labels say "estimado".
- **i18n.** UI strings in `lib/i18n/{pt-BR,en,es}.ts` (pt-BR default); add keys to all three.

Data layer: the app only reads the existing telemetry tables (`metrics`, `metrics_daily`, `events`, `spans`, `user_first_seen`); there is no schema setup or ingestion here. `metrics_daily` is a `SummingMergeTree`: always query it with `sum()` + `GROUP BY`. The app and the MCP use the user from `.env` (read access); `max_execution_time` is set on the app client.

## Conventions

- Server-side code (`lib/`, `scripts/`, `tests/`, `app/api/`, `config.ts`, `prompts/`) uses **relative imports with explicit `.ts` extensions** so Node can run it natively; the `@/` alias is used only in UI code (`app/*.tsx`, `components/`).
- `erasableSyntaxOnly` is on: no TS enums, namespaces or parameter properties.
- Tests use `node:test` + `node:assert/strict`; tools are tested by calling `execute`/`toModelOutput` directly, and `run_query` with a fake MCP tool.
- Formatting: oxfmt (double quotes, trailing commas, 80 cols, Tailwind class sorting).

## LAD — Architectural Decision Layer

LAD tools (MCP `lad-mcp`) are available in this project. Use the one that fits the task — none of them is required for every interaction.

### Active Modules

| Module | What it does | When to use |
|--------|-------------|-------------|
| **Trace Memory** | Maps IO boundaries (routes, jobs, commands) in `.lad/traces/` | Investigating flows, before/after modifying code |
| **Standards** | Pragmatic quality standards, specialist agents, code review | Before/during/after editing code |
| **PM Skills** | Product management skills: discovery, planning, workshops, execution artifacts | Product planning, writing PRDs, user stories, discovery, strategy, roadmaps |
| **Tech Skills** | Technical architecture skills: system design, decomposition, ADRs, security modeling, migration planning | System design, architecture decisions, ADRs, RFCs, security modeling, legacy migration, tech debt |
| **UIUX Design** | UI/UX design intelligence: styles, color palettes, typography, UX guidelines, framework-specific best practices | UI design, color palettes, typography, UX guidelines, design system generation, framework UI patterns |
| **Claude Code UI** | Bidirectional integration between Claude Code and Live Code UI — notifications, dynamic menus, panels, project status | When sending notifications, creating dynamic UI elements, or checking project LAD status in Live Code UI |
| **Artifact Generator** | Generate a self-contained HTML artifact (index.html) from a spec under `.lad/specs/features/<slug>/` | When stakeholders need a single-file, offline-capable visual summary of a spec |
| **Documents to Markdown** | Convert DOCX/XLSX/PPTX/PDF documents to clean Markdown via the `convert_document` tool | When reading Office binaries (DOCX/XLSX/PPTX) or PDF as Markdown — formats the native Read does not cover |
| **Orchestrator** | PROACTIVE context engine: automatically chains PM, Tech, UIUX, Standards, Trace to generate implementation-ready context before coding | ALWAYS before writing code for new features/projects. Detects intent automatically: create/build/develop → product-to-code, new feature → feature-dev, design → design-first, refactor → modernize |

### When each tool helps

- **New feature:** with the LAD plugin installed, follow its spec pipeline (`/lad-feature` → plan → build). For a greenfield product initiative without a spec, `orch_execute`/`orch_start` (product-to-code, feature-dev, design-first, modernize) generates context before coding. If a PRD or spec exists in the project, use it as input.
- **Modifying existing code:** `trace_list` and `std_check_impact` show mapped flows and blast radius, most useful when the area is unfamiliar. When a trace exists for the flow, read it before reopening the source.
- **Writing code:** `std_review` on the changed files checks the standards; the project's own conventions and the `clean-code` skill win over any generic rule. If IO boundaries changed, update the traces (`trace_update`).
- **Design/UX:** `uiux_generate` (design system), `uiux_search_stack` (framework rules), `uiux_check_rules` (compliance).
- **Architecture:** `tech_run_command({ name: "design-system" })` for the full workflow; `tech_skill` for a specific skill.
- **One-off:** design question → `uiux_search`; one file → `std_review`; user story → `pm_skill({ name: "user-story" })`.

For detailed tool reference, see `LAD.md`.
