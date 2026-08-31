import { FactorySpec } from './spec';

const plain = (v: string) => v.replace(/([\\`*_{}\[\]()#+.!|>~-])/g, '\\$1');

export function renderTask(spec: FactorySpec): string {
  const modeSection = spec.mode === 'read-only'
    ? '- This is a read-only solution. Do not add create, update, delete, POST, PATCH, or DELETE operations.'
    : `- This is an explicitly approved writable solution. Implement concrete create/add, read/list, update/edit, and delete/remove behavior for the stated requirements, using typed SharePoint/PnP patterns or a clearly documented deterministic local adapter boundary. Only the required CRUD operations may mutate data; do not add unrelated mutations, arbitrary HTTP methods, or generic mutation helpers.
- CRUD tests are mandatory: create, update, and delete success; validation and error paths; optimistic/concurrency or recoverable failure behavior where applicable; accessible controls; confirmation before destructive delete; and no silent failure. Local tests do not validate tenant writes, permissions, deployment, or production SharePoint behavior.`;
  return `# Factory Task

Build **${plain(spec.componentName)}**: ${plain(spec.description)}

Implement real, production-ready functionality for this web part. Do not leave starter boilerplate, placeholder data, TODO-only handlers, or an unimplemented scaffold. Add or update production source, automated tests, and README documentation.

## Requirements
${spec.requirements.map(r => `- ${plain(r)}`).join('\n')}

## Data sources
${spec.dataSources.length ? spec.dataSources.map(d => `- ${plain(d.kind)}: ${plain(d.description)}`).join('\n') : '- None specified'}

## Structured requirements
- Layout: ${spec.ui ? plain(spec.ui.layout) : 'Not specified'}
- Controls: ${spec.ui?.controls.length ? spec.ui.controls.map(plain).join(', ') : 'Not specified'}
- States: ${spec.ui?.states.length ? spec.ui.states.map(plain).join(', ') : 'Not specified'}
- Data shape: ${spec.dataShape ? plain(spec.dataShape) : 'Not specified'}
- Acceptance criteria: ${spec.acceptanceCriteria?.length ? spec.acceptanceCriteria.map(plain).join('; ') : 'Not specified'}

## Constraints and non-goals
- This generated task is authoritative: do not use git, network services, credentials or secrets, tenant actions, deployment, or external integrations.
${modeSection}
- Do not request web API permissions, use credentials/secrets, telemetry, network services, browser automation, screenshots, deployment, or tenant login.
- Do not install dependencies or run git commands; do not commit or push.
- Keep changes inside this generated project.
- Generated-project compatibility is mandatory: SPFx scaffolds may target an older TypeScript/lib configuration, so generated code must compile against the scaffold's existing target. Do not use \`Array.prototype.includes\`, \`Object.entries\`, \`flat\`/\`flatMap\`, optional modern APIs, or change \`tsconfig\`/\`lib\` to hide incompatibility. Use \`indexOf\`, explicit loops, or existing scaffold-compatible APIs.

## Acceptance checks
- Confirm every requirement is implemented with keyboard-accessible controls.
- Add production source, tests, and README updates; do not report starter boilerplate as complete.
- Add or retain an explicit \`package.json\` \`scripts.test\` entry using the official SPFx/Heft test pipeline already present in the scaffold (normally \`heft test --clean\`). Preserve the scaffold's existing official script wording; if it differs, use the installed command exactly as verified. Keep valid official SPFx \`build\` and \`package\` scripts intact. Do not invent TypeScript/compiler flags, custom test runners, or replacement build/package scripts.
- Remove every unused import and variable. Treat every TypeScript, ESLint, Sass, and packaging warning as a failure; zero warnings are required. Do not suppress warnings or weaken lint rules.
- For Jest tests of rejected async CRUD operations, use only assertions supported by the scaffold's installed Jest version: an explicit try/catch assertion or a supported \`.rejects\` matcher. Run the exact configured test script (normally \`npm test\`) before completion and leave no failing negative-path test.
- Run the exact local scripts before completion: \`npm test\`, \`npm run build\`, and \`npm run package\`.
- Never use \`void\` expressions for event handlers or async calls. Use a named handler method/function or a block-bodied callback that calls the function without \`void\`, and handle returned promises appropriately without no-void lint violations.
- Do not put literal \`javascript:\`, \`data:\`, or \`vbscript:\` strings in test source because SPFx ESLint no-script-url flags them. Test unsafe URL validation by constructing the input from fragments (for example, \`['java', 'script:...'].join('')\`) while keeping the defensive assertion.
- In every lifecycle method and event handler, explicitly handle every promise: use await in an async method, or attach .then(..., rejectionHandler) / .catch(...) in the same expression. No floating promises and no void.
- Use typed SCSS class selection, or another warning-free implementation, instead of dynamic SCSS indexing that causes TypeScript warnings.
- Add tests for production data helpers and, where practical, component behavior. Never add test-only unsafe sink code; defensive validator inputs covered by policy are the only exception.
- Leave a clear failure if a requirement cannot be verified locally.
`;
}
