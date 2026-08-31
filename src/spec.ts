import { readFileSync } from 'node:fs';
export type Mode = 'read-only';
export interface DataSource { kind: string; description: string }
export interface FactorySpec { name: string; componentName: string; description: string; template: 'webpart-react'; spfxVersion: string; libraryName: string; mode: Mode; requirements: string[]; dataSources: DataSource[] }
const keys = new Set(['name','componentName','description','template','spfxVersion','libraryName','mode','requirements','dataSources']);
const kebab = /^[a-z0-9]+(?:-[a-z0-9]+)*$/; const semver = /^(?:latest|\d+\.\d+\.\d+)$/; const controls = /[\u0000-\u001f\u007f]/; const traversal = /(?:^|[\\/])\.\.(?:[\\/]|$)/;
export function validateSpec(value: unknown): FactorySpec {
  const errors: string[] = [];
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Spec must be a JSON object');
  const input = value as Record<string, unknown>;
  for (const key of Object.keys(input)) if (!keys.has(key)) errors.push(`unknown field "${key}"`);
  const stringField = (key: string) => { const v = input[key]; if (typeof v !== 'string' || !v.trim()) { errors.push(`${key} must be a non-empty string`); return ''; } if (controls.test(v)) errors.push(`${key} contains control characters`); if (traversal.test(v)) errors.push(`${key} must not contain path traversal`); return v; };
  const name = stringField('name'), componentName = stringField('componentName'), description = stringField('description'), template = stringField('template'), spfxVersion = stringField('spfxVersion'), libraryName = stringField('libraryName'), mode = stringField('mode');
  if (name && !kebab.test(name)) errors.push('name must be lower kebab-case'); if (libraryName && !kebab.test(libraryName)) errors.push('libraryName must be lower kebab-case'); if (spfxVersion && !semver.test(spfxVersion)) errors.push('spfxVersion must be latest or major.minor.patch'); if (template && template !== 'webpart-react') errors.push('template must be webpart-react'); if (mode && mode !== 'read-only') errors.push('mode must be read-only');
  const requirements = input.requirements; if (!Array.isArray(requirements) || requirements.length < 1 || requirements.length > 12) errors.push('requirements must contain 1-12 items');
  const cleanRequirements = Array.isArray(requirements) ? requirements.map((v, i) => { if (typeof v !== 'string' || !v.trim()) { errors.push(`requirements[${i}] must be a non-empty string`); return ''; } if (controls.test(v) || traversal.test(v)) errors.push(`requirements[${i}] contains unsafe text`); return v; }) : [];
  const sources = input.dataSources; if (!Array.isArray(sources) || sources.length > 8) errors.push('dataSources must contain 0-8 items');
  const cleanSources = Array.isArray(sources) ? sources.map((source, i) => { if (!source || typeof source !== 'object' || Array.isArray(source)) { errors.push(`dataSources[${i}] must be an object`); return { kind: '', description: '' }; } const item = source as Record<string, unknown>; if (Object.keys(item).some(k => k !== 'kind' && k !== 'description')) errors.push(`dataSources[${i}] has unknown fields`); const kind = typeof item.kind === 'string' && item.kind.trim() ? item.kind : (errors.push(`dataSources[${i}].kind must be a non-empty string`), ''); const desc = typeof item.description === 'string' && item.description.trim() ? item.description : (errors.push(`dataSources[${i}].description must be a non-empty string`), ''); if (controls.test(kind) || controls.test(desc) || traversal.test(kind) || traversal.test(desc)) errors.push(`dataSources[${i}] contains unsafe text`); return { kind, description: desc }; }) : [];
  if (errors.length) throw new Error(`Invalid spec:\n- ${errors.join('\n- ')}`);
  return { name, componentName, description, template: template as 'webpart-react', spfxVersion, libraryName, mode: mode as Mode, requirements: cleanRequirements, dataSources: cleanSources };
}
export function readSpec(file: string): FactorySpec { try { return validateSpec(JSON.parse(readFileSync(file, 'utf8'))); } catch (error) { throw new Error(`Could not read spec ${file}: ${(error as Error).message}`); } }
