import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { FactorySpec } from './spec';
import { Runner, realRunner, scaffold, codexArgs, validateOutputPath } from './scaffold';
import { renderTask } from './task';
import { Finding, scanPolicy } from './policy';
import { AssuranceResult, buildEvidence, Evidence, resolveAssuranceBin, runAssurance } from './evidence';

const OUTPUT_LIMIT = 4000;
const WARNING_LIMIT = 20;
export const VERIFICATION_HEAP_MB = 8192;
const bounded = (value: string | undefined) => (value ?? '').slice(0, OUTPUT_LIMIT);

export interface VerificationCommand { command: string[]; status: number | null; stdout: string; stderr: string; warnings: string[] }
export interface FactoryReport { status: 'scaffolded'|'executed'|'verified'|'failed'; spec: FactorySpec; scaffold: { status: 'failed'|'ok'; error?: string }; codex: { invoked: boolean; status: 'not-requested'|'ok'|'failed'; error?: string }; policy: { mode: FactorySpec['mode']; passed: boolean; findings: Finding[]; error?: string }; verification: { status: 'not-requested'|'not-run'|'passed'|'failed'; runtime?: { nodeOptions: string }; commands?: VerificationCommand[]; skipped?: string[]; error?: string }; generatedAt: string; limitations: string[]; evidence?: Evidence }
export interface GenerateOptions { execute?: boolean; verify?: boolean; assurance?: boolean; runner?: Runner; codexRunner?: Runner; verificationRunner?: Runner; assuranceRunner?: Runner }

function verificationEnv(): NodeJS.ProcessEnv {
  const options = (process.env.NODE_OPTIONS ?? '').split(/\s+/).filter(Boolean).filter(option => !option.startsWith('--max-old-space-size='));
  options.push(`--max-old-space-size=${VERIFICATION_HEAP_MB}`);
  return { ...process.env, NODE_OPTIONS: options.join(' ') };
}

function warningLines(stdout: string | undefined, stderr: string | undefined, install: boolean): string[] {
  const warnings: string[] = [];
  for (const line of [...(stdout ?? '').split('\n'), ...(stderr ?? '').split('\n')]) {
    if (!/warning:/i.test(line) && !(install && /\bnpm warn\b/i.test(line))) continue;
    const warning = bounded(line.trim());
    if (warning && !warnings.includes(warning) && warnings.length < WARNING_LIMIT && warnings.join('\n').length + warning.length <= OUTPUT_LIMIT) warnings.push(warning);
  }
  return warnings;
}

function verifyProject(output: string, runner: Runner): { commands: VerificationCommand[]; skipped: string[]; error?: string } {
  const commands: VerificationCommand[] = [];
  const packageJson = JSON.parse(readFileSync(join(output, 'package.json'), 'utf8')) as { scripts?: Record<string, unknown> };
  const names = ['test', 'build', 'package'];
  const skipped = names.filter(name => typeof packageJson.scripts?.[name] !== 'string');
  if (typeof packageJson.scripts?.test !== 'string') return { commands, skipped: skipped.filter(name => name !== 'test'), error: 'test script is required for verification' };
  const argv = [['install', '--ignore-scripts'], ...names.filter(name => typeof packageJson.scripts?.[name] === 'string').map(name => ['run', name])];
  for (const args of argv) {
    const result = runner('npm', args, { cwd: output, env: verificationEnv() });
    const install = args[0] === 'install';
    commands.push({ command: ['npm', ...args], status: result.status, stdout: bounded(result.stdout), stderr: bounded(result.stderr), warnings: warningLines(result.stdout, result.stderr, install) });
    if (result.status !== 0) break;
  }
  return { commands, skipped };
}

export function generate(spec: FactorySpec, requestedOutput: string, options: GenerateOptions = {}): FactoryReport {
  const output = validateOutputPath(requestedOutput);
  mkdirSync(output, { recursive: true });
  const report: FactoryReport = { status: 'failed', spec, scaffold: { status: 'failed' }, codex: { invoked: false, status: 'not-requested' }, policy: { mode: spec.mode, passed: false, findings: [] }, verification: { status: options.verify ? 'not-run' : 'not-requested', ...(options.verify ? { runtime: { nodeOptions: `--max-old-space-size=${VERIFICATION_HEAP_MB}` } } : {}) }, generatedAt: new Date().toISOString(), limitations: ['Local checks do not validate tenant behavior, permissions, or deployment.', ...(spec.mode === 'writable' ? ['Writable verification is local-only and does not validate tenant writes or SharePoint permissions.'] : []), `Verification commands receive NODE_OPTIONS with a ${VERIFICATION_HEAP_MB} MB Node heap limit; this applies only to child verification processes.`] };
  let stage: 'scaffold'|'codex'|'policy'|'verification' = 'scaffold';
  try {
    scaffold(spec, output, options.runner);
    report.scaffold.status = 'ok';
    writeFileSync(join(output, 'FACTORY_TASK.md'), renderTask(spec));
    report.status = 'scaffolded';
    if (options.execute) {
      stage = 'codex';
      report.codex.invoked = true;
      const task = readFileSync(join(output, 'FACTORY_TASK.md'), 'utf8');
      const result = (options.codexRunner ?? realRunner)('codex', codexArgs(), { cwd: output, input: task });
      if (result.status !== 0) throw new Error(`Codex failed${result.stderr ? `: ${bounded(result.stderr).trim()}` : ` (exit status ${result.status ?? 'unknown'})`}`);
      report.codex.status = 'ok';
      report.status = 'executed';
    }
    stage = 'policy';
    report.policy.findings = scanPolicy(output, spec.mode, [...spec.requirements, ...spec.dataSources.map(source => `${source.kind} ${source.description}`)].join(' '));
    report.policy.passed = report.policy.findings.length === 0;
    if (!report.policy.passed) report.policy.error = `${report.policy.findings.length} policy finding(s)`;
    if (options.verify && report.policy.passed) {
      stage = 'verification';
      const verification = verifyProject(output, options.verificationRunner ?? options.runner ?? realRunner);
      report.verification.commands = verification.commands;
      report.verification.skipped = verification.skipped;
      report.verification.error = verification.error;
      const failed = verification.commands.find(command => command.status !== 0 || (command.command[1] !== 'install' && command.warnings.length > 0));
      report.verification.status = !verification.error && !failed && verification.commands.length > 0 ? 'passed' : 'failed';
      if (failed) report.verification.error = failed.warnings.length > 0 && failed.status === 0
        ? `${failed.command.join(' ')} reported warnings: ${failed.warnings.join('; ')}`
        : `${failed.command.join(' ')} failed${failed.stderr ? `: ${failed.stderr}` : ` (exit status ${failed.status ?? 'unknown'})`}`;
    } else if (options.verify) {
      report.verification.error = 'Skipped because policy checks failed';
    }
    const passed = report.policy.passed && (!options.verify || report.verification.status === 'passed');
    report.status = passed ? (options.verify ? 'verified' : report.status) : 'failed';
  } catch (error) {
    report.status = 'failed';
    const message = bounded(error instanceof Error ? error.message : String(error));
    if (stage === 'scaffold') { report.scaffold.status = 'failed'; report.scaffold.error = message; }
    if (stage === 'codex') { report.codex.status = 'failed'; report.codex.error = message; }
    if (stage === 'policy') report.policy.error = message;
    if (stage === 'verification') { report.verification.status = 'failed'; report.verification.error = message; }
  }
  let assurance: AssuranceResult;
  if (options.assurance === false) assurance = { status: 'not-tested', evidence: 'disabled by --no-assurance' };
  else if (options.assuranceRunner) {
    const bin = resolveAssuranceBin();
    assurance = bin ? runAssurance(output, options.assuranceRunner) : { status: 'not-tested', evidence: 'spfx-assurance not found on PATH; set SPFX_ASSURANCE_BIN to enable independent checks' };
  } else assurance = runAssurance(output);
  report.evidence = buildEvidence(report, assurance);
  writeFileSync(join(output, 'factory-report.json'), JSON.stringify(report, null, 2) + '\n');
  return report;
}
