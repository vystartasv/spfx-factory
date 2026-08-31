#!/usr/bin/env node
import { readSpec } from './spec'; import { generate } from './generate';
function arg(args: string[], name: string): string { const i = args.indexOf(name); if (i < 0 || !args[i + 1]) throw new Error(`Missing ${name}`); return args[i + 1]; }
export function generateOptions(args: string[]) { return { execute: args.includes('--execute'), verify: args.includes('--verify') }; }
export function main(args = process.argv.slice(2)): number { try { const command = args[0]; const spec = readSpec(arg(args, '--spec')); if (command === 'validate') { console.log('Valid spec'); return 0; } if (command !== 'generate') throw new Error('Usage: spfx-factory validate|generate --spec <file> [--output <dir>] [--execute] [--verify]'); const report = generate(spec, arg(args, '--output'), generateOptions(args)); console.log(JSON.stringify(report, null, 2)); return report.status === 'failed' || !report.policy.passed ? 1 : 0; } catch (error) { console.error((error as Error).message); return 1; } }
if (require.main === module) process.exitCode = main();
