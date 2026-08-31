# Wedge 3: Evidence-Gated Verified SPFx Agent

> **For Hermes:** Implement with Codex. Additive only. No hosted service, no model API, no publishing, no tenant access, no destructive cleanup, no history rewrite.

**Goal:** Wrap the existing factory in a deterministic evidence layer. Generation already produces `factory-report.json`; this wedge makes that report an *evidence ledger* with honest per-check statuses (`verified` / `warning` / `blocked` / `not-tested`), runs an independent checker after generation, and gives the user one command to inspect the evidence.

**Non-goal:** rewriting generation. `spec.ts`, `scaffold.ts`, `task.ts`, `policy.ts`, `generate.ts` orchestration order stay as they are.

---

## Findings from inspection (constraints the design must respect)

1. **`spfx-assurance` is not published to npm.** `npm view spfx-assurance` → 404. It lives at `github:vystartasv/spfx-assurance` and in the `spfx-assurance` repository. Adding it to `dependencies` would create a network/install requirement and a maintenance coupling. → **Reuse it as an optional external binary invoked by argv, never as a package dependency.** Absent binary is a first-class outcome, not an error.
2. **`spfx-assurance` is ESM (`"type": "module"`); the factory is CommonJS.** Subprocess invocation sidesteps the interop problem entirely — a second reason not to import it.
3. **`spfx-assurance check` rejects `--json`/`--md` paths that resolve *inside* the inspected project** (`src/cli.ts: resolveOutputPath`). The factory's output dir *is* the project dir (`--target-dir output`). → Write assurance JSON to an OS temp file, then copy it into `<output>/factory-evidence/`.
4. **Its report vocabulary is already the target vocabulary:** `Severity = verified | warning | blocked`, `CheckStatus` adds `skipped`, plus a `disclaimer` fixed to "Local verification only. This is not tenant validation…". The factory adopts the same words and adds `not-tested` (clearer than `skipped` for "we did not run this").
5. **`report.status` today is `scaffolded|executed|verified|failed`** and `cli.ts` exits 1 on `failed` or policy findings. Downstream consumers (and 15 existing tests) depend on this. → **Do not repurpose `status`.** Add a parallel `evidence` section.
6. Assurance's own `R` check runs `npm run build`/`test`, which needs installed deps. The factory owns that path via `--verify`. → Always invoke assurance with `--no-run`; no duplicated script execution, no implicit install.

---

## Design

Two additions to the report, one new command:

```jsonc
// factory-report.json (existing fields unchanged)
{
  "status": "verified",              // UNCHANGED semantics and enum
  "spec": {...}, "scaffold": {...}, "codex": {...},
  "policy": {...}, "verification": {...},
  "generatedAt": "...", "limitations": [...],

  "evidence": {                      // NEW
    "status": "warning",             // worst of checks: blocked > warning > verified; not-tested never gates
    "scope": "local-verification",
    "disclaimer": "Local verification only. This is not tenant validation, App Catalog approval, or a security audit.",
    "checks": [
      { "id": "SCAFFOLD", "title": "Official scaffold", "status": "verified",   "evidence": "spfx create exited 0" },
      { "id": "CODEX",    "title": "Codex implementation", "status": "not-tested", "evidence": "--execute not requested" },
      { "id": "POLICY",   "title": "Static policy scan", "status": "verified",   "findings": [] },
      { "id": "LOCAL",    "title": "Local npm scripts",  "status": "not-tested", "evidence": "--verify not requested" },
      { "id": "ASSURANCE","title": "Independent spfx-assurance check", "status": "warning",
        "evidence": "spfx-assurance 0.1.0: 1 warning", "artifact": "factory-evidence/assurance.json" },
      { "id": "TENANT",   "title": "Tenant validation", "status": "not-tested",
        "evidence": "The factory performs no tenant actions. Tenant behaviour, permissions, App Catalog approval and deployment are unverified." }
    ]
  }
}
```

`TENANT` is **hardcoded to `not-tested` with no code path that can set it otherwise.** That is the structural guarantee against claiming tenant validation.

Evidence on disk:

```
<output>/
├── <generated SPFx project>
├── FACTORY_TASK.md
├── factory-report.json
└── factory-evidence/
    └── assurance.json      # verbatim spfx-assurance report, only when it ran
```

### Independent checker resolution (no network, no dependency)

In order, first hit wins:
1. `SPFX_ASSURANCE_BIN` env var (absolute path, validated: no control chars, no traversal).
2. `spfx-assurance` on `PATH` (probe with argv `['--help']` or a 2-exit usage probe; treat spawn `ENOENT` as absent).

No `npx` fallback — `npx` would fetch from the network. Absent binary → `ASSURANCE: not-tested`, `evidence: "spfx-assurance not found on PATH; set SPFX_ASSURANCE_BIN to enable independent checks"`. Never an error, never a fabricated pass.

Invocation (argv array, no shell): `<bin> check <output> --no-run --json <tmpfile>`. Exit 0/1 are both valid reports (1 = blocked). Exit 2 or unparsable JSON or `tool.name !== 'spfx-assurance'` → `not-tested` with the bounded reason. Unknown fields tolerated (version drift must degrade, not crash).

---

## Files

| File | Change |
|---|---|
| `src/evidence.ts` | **new.** `resolveAssuranceBin()`, `runAssurance(output, runner)`, `buildEvidence(report, assurance)`, `renderEvidence(report)` (Markdown). ~60 lines, no deps beyond `node:fs`/`node:path`/existing `Runner`. |
| `src/evidence.test.ts` | **new.** See tests below. |
| `src/generate.ts` | Add `evidence` to `FactoryReport`; after the policy/verify block call `runAssurance` (unless `options.assurance === false`) and `buildEvidence`; copy assurance JSON to `factory-evidence/assurance.json`. `status` computation untouched. New option `assuranceRunner?: Runner` for tests. |
| `src/cli.ts` | Add `inspect` command; add `--fail-on warning`; wire exit codes. |
| `README.md` | Evidence section: statuses, `inspect`, `SPFX_ASSURANCE_BIN`, exit codes, tenant disclaimer. |
| `SPEC.md` | Append a `T7` task + invariants V4–V6 recording this wedge. Do not edit T1–T6. |

Nothing is deleted. No file is rewritten.

### Why one new module, not four
`evidence.ts` holds the binary probe, the subprocess adapter, the normaliser and the renderer because each is 5–15 lines and they have exactly one consumer. Split it when a second consumer appears.

---

## CLI surface

```sh
# unchanged
spfx-factory validate --spec <file>
spfx-factory generate --spec <file> --output <dir> [--execute] [--verify]

# new
spfx-factory generate ... [--no-assurance] [--fail-on warning]
spfx-factory inspect --output <dir> [--json]
```

- `--no-assurance` — skip the independent check; records `ASSURANCE: not-tested, "disabled by --no-assurance"`.
- `--fail-on warning` — opt-in gate. Default gates on `blocked` only.
- `inspect --output <dir>` — reads `<dir>/factory-report.json`, prints the evidence table as Markdown (`--json` prints `report.evidence` verbatim). Read-only: never writes, never re-runs, never spawns. Missing/malformed report → clear error, exit 1.

**Exit codes (compatibility-preserving):**
| Condition | Today | After |
|---|---|---|
| `status === 'failed'` or policy findings | 1 | 1 (unchanged) |
| evidence `blocked` | n/a | 1 |
| evidence `warning` | n/a | 0, or 1 with `--fail-on warning` |
| evidence `not-tested` | n/a | 0, always |

A run that exits 0 today must still exit 0. Assurance findings that are merely `warning` therefore cannot break an existing green pipeline.

---

## Tests

New, in `src/evidence.test.ts` (`node:test`, injected runners, no real subprocess, no network):

1. **Missing binary → `not-tested`, never `verified`.** Runner throws `ENOENT`; assert status and that the reason names the env var.
2. **Blocked assurance report → `ASSURANCE: blocked`, evidence status `blocked`.** Fake runner writes a report with `status: 'blocked'` to the tmp path, exits 1.
3. **Warning assurance report → evidence `warning`, process exit 0; exit 1 only with `--fail-on warning`.**
4. **Garbage JSON / wrong `tool.name` / exit 2 → `not-tested` with bounded reason**, no crash.
5. **Unknown future fields in the assurance report are tolerated** and the artifact is copied verbatim (byte-identical to the source file).
6. **`--json` temp path is outside the inspected project**, and the copied artifact lands at `factory-evidence/assurance.json` — the constraint from `spfx-assurance/src/cli.ts` is honoured.
7. **`TENANT` is always `not-tested`,** for every combination of `--execute`/`--verify`/assurance-blocked/assurance-verified. Also assert no report field anywhere matches `/tenant.*(verified|validated|passed)/i`.
8. **Status precedence:** `blocked` > `warning` > `verified`; `not-tested` never raises or lowers the aggregate.
9. **`--no-assurance` spawns nothing** (runner asserts it is never called) and records the disabled reason.
10. **`inspect` is read-only:** run it against a fixture dir, assert the Markdown contains every check id and the disclaimer, and assert directory mtime/contents are unchanged. Malformed report → exit 1 with a readable message.
11. **Regression:** a report produced without `evidence` (old artifact) still inspects — `inspect` reports `evidence: not present` rather than throwing.

Amended existing tests: **none.** All 15 current tests must pass byte-unchanged; that is the compatibility check. New assertions on `evidence` go in `evidence.test.ts` and two added cases in `generate.test.ts` (evidence present after a dry run; `assuranceRunner` never called without a resolvable bin).

---

## Compatibility risks

| Risk | Mitigation |
|---|---|
| Repurposing `report.status` breaks consumers and 15 tests | Don't. `evidence.status` is a new, parallel field. |
| Default `generate` starts spawning a subprocess | Only if the binary already exists locally; `--no-assurance` disables; it is `--no-run` (static, offline, read-only, no install). |
| Green pipelines start failing on new warnings | Warnings are non-gating by default; `--fail-on warning` is opt-in. |
| `spfx-assurance` schema drift | Parse defensively; validate only `tool.name` and `status`; unknown fields tolerated; failures degrade to `not-tested`. |
| Circular dependency factory ↔ assurance | No package dependency in either direction. Subprocess + argv only. Assurance never learns the factory exists. |
| ESM/CJS interop | Avoided by subprocess boundary. |
| Assurance rejects in-project output paths | Temp file + copy, covered by test 6. |
| Evidence dir mistaken for project source by the policy scanner | Add `factory-evidence` to `policy.ts`'s `excluded` set (one-word diff). |
| Timeout / hung checker | Bounded: `spawnSync` with `timeout` and `maxBuffer`; timeout → `not-tested`, reason "timed out". |
| Output bloat in the report | Reuse the existing `bounded()` 4000-char limiter for every assurance-derived string. |

---

## Migration plan

Additive, one commit, no history rewrite, nothing published.

1. `src/evidence.ts` + `src/evidence.test.ts` with an injected runner. Red → green, no `generate.ts` change yet.
2. `policy.ts`: add `factory-evidence` to `excluded`.
3. `generate.ts`: add the `evidence` field and the call site. Run the full suite — existing tests must pass unmodified. Any failure means the change was not additive; fix the change, not the test.
4. `cli.ts`: `inspect`, `--no-assurance`, `--fail-on`.
5. README + SPEC T7.
6. `npm test && npm run build && npm run check && git diff --check`.

Old `factory-report.json` files remain readable (test 11). No migration script, no versioned schema field — add `evidence.schemaVersion` only when a second consumer exists.

---

## Acceptance criteria

- [ ] All 15 pre-existing tests pass **unmodified**; `npm test`, `npm run build`, `npm run check`, `git diff --check` all pass.
- [ ] `generate` always emits `report.evidence` with all six checks, in every mode including total scaffold failure.
- [ ] Every check status is one of `verified` / `warning` / `blocked` / `not-tested`. No other value is reachable.
- [ ] `TENANT` is `not-tested` in 100% of runs; no code path can change it; no report string claims tenant validation, permissions, deployment, or App Catalog approval.
- [ ] With no `spfx-assurance` on `PATH`: generation still succeeds, `ASSURANCE` is `not-tested` with an actionable reason, and nothing is fabricated.
- [ ] With `spfx-assurance` present: `factory-evidence/assurance.json` is byte-identical to the checker's own output, and its `status` maps 1:1 into the evidence table.
- [ ] `spfx-factory inspect --output <dir>` prints every check with status and evidence, plus the disclaimer, and writes/spawns nothing.
- [ ] Zero new runtime dependencies; `package.json` `dependencies` stays absent; no network call anywhere in the factory.
- [ ] A run that exits 0 before this wedge still exits 0 after it.

---

## Explicit cuts

Not in this wedge — add when a named user asks:

- Hosted SaaS, API, web UI, dashboard. Nothing beyond the local CLI.
- Any model API SDK. Codex stays the implementation agent, invoked exactly as today.
- Publishing, deployment, App Catalog upload, git operations, PRs.
- Tenant login, credentials, permission probing, `webApiPermissionRequests` — still policy-forbidden.
- Screenshots, browser automation, visual/accessibility runtime testing.
- Destructive cleanup: the factory never deletes the output dir or any generated file.
- `npm`/`git`-based auto-install of `spfx-assurance`. Absent means `not-tested`.
- Signing, hashing, or tamper-evidence on the evidence file. It is a local artifact, not an attestation.
- HTML/PDF evidence rendering, evidence history, cross-run diffing, `evidence.schemaVersion`.
- Re-implementing assurance's rules inside the factory. `policy.ts` keeps its current scope; overlap with S1/S2/S4 is accepted as cheap redundancy from an independent checker.
- Assurance's `R` (command-running) check. `--verify` owns local script execution.
- Config file for the factory. Two flags and one env var cover it.
```
