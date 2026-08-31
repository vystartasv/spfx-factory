# SPFx Factory MVP Implementation Plan

> **For Hermes:** Implement this plan with Codex. Do not create a hosted service, browser automation, PR automation, or tenant integration.

**Goal:** Build a local CLI that turns a strict JSON SPFx requirement into an official scaffold, bounded Codex handoff, and deterministic verification report.

**Architecture:** TypeScript CLI using Node 22 built-ins. The factory validates a JSON spec, invokes the installed official `spfx` CLI for scaffolding, writes a bounded task file, optionally invokes Codex, then verifies the generated project. No LLM API SDK, no secrets, no network code in the factory itself.

**Tech Stack:** TypeScript, Node.js 22, built-in `node:fs`, `node:path`, `node:child_process`; Jest or Node test runner; no runtime dependencies unless strictly necessary.

---

## Scope

### In

- `spfx-factory validate --spec <file>`: strict validation with actionable errors.
- `spfx-factory generate --spec <file> --output <dir> [--execute]`.
- Official scaffold invocation: `spfx create --template webpart-react --library-name ... --component-name ... --target-dir ... --spfx-version ... --package-manager none`.
- Deterministic task generation from validated requirements, including structured UI/data/acceptance fields and explicit production source, tests, README work, package scripts, exact local verification commands, zero-warning requirements, production-helper tests, practical component tests, and strict compatibility with the scaffold's existing TypeScript/lib target.
- Optional Codex invocation only when `--execute` is present; this is an explicit isolated local execution mode using `codex exec -m gpt-5.6-luna --skip-git-repo-check --dangerously-bypass-approvals-and-sandbox --ignore-user-config --ignore-rules --ephemeral` with the task passed through stdin, not as a positional argument. Do not claim sandbox security; generated output should be disposable and reviewed. The generated task remains authoritative: no git, network, credentials/secrets, tenant actions, telemetry, browser automation, deployment, or external integrations.
- Optional post-generation verification and `factory-report.json`; `--verify` alone permits dependency installation and fixed project scripts.
- `mode` is explicit (`read-only` default-safe when omitted, or `writable`). Writable specs require positive create/add, read/list, update/edit, and delete/remove intent. Read-only policy checks reject likely mutation calls, executable HTTP POST/PATCH/DELETE method syntax, `webApiPermissionRequests`, secrets, and unsafe URL schemes (`javascript:`, `data:`, and `vbscript:`); writable mode permits only narrow typed SharePoint/PnP list-item CRUD calls, or explicitly requested `files.add`, and keeps all other bans.
- Tests for schema validation, argument construction, task rendering, policy scans, report status, and command failure handling.
- README with exact usage, limitations, threat model, and examples.

### Out

- Hosted API/UI.
- Automatic Git operations, PRs, publishing, deployment, tenant login, browser automation, credentials, telemetry.
- Arbitrary code execution from spec fields.
- Automatic dependency installation.
- Claiming tenant validation from local checks.
- Multi-agent orchestration.
- Automatic screenshot generation.

## Input contract

```json
{
  "name": "document-review",
  "componentName": "Document Review",
  "description": "Read-only document review dashboard",
  "template": "webpart-react",
  "spfxVersion": "latest",
  "libraryName": "document-review",
  "mode": "read-only",
  "requirements": [
    "Show documents due for review",
    "Filter by owner",
    "Use keyboard-accessible controls"
  ],
  "dataSources": [
    { "kind": "sharepoint-rest", "description": "Configured document library" }
  ],
  "ui": { "layout": "Filterable table", "controls": ["Owner filter"], "states": ["Loading", "Empty"] },
  "dataShape": "Document { id, owner, reviewDueDate }[]",
  "acceptanceCriteria": ["Keyboard users can filter documents"]
}
```

Rules: required non-empty strings; `name` and `libraryName` lower kebab-case; template currently only `webpart-react`; SPFx version is `latest` or exact `major.minor.patch`; mode is `read-only` or `writable`; 1–12 requirements; 0–8 data sources; optional `ui` has only `layout`, `controls`, and `states` with bounded text arrays; optional `dataShape` is a non-empty string; optional `acceptanceCriteria` has 1–12 strings. Writable mode requires explicit positive intent for create/add, read/list, update/edit, and delete/remove. Reject unknown top-level or nested fields, control characters, and path traversal in all text. `latest` resolves through the official `version/latest` branch. Exact versions resolve through `version/<VERSION>` and require that official branch exist; unavailable exact versions fail honestly and are never mapped to `latest`.

## Output contract

```text
<output>/
├── generated SPFx project/
├── FACTORY_TASK.md
└── factory-report.json
```

Report fields: `status`, `spec`, `scaffold`, `codex`, `policy`, `verification`, `generatedAt` (timestamp allowed only in report; tests must not compare it), and `limitations`. Verification commands preserve argv, exit status, bounded stdout/stderr, and bounded `warnings`; optional build/package scripts are listed as skipped, while a missing string `scripts.test` fails with `test script is required`. Verification child commands receive a derived `process.env` with one configured `--max-old-space-size=8192` flag in `NODE_OPTIONS`; existing non-heap options are preserved, existing heap-size flags are replaced, and the setting is reported without exposing environment contents. Scaffold and Codex keep their normal environment. Project command warnings fail verification even at exit status 0; npm install warnings are recorded without failing verification.

## Dependency graph

```text
T1 contract + CLI shell → T2 scaffold command → T3 task renderer
                                      └────────→ T4 policy verifier
T2 + T3 + T4 → T5 generate orchestration/report
T5 → T6 tests/docs/clean verification
```

## Tasks

### T1: Project shell and contract validation

Create package metadata, TypeScript config, CLI entrypoint, spec types, parser/validator, and tests. Keep validation pure and deterministic.

Exit criteria:
- `src/spec.ts`, `src/cli.ts`, `src/spec.test.ts` exist.
- Invalid JSON, unknown fields, bad names, unsupported template/mode, path traversal, empty requirements, and incomplete writable CRUD intent produce actionable failures.
- `npm test` passes.

### T2: Official scaffold command

Create a pure command-builder and subprocess adapter. Never concatenate shell strings; pass argv arrays. Support injectable runner for tests. Use `spfx create` exactly, with `--package-manager none`.

Exit criteria:
- `src/scaffold.ts` and tests exist.
- Tests assert exact argv and reject unsafe output paths.
- Scaffold failure returns non-zero and does not claim success.

### T3: Bounded Codex task renderer

Render `FACTORY_TASK.md` from validated spec. Include requirements, non-goals, read-only constraints, and acceptance checks. Require removal of every unused import and variable; any TypeScript, ESLint, Sass, or packaging warning is a failure. Require an explicit test script, valid official SPFx build/package scripts, and exact local test/build/package execution. For Jest tests of rejected async CRUD operations, require an explicit try/catch assertion or a `.rejects` matcher supported by the scaffold's installed Jest version; require the exact configured test script to pass with no failing negative-path test. Also require zero warnings, production data-helper tests, practical component tests, and warning-free typed SCSS selection. Forbid warning suppression, weakened lint rules, and test-only unsafe sinks. Forbid `void` expressions for event handlers and async calls; require named handlers or block-bodied callbacks with returned promises handled without no-void violations. Forbid literal `javascript:`, `data:`, and `vbscript:` strings in test source; require fragment-built validator inputs while retaining defensive assertions. Require generated code to compile against the scaffold's existing TypeScript/lib target; forbid `Array.prototype.includes`, `Object.entries`, `flat`/`flatMap`, optional modern APIs, and changing `tsconfig`/`lib` to hide incompatibility; require `indexOf`, explicit loops, or existing scaffold-compatible APIs. Include explicit instruction not to commit/push or use secrets. Escape untrusted values as plain Markdown text; reject control characters.

Exit criteria:
- `src/task.ts` and tests exist.
- Rendered task contains all requirements, policy boundaries, and strict generated-project verification mandates.
- No credentials or hidden instructions are added.

## Invariants

- V1: Generated projects contain no unused imports/variables; all lint warnings fail completion.
- V2: Rejected async CRUD Jest tests use scaffold-version-supported assertions (explicit try/catch or supported `.rejects`), and the exact test script passes with no failing negative-path test.
- V3: Every promise in generated lifecycle methods/event handlers is explicitly handled with await or same-expression .then(..., rejectionHandler) / .catch(...); no floating promises or void.

### T4: Static policy verifier

Scan only source/config files under output project, excluding dependencies/build outputs. Detect secrets, `webApiPermissionRequests`, common SharePoint mutation calls (`items.add/update/delete`, `items.getById(...).update`, `files.add`), executable HTTP POST/PATCH/DELETE method syntax, and unsafe URL schemes (`javascript:`, `data:`, `vbscript:`) when read-only policy forbids them. Ordinary HTTPS documentation/schema/workbench URLs are allowed. Report findings with file and line.

Exit criteria:
- `src/policy.ts` and tests exist.
- Clean fixture passes; each forbidden pattern fails with actionable evidence.
- Scanner does not inspect `node_modules`, `lib`, `dist`, `release`, `temp`, `sharepoint`, or `solution`.

### T5: Generate orchestration and report

Implement `validate` and `generate`. Default is scaffold + task + policy preflight; `--execute` is explicit isolated local execution and invokes Codex in the generated project with exact argv `exec -m gpt-5.6-luna --skip-git-repo-check --dangerously-bypass-approvals-and-sandbox --ignore-user-config --ignore-rules --ephemeral`, passing the bounded task through runner `options.input` and never as a positional argument, then runs policy checks. Do not claim sandbox security; output should be disposable and reviewed. The generated task remains authoritative about no git, network, credentials/secrets, tenant actions, telemetry, browser automation, deployment, or external integrations. Without `--verify`, verification is `not-requested`. With `--verify`, require a string `scripts.test`, otherwise fail with `test script is required`; then run `npm install --ignore-scripts` and the fixed `test`, `build`, and `package` scripts present in `package.json`, using argv arrays and recording bounded output, warnings, skipped optional scripts, and the child Node heap setting. Verification receives a derived environment with one `--max-old-space-size=8192` flag, preserving non-heap `NODE_OPTIONS` flags and replacing existing heap-size flags; scaffold and Codex environments are unchanged. Warnings in project command output fail verification even with exit status 0; npm install warnings are recorded and tolerated. Report failures honestly with an actionable bounded error in the failing section; never claim tenant validation. Package/build results are local only.

Exit criteria:
- `src/generate.ts` and CLI integration tests exist.
- Dry-run fixture proves report status is `scaffolded` or `verified`, never fabricated.
- Codex is never invoked without `--execute`.
- No git commands are executed by the factory.

### T6: README, fixtures, and final verification

Add example `specs/document-review.json`, README, `.gitignore`, and deterministic test fixtures. Document prerequisites, command examples, security boundaries, report semantics, and that local verification is not tenant validation.

Exit criteria:
- README has validate/generate examples and limitations.
- `npm test` passes.
- `npm run build` passes.
- `npm run check` passes.
- `git diff --check` passes.
- No generated dependency/build directories are committed.

## Definition of done

- CLI runs locally from a clean install.
- Validation and command construction are tested.
- Factory can scaffold through the official CLI without shell interpolation.
- Factory can produce a bounded Codex task.
- Policy verifier catches read-only violations and secrets.
- Report distinguishes scaffolded, executed, verified, and failed states.
- No automatic external side effects.
- Independent inspection confirms diff matches this spec.

## Bug backpropagation

|id|date|cause|fix|
|B1|2026-08-31|CRUD negative-path test used an unsupported Jest rejection assertion and left unused bindings/warnings.|V1,V2; render the compatibility and zero-warning mandate, with task-renderer regression coverage.|

### T7: Evidence-gated independent inspection

Add an additive evidence ledger with six honest checks, preserving the existing `report.status` enum and semantics. Optionally invoke external `spfx-assurance` through argv with `--no-run`, using an OS temp JSON path and copying only valid reports to `factory-evidence/assurance.json`. Resolve `SPFX_ASSURANCE_BIN` first, then `PATH`; never install, fetch, import, or fabricate assurance results. Add `--no-assurance`, opt-in `--fail-on warning`, and read-only `inspect --output <dir> [--json]`. Missing, timed out, malformed, incompatible, or blocked external checks remain explicit evidence outcomes; tenant validation is permanently `not-tested`.

### Invariants

- V4: `report.status` remains `scaffolded|executed|verified|failed`; evidence is parallel and never claims tenant validation, deployment, permissions, or App Catalog approval.
- V5: Assurance is offline, argv-only, optional, bounded, and copied byte-identically only after validating `tool.name` and status; absent or invalid assurance is `not-tested`.
- V6: Evidence aggregation ranks `blocked > warning > verified`, ignores `not-tested`, and `inspect` only reads the existing report.
