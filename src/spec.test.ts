import test from 'node:test'; import assert from 'node:assert/strict'; import { validateSpec } from './spec';
const good = { name:'document-review', componentName:'Document Review', description:'Read-only dashboard', template:'webpart-react', spfxVersion:'latest', libraryName:'document-review', mode:'read-only', requirements:['Show documents','Filter by owner'], dataSources:[{kind:'sharepoint-rest',description:'Library'}] };
test('validates the contract', () => assert.equal(validateSpec(good).name, 'document-review'));
test('accepts exact SPFx versions', () => assert.equal(validateSpec({...good, spfxVersion:'1.23.2'}).spfxVersion, '1.23.2'));
for (const [field, value] of [['name','Bad Name'],['libraryName','../bad'],['template','x'],['mode','write'],['spfxVersion','1.2'],['requirements',[]]] as [string, unknown][]) test(`rejects ${field}`, () => assert.throws(() => validateSpec({...good, [field]:value}), /Invalid spec/));
test('rejects unknown fields and control characters', () => assert.throws(() => validateSpec({...good, extra:true}), /unknown field/));
