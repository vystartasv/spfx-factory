import { readFileSync } from 'node:fs';
export type Mode = 'read-only' | 'writable';
export interface DataSource { kind: string; description: string }
export interface UiSpec { layout: string; controls: string[]; states: string[] }
export interface FactorySpec { name: string; componentName: string; description: string; template: 'webpart-react'; spfxVersion: string; libraryName: string; mode: Mode; requirements: string[]; dataSources: DataSource[]; ui?: UiSpec; dataShape?: string; acceptanceCriteria?: string[] }
const keys = new Set(['name','componentName','description','template','spfxVersion','libraryName','mode','requirements','dataSources','ui','dataShape','acceptanceCriteria']);
const kebab = /^[a-z0-9]+(?:-[a-z0-9]+)*$/; const semver = /^(?:latest|\d+\.\d+\.\d+)$/; const controls = /[\u0000-\u001f\u007f]/; const traversal = /(?:^|[\\/])\.\.(?:[\\/]|$)/;
export function validateSpec(value: unknown): FactorySpec {
  const errors: string[] = [];
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Spec must be a JSON object');
  const input = value as Record<string, unknown>;
  for (const key of Object.keys(input)) if (!keys.has(key)) errors.push(`unknown field "${key}"`);
  const stringField = (key: string) => { const v = input[key]; if (typeof v !== 'string' || !v.trim()) { errors.push(`${key} must be a non-empty string`); return ''; } if (controls.test(v)) errors.push(`${key} contains control characters`); if (traversal.test(v)) errors.push(`${key} must not contain path traversal`); return v; };
  const name = stringField('name'), componentName = stringField('componentName'), description = stringField('description'), template = stringField('template'), spfxVersion = stringField('spfxVersion'), libraryName = stringField('libraryName'), mode = input.mode === undefined ? 'read-only' : stringField('mode');
  if (name && !kebab.test(name)) errors.push('name must be lower kebab-case'); if (libraryName && !kebab.test(libraryName)) errors.push('libraryName must be lower kebab-case'); if (spfxVersion && !semver.test(spfxVersion)) errors.push('spfxVersion must be latest or major.minor.patch'); if (template && template !== 'webpart-react') errors.push('template must be webpart-react'); if (mode && mode !== 'read-only' && mode !== 'writable') errors.push('mode must be read-only or writable');
  const requirements = input.requirements; if (!Array.isArray(requirements) || requirements.length < 1 || requirements.length > 12) errors.push('requirements must contain 1-12 items');
  const cleanRequirements = Array.isArray(requirements) ? requirements.map((v, i) => { if (typeof v !== 'string' || !v.trim()) { errors.push(`requirements[${i}] must be a non-empty string`); return ''; } if (controls.test(v) || traversal.test(v)) errors.push(`requirements[${i}] contains unsafe text`); return v; }) : [];
  const sources = input.dataSources; if (!Array.isArray(sources) || sources.length > 8) errors.push('dataSources must contain 0-8 items');
  const cleanSources = Array.isArray(sources) ? sources.map((source, i) => { if (!source || typeof source !== 'object' || Array.isArray(source)) { errors.push(`dataSources[${i}] must be an object`); return { kind: '', description: '' }; } const item = source as Record<string, unknown>; if (Object.keys(item).some(k => k !== 'kind' && k !== 'description')) errors.push(`dataSources[${i}] has unknown fields`); const kind = typeof item.kind === 'string' && item.kind.trim() ? item.kind : (errors.push(`dataSources[${i}].kind must be a non-empty string`), ''); const desc = typeof item.description === 'string' && item.description.trim() ? item.description : (errors.push(`dataSources[${i}].description must be a non-empty string`), ''); if (controls.test(kind) || controls.test(desc) || traversal.test(kind) || traversal.test(desc)) errors.push(`dataSources[${i}] contains unsafe text`); return { kind, description: desc }; }) : [];
  const text = (value: unknown, label: string): string => { if (typeof value !== 'string' || !value.trim()) { errors.push(`${label} must be a non-empty string`); return ''; } if (controls.test(value) || traversal.test(value)) errors.push(`${label} contains unsafe text`); return value; };
  const textArray = (value: unknown, label: string, max: number): string[] => { if (!Array.isArray(value) || value.length > max) { errors.push(`${label} must contain 0-${max} items`); return []; } return value.map((item, i) => text(item, `${label}[${i}]`)); };
  let ui: UiSpec | undefined;
  if (input.ui !== undefined) { if (!input.ui || typeof input.ui !== 'object' || Array.isArray(input.ui)) errors.push('ui must be an object'); else { const item = input.ui as Record<string, unknown>; if (Object.keys(item).some(k => !['layout','controls','states'].includes(k))) errors.push('ui has unknown fields'); ui = { layout: text(item.layout, 'ui.layout'), controls: textArray(item.controls, 'ui.controls', 12), states: textArray(item.states, 'ui.states', 12) }; } }
  const dataShape = input.dataShape === undefined ? undefined : text(input.dataShape, 'dataShape');
  let acceptanceCriteria: string[] | undefined;
  if (input.acceptanceCriteria !== undefined) { if (!Array.isArray(input.acceptanceCriteria) || input.acceptanceCriteria.length < 1 || input.acceptanceCriteria.length > 12) errors.push('acceptanceCriteria must contain 1-12 items'); else acceptanceCriteria = input.acceptanceCriteria.map((item, i) => text(item, `acceptanceCriteria[${i}]`)); }
  if (mode === 'writable') {
    const writeText = [...cleanRequirements, ...cleanSources.map(source => `${source.kind} ${source.description}`)].join(' ');
    const positive = (pattern: RegExp) => pattern.test(writeText) && !new RegExp(`\\b(?:no|not|never|without|do not|don't)(?:\\s+\\w+){0,3}\\s+${pattern.source}`, 'i').test(writeText);
    const crudOperations: Array<[string, RegExp]> = [
      ['create/add', /(?:create|add|submit|save)(?:s|ing|ed)?/i],
      ['read/list', /(?:read|list|show|view|load|fetch)(?:s|ing|ed)?/i],
      ['update/edit', /(?:update|edit|modify)(?:s|ing|ed)?/i],
      ['delete/remove', /(?:delete|remove|cancel)(?:s|ing|ed)?/i]
    ];
    const missing = crudOperations.filter(([, pattern]) => !positive(pattern)).map(([label]) => label);
    if (missing.length) errors.push(`writable mode requires explicit positive CRUD intent in requirements or dataSources; missing: ${missing.join(', ')}`);
  }
  if (errors.length) throw new Error(`Invalid spec:\n- ${errors.join('\n- ')}`);
  return { name, componentName, description, template: template as 'webpart-react', spfxVersion, libraryName, mode: mode as Mode, requirements: cleanRequirements, dataSources: cleanSources, ...(ui ? { ui } : {}), ...(dataShape !== undefined ? { dataShape } : {}), ...(acceptanceCriteria ? { acceptanceCriteria } : {}) };
}
export function readSpec(file: string): FactorySpec { try { return validateSpec(JSON.parse(readFileSync(file, 'utf8'))); } catch (error) { throw new Error(`Could not read spec ${file}: ${(error as Error).message}`); } }
