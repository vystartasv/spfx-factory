import test from 'node:test'; import assert from 'node:assert/strict'; import { generateOptions } from './cli';
test('CLI only requests verification with --verify', () => { assert.deepEqual(generateOptions(['generate']), {execute:false, verify:false}); assert.deepEqual(generateOptions(['generate','--execute','--verify']), {execute:true, verify:true}); });
