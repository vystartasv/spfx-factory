# SPFx Factory MVP

Local Node 22 CLI for validating a strict SPFx requirement, invoking the official scaffold CLI, producing a bounded `FACTORY_TASK.md`, and running a static read-only policy check.

```sh
npm install
npm test
npm run build
npm run check
node lib/cli.js validate --spec specs/document-review.json
node lib/cli.js generate --spec specs/document-review.json --output ./out
node lib/cli.js generate --spec specs/document-review.json --output ./out --execute
```

Generation requires the official `spfx` command to be installed and does not install dependencies. The default mode never invokes Codex; `--execute` invokes the explicit bounded Codex command in the generated directory. No git, network, credentials, telemetry, tenant login, browser automation, deployment, screenshots, or automatic package installation are performed.

The example uses `spfxVersion: "latest"`, which the official CLI resolves as `version/latest`. An exact `major.minor.patch` is also accepted and is passed through unchanged as `--spfx-version`; it resolves as `version/<VERSION>` and therefore requires a matching official branch. If that branch is unavailable, generation fails honestly—exact versions are never silently mapped to `latest`.

The report distinguishes scaffolded, executed, verified, and failed states. Policy findings identify file and line. In read-only mode, local static checks detect likely mutation calls, executable HTTP POST/PATCH/DELETE method syntax, `webApiPermissionRequests`, likely secrets, and unsafe URL schemes (`javascript:`, `data:`, and `vbscript:`). Ordinary HTTPS documentation links, `$schema` URLs, and tenant workbench placeholders are allowed. Local static checks are not tenant validation and cannot prove runtime permissions or behavior. The scanner excludes dependencies and generated/build directories.
