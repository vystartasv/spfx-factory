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
- Deterministic task generation from validated requirements.
- Optional Codex invocation only when `--execute` is present; command must be explicit and bounded.
- Post-generation verification and `factory-report.json`.
- Read-only policy checks: reject likely mutation calls, executable HTTP POST/PATCH/DELETE method syntax, `webApiPermissionRequests`, secrets, and unsafe URL schemes (`javascript:`, `data:`, and `vbscript:`) when spec mode is read-only.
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
  ]
}
```

Rules: required non-empty strings; `name` and `libraryName` lower kebab-case; template currently only `webpart-react`; SPFx version is `latest` or exact `major.minor.patch`; mode currently `read-only`; 1–12 requirements; 0–8 data sources; reject unknown top-level fields; reject control characters and path traversal. `latest` resolves through the official `version/latest` branch. Exact versions resolve through `version/<VERSION>` and require that official branch to exist; unavailable exact versions fail honestly and are never mapped to `latest`.

## Output contract

```text
<output>/
├── generated SPFx project/
├── FACTORY_TASK.md
└── factory-report.json
```

Report fields: `status`, `spec`, `scaffold`, `codex`, `policy`, `verification`, `generatedAt` (timestamp allowed only in report; tests must not compare it), and `limitations`.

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
- Invalid JSON, unknown fields, bad names, unsupported template/mode, path traversal, and empty requirements produce actionable failures.
- `npm test` passes.

### T2: Official scaffold command

Create a pure command-builder and subprocess adapter. Never concatenate shell strings; pass argv arrays. Support injectable runner for tests. Use `spfx create` exactly, with `--package-manager none`.

Exit criteria:
- `src/scaffold.ts` and tests exist.
- Tests assert exact argv and reject unsafe output paths.
- Scaffold failure returns non-zero and does not claim success.

### T3: Bounded Codex task renderer

Render `FACTORY_TASK.md` from validated spec. Include requirements, non-goals, read-only constraints, acceptance checks, and explicit instruction not to commit/push or use secrets. Escape untrusted values as plain Markdown text; reject control characters.

Exit criteria:
- `src/task.ts` and tests exist.
- Rendered task contains all requirements and policy boundaries.
- No credentials or hidden instructions are added.

### T4: Static policy verifier

Scan only source/config files under output project, excluding dependencies/build outputs. Detect secrets, `webApiPermissionRequests`, common SharePoint mutation calls (`items.add/update/delete`, `items.getById(...).update`, `files.add`), executable HTTP POST/PATCH/DELETE method syntax, and unsafe URL schemes (`javascript:`, `data:`, `vbscript:`) when read-only policy forbids them. Ordinary HTTPS documentation/schema/workbench URLs are allowed. Report findings with file and line.

Exit criteria:
- `src/policy.ts` and tests exist.
- Clean fixture passes; each forbidden pattern fails with actionable evidence.
- Scanner does not inspect `node_modules`, `lib`, `dist`, `release`, `temp`, `sharepoint`, or `solution`.

### T5: Generate orchestration and report

Implement `validate` and `generate`. Default is scaffold + task + policy preflight; `--execute` invokes Codex in the generated project with a bounded prompt and then runs policy checks. Do not install dependencies automatically. Run project test/build only when explicitly requested by supported package scripts and report failures honestly.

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
