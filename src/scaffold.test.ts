import test from 'node:test'; import assert from 'node:assert/strict'; import { codexArgs, scaffoldArgs, scaffold, validateOutputPath } from './scaffold'; import { validateSpec } from './spec';
const spec = validateSpec({name:'x',componentName:'X',description:'x',template:'webpart-react',spfxVersion:'latest',libraryName:'x',mode:'read-only',requirements:['x'],dataSources:[]});
const exactSpec = validateSpec({...spec, spfxVersion:'1.2.3'});
test('builds latest argv', () => assert.deepEqual(scaffoldArgs(spec, '/tmp/out'), ['create','--template','webpart-react','--library-name','x','--component-name','X','--target-dir','/tmp/out','--spfx-version','latest','--package-manager','none']));
test('builds exact argv', () => assert.deepEqual(scaffoldArgs(exactSpec, '/tmp/out'), ['create','--template','webpart-react','--library-name','x','--component-name','X','--target-dir','/tmp/out','--spfx-version','1.2.3','--package-manager','none']));
test('builds exact Codex argv without a positional prompt', () => assert.deepEqual(codexArgs(), ['exec','-m','gpt-5.6-luna','--skip-git-repo-check','--dangerously-bypass-approvals-and-sandbox','--ignore-user-config','--ignore-rules','--ephemeral']));
test('injects runner and reports failure', () => { let seen: string[] = []; assert.throws(() => scaffold(spec, '/tmp/out', (c, a) => { seen=[c,...a]; return {status:1,stderr:'no'}; }), /SPFx scaffold failed/); assert.equal(seen[0], 'spfx'); });
test('rejects traversal output', () => assert.throws(() => validateOutputPath('../out'), /path traversal/));
