import { spawnSync } from 'node:child_process'; import { resolve, normalize } from 'node:path'; import { FactorySpec } from './spec';
export type Runner = (command: string, args: string[], options: { cwd?: string; input?: string }) => { status: number | null; stdout?: string; stderr?: string };
export const realRunner: Runner = (command, args, options) => spawnSync(command, args, { ...options, encoding: 'utf8' });
export function codexArgs(prompt: string): string[] { return ['exec','--sandbox','workspace-write','--approve-for-me',prompt]; }
export function validateOutputPath(path: string): string { if (!path || /[\u0000-\u001f\u007f]/.test(path) || /(?:^|[\\/])\.\.(?:[\\/]|$)/.test(path)) throw new Error('output path must be safe and must not contain path traversal'); return resolve(normalize(path)); }
export function scaffoldArgs(spec: FactorySpec, output: string): string[] { return ['create','--template',spec.template,'--library-name',spec.libraryName,'--component-name',spec.componentName,'--target-dir',output,'--spfx-version',spec.spfxVersion,'--package-manager','none']; }
export function scaffold(spec: FactorySpec, output: string, runner: Runner = realRunner): void { const result = runner('spfx', scaffoldArgs(spec, output), {}); if (result.status !== 0) throw new Error(`SPFx scaffold failed${result.stderr ? `: ${result.stderr.trim()}` : ''}`); }
