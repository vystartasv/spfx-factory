import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { isAbsolute, join } from 'node:path';
import { tmpdir } from 'node:os';
import type { FactoryReport } from './generate';
import { Runner } from './scaffold';

export type EvidenceStatus = 'verified' | 'warning' | 'blocked' | 'not-tested';
export interface EvidenceCheck { id: string; title: string; status: EvidenceStatus; evidence?: string; findings?: unknown[]; artifact?: string }
export interface Evidence { status: EvidenceStatus; scope: 'local-verification'; disclaimer: string; checks: EvidenceCheck[] }
export interface AssuranceResult { status: EvidenceStatus; evidence: string; artifact?: string; source?: string }
const disclaimer = 'Local verification only. This is not tenant validation, App Catalog approval, or a security audit.';
const bounded = (value: string) => value.slice(0, 4000);
const assuranceRunner: Runner = (command, args, options) => spawnSync(command, args, { ...options, encoding: 'utf8' });

export function resolveAssuranceBin(runner: Runner = assuranceRunner): string | undefined {
  const configured = process.env.SPFX_ASSURANCE_BIN;
  if (configured) {
    if (!isAbsolute(configured) || /[\u0000-\u001f\u007f]/.test(configured) || /(?:^|[\\/])\.\.(?:[\\/]|$)/.test(configured)) throw new Error('SPFX_ASSURANCE_BIN must be an absolute path without control characters or traversal');
    return configured;
  }
  try { const result = runner('spfx-assurance', ['--help'], { timeout: 5000, maxBuffer: 1024 * 1024 }); if (result.error?.code === 'ENOENT') return undefined; return 'spfx-assurance'; }
  catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined; throw error; }
}

export function runAssurance(output: string, runner: Runner = assuranceRunner): AssuranceResult {
  let bin: string | undefined;
  try { bin = resolveAssuranceBin(runner); } catch (error) { return { status: 'not-tested', evidence: bounded(error instanceof Error ? error.message : String(error)) }; }
  if (!bin) return { status: 'not-tested', evidence: 'spfx-assurance not found on PATH; set SPFX_ASSURANCE_BIN to enable independent checks' };
  const temp = mkdtempSync(join(tmpdir(), 'spfx-factory-assurance-'));
  const json = join(temp, 'assurance.json');
  try {
    const result = runner(bin, ['check', output, '--no-run', '--json', json], { cwd: output, timeout: 120000, maxBuffer: 4 * 1024 * 1024 });
    if (result.status !== 0 && result.status !== 1) return { status: 'not-tested', evidence: `spfx-assurance exited ${result.status ?? 'without a status'}` };
    if (!existsSync(json)) return { status: 'not-tested', evidence: 'spfx-assurance did not produce a JSON report' };
    const raw = readFileSync(json, 'utf8');
    let report: { tool?: { name?: string }; status?: string };
    try { report = JSON.parse(raw) as typeof report; } catch { return { status: 'not-tested', evidence: 'spfx-assurance produced unparsable JSON' }; }
    if (report.tool?.name !== 'spfx-assurance') return { status: 'not-tested', evidence: 'spfx-assurance report has an unexpected tool name' };
    if (report.status !== 'verified' && report.status !== 'warning' && report.status !== 'blocked') return { status: 'not-tested', evidence: 'spfx-assurance report has an unsupported status' };
    mkdirSync(join(output, 'factory-evidence'), { recursive: true });
    copyFileSync(json, join(output, 'factory-evidence', 'assurance.json'));
    return { status: report.status, evidence: `spfx-assurance${report.status === 'warning' || report.status === 'blocked' ? `: ${report.status}` : ' verified'}`, artifact: 'factory-evidence/assurance.json', source: raw };
  } catch (error) {
    const e = error as NodeJS.ErrnoException;
    return { status: 'not-tested', evidence: e.code === 'ETIMEDOUT' ? 'spfx-assurance timed out' : bounded(error instanceof Error ? error.message : String(error)) };
  } finally { rmSync(temp, { recursive: true, force: true }); }
}

function aggregate(checks: EvidenceCheck[]): EvidenceStatus {
  if (checks.some(check => check.status === 'blocked')) return 'blocked';
  if (checks.some(check => check.status === 'warning')) return 'warning';
  return 'verified';
}

export function buildEvidence(report: FactoryReport, assurance: AssuranceResult): Evidence {
  const checks: EvidenceCheck[] = [
    { id: 'SCAFFOLD', title: 'Official scaffold', status: report.scaffold.status === 'ok' ? 'verified' : 'blocked', evidence: report.scaffold.status === 'ok' ? 'spfx create exited 0' : report.scaffold.error },
    { id: 'CODEX', title: 'Codex implementation', status: report.codex.status === 'ok' ? 'verified' : report.codex.status === 'failed' ? 'blocked' : 'not-tested', evidence: report.codex.status === 'not-requested' ? '--execute not requested' : report.codex.error },
    { id: 'POLICY', title: 'Static policy scan', status: report.policy.passed ? 'verified' : 'blocked', findings: report.policy.findings, evidence: report.policy.passed ? 'No findings' : report.policy.error },
    { id: 'LOCAL', title: 'Local npm scripts', status: report.verification.status === 'passed' ? 'verified' : report.verification.status === 'failed' ? 'blocked' : 'not-tested', evidence: report.verification.status === 'not-requested' ? '--verify not requested' : report.verification.error },
    { id: 'ASSURANCE', title: 'Independent spfx-assurance check', status: assurance.status, evidence: assurance.evidence, ...(assurance.artifact ? { artifact: assurance.artifact } : {}) },
    { id: 'TENANT', title: 'Tenant validation', status: 'not-tested', evidence: 'The factory performs no tenant actions. Tenant behaviour, permissions, App Catalog approval and deployment remain unconfirmed.' }
  ];
  return { status: aggregate(checks), scope: 'local-verification', disclaimer, checks };
}

export function renderEvidence(report: FactoryReport): string {
  if (!report.evidence) return 'Evidence: not present\n';
  const lines = [`# Evidence`, '', report.evidence.disclaimer, '', `Overall: ${report.evidence.status}`, '', '| ID | Status | Evidence |', '| --- | --- | --- |'];
  for (const check of report.evidence.checks) lines.push(`| ${check.id} | ${check.status} | ${(check.evidence ?? '').replace(/\|/g, '\\|')} |`);
  return `${lines.join('\n')}\n`;
}
