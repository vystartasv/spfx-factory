import test from 'node:test'; import assert from 'node:assert/strict'; import { mkdirSync, writeFileSync, mkdtempSync } from 'node:fs'; import { join } from 'node:path'; import { scanPolicy } from './policy';

function scan(source: string) { const root = mkdtempSync('/tmp/factory-'); mkdirSync(join(root, 'src')); writeFileSync(join(root, 'src', 'x.ts'), source); return scanPolicy(root); }
function scanMode(source: string, mode: 'read-only'|'writable') { const root = mkdtempSync('/tmp/factory-'); mkdirSync(join(root, 'src')); writeFileSync(join(root, 'src', 'x.ts'), source); return scanPolicy(root, mode); }

test('clean official scaffold-style lines pass policy', () => { assert.deepEqual(scan(`// Do not delete items; no-delete-var is an ESLint rule\nconst schema = "https://developer.microsoft.com/json-schemas/spfx/client-side-web-part-manifest.schema.json";\nconst workbench = "https://{tenant}.sharepoint.com/_layouts/15/workbench.aspx";\nconst config = { "$schema": "https://json.schemastore.org/eslintrc" };`), []); });
test('finds supported mutations and HTTP request methods', () => { const findings = scan(`items.add(x);\nitems.update(x);\nitems.delete(x);\nitems.getById(id).update(x);\nfiles.add(name, content);\nfetch(url, { method: 'POST' });\nrequest({ "method": "PATCH" });\nclient({ method: 'DELETE' });`); assert.equal(findings.filter(f => f.rule === 'mutation operation').length, 8); });
test('ignores mutation words in comments and prose', () => { assert.deepEqual(scan(`// items.delete(x), files.add(x), method: 'POST'\n/* items.add(x); method: 'PATCH' */\nconst note = "Do not use POST, PATCH, or DELETE operations.";`), []); });
test('ignores unsafe schemes in defensive validation assertions', () => { assert.deepEqual(scan(`assert.equal(getSafeHttpsUrl('javascript:alert(1)'), undefined);`), []); });
test('ignores unsafe schemes in safe URL expectations', () => { assert.deepEqual(scan(`expect(getSafeHttpsUrl('javascript:alert(1)')).toBeUndefined();`), []); });
test('finds unsafe URL schemes at executable sinks but permits ordinary HTTPS URLs', () => { const findings = scan(`const docs = "https://example.com/docs";
element.href = "javascript:alert(1)";
image.src = 'data:text/html,bad';
window.location = "vbscript:msgbox(1)";
window.open('javascript:alert(1)');
fetch('data:text/plain,bad');
request({ url: 'javascript:alert(1)' });`); assert.equal(findings.filter(f => f.rule === 'unsafe URL scheme').length, 6); });
test('finds unsafe schemes assigned to window.location.href', () => { assert.equal(scan(`window.location.href = 'javascript:alert(1)'`).filter(f => f.rule === 'unsafe URL scheme').length, 1); });
test('keeps secret, permission, and excluded-directory checks', () => { const root=mkdtempSync('/tmp/factory-'); mkdirSync(join(root,'src')); mkdirSync(join(root,'node_modules')); writeFileSync(join(root,'src','x.ts'), 'apiKey: "12345678"\nwebApiPermissionRequests: []\n'); writeFileSync(join(root,'node_modules','bad.ts'), 'items.delete(x)'); assert.deepEqual(scanPolicy(root).map(f => f.rule), ['possible secret', 'webApiPermissionRequests']); });
test('read-only mode rejects mutations by default', () => { assert.equal(scanMode('sp.web.lists.getByTitle("Requests").items.add(item);', 'read-only').length, 1); });
test('writable mode allows only the approved typed PnP mutation', () => { assert.deepEqual(scanMode('sp.web.lists.getByTitle("Requests").items.add(item);', 'writable'), []); assert.equal(scanMode('items.add(item);', 'writable')[0].rule, 'mutation operation'); });
test('writable mode covers approved item delete and explicit file add only', () => { assert.deepEqual(scanMode('sp.web.lists.getByTitle("Requests").items.getById(id).delete();', 'writable'), []); assert.equal(scanMode('files.add(name, content);', 'writable')[0].rule, 'mutation operation'); const root = mkdtempSync('/tmp/factory-'); mkdirSync(join(root, 'src')); writeFileSync(join(root, 'src', 'x.ts'), 'files.add(name, content);'); assert.deepEqual(scanPolicy(root, 'writable', 'Create/add a file to the document library'), []); });
test('writable mode still rejects unsafe URLs, secrets, permissions, and HTTP mutations', () => { const findings = scanMode('const token = "12345678";\nwebApiPermissionRequests: []\nelement.href = "javascript:bad";\nfetch(url, { method: "POST" });', 'writable'); assert.deepEqual(findings.map(f => f.rule), ['possible secret', 'webApiPermissionRequests', 'unsafe URL scheme', 'mutation operation']); });
