import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { buildEvidence, runAssurance, renderEvidence } from './evidence';
import { main } from './cli';

const baseReport = { status: 'scaffolded' as const, spec: {} as never, scaffold: { status: 'ok' as const }, codex: { invoked: false, status: 'not-requested' as const }, policy: { mode: 'read-only' as const, passed: true, findings: [] }, verification: { status: 'not-requested' as const }, generatedAt: '', limitations: [] };
const withBin = (fn: () => void) => { const old = process.env.SPFX_ASSURANCE_BIN; process.env.SPFX_ASSURANCE_BIN = '/tmp/spfx-assurance'; try { fn(); } finally { if (old === undefined) delete process.env.SPFX_ASSURANCE_BIN; else process.env.SPFX_ASSURANCE_BIN = old; } };

test('missing assurance is not-tested and actionable', () => {
  const result = runAssurance('/tmp/project', () => { const error = new Error('missing') as NodeJS.ErrnoException; error.code = 'ENOENT'; throw error; });
  assert.equal(result.status, 'not-tested');
  assert.match(result.evidence, /SPFX_ASSURANCE_BIN/);
});

test('assurance report is copied verbatim and temp JSON is outside output', () => withBin(() => {
  const root = mkdtempSync('/tmp/factory-evidence-'); const output = join(root, 'out'); const raw = JSON.stringify({ tool: { name: 'spfx-assurance' }, status: 'warning', future: { accepted: true } }); let temp = '';
  const result = runAssurance(output, (command, args) => { if (args[0] === '--help') return { status: 0 }; temp = args[args.indexOf('--json') + 1]; require('node:fs').mkdirSync(require('node:path').dirname(temp), { recursive: true }); require('node:fs').writeFileSync(temp, raw); return { status: 1 }; });
  assert.equal(result.status, 'warning'); assert.ok(!temp.startsWith(output)); assert.equal(readFileSync(join(output, 'factory-evidence/assurance.json'), 'utf8'), raw);
}));

test('invalid assurance reports degrade to not-tested', () => withBin(() => {
  for (const [raw, status] of [['garbage', 0], [JSON.stringify({ tool: { name: 'other' }, status: 'verified' }), 0], [JSON.stringify({ tool: { name: 'spfx-assurance' }, status: 'verified' }), 2]] as const) {
    const result = runAssurance('/tmp/project', (command, args) => { if (args[0] === '--help') return { status: 0 }; require('node:fs').writeFileSync(args[args.indexOf('--json') + 1], raw); return { status }; });
    assert.equal(result.status, 'not-tested');
  }
}));

test('tenant remains not-tested and status precedence ignores not-tested', () => {
  const report = buildEvidence(baseReport, { status: 'warning', evidence: 'warning' });
  assert.equal(report.status, 'warning'); assert.equal(report.checks.find(check => check.id === 'TENANT')?.status, 'not-tested');
  assert.doesNotMatch(JSON.stringify(report.checks.find(check => check.id === 'TENANT')), /tenant.*(verified|validated|passed)/i);
  assert.equal(buildEvidence(baseReport, { status: 'blocked', evidence: 'blocked' }).status, 'blocked');
});

test('inspect is read-only and handles old reports', () => {
  const dir = mkdtempSync('/tmp/factory-inspect-'); require('node:fs').writeFileSync(join(dir, 'factory-report.json'), JSON.stringify({ status: 'scaffolded' })); const before = statSync(dir).mtimeMs;
  const oldLog = console.log; let output = ''; console.log = value => { output += value; }; try { assert.equal(main(['inspect', '--output', dir]), 0); } finally { console.log = oldLog; }
  assert.match(output, /Evidence: not present/); assert.equal(statSync(dir).mtimeMs, before);
});

test('renderEvidence includes every check and disclaimer', () => {
  const markdown = renderEvidence({ evidence: buildEvidence(baseReport, { status: 'verified', evidence: 'ok' }) } as typeof baseReport & { evidence: ReturnType<typeof buildEvidence> });
  for (const id of ['SCAFFOLD', 'CODEX', 'POLICY', 'LOCAL', 'ASSURANCE', 'TENANT']) assert.match(markdown, new RegExp(id));
  assert.match(markdown, /not tenant validation/);
});
