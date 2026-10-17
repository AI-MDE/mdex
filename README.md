# MDEX — the MDE application runtime

This repository is organized as a development monorepo. The **publishable package** lives under `packages/runtime/`; integration and reference applications belong under `examples/` and are **not** part of the npm tarball.

- `npm install`: install workspaces.
- `npm run build`: compile the runtime.
- `npm test`: run runtime unit tests.
- `npm run pack:check`: inspect the exact npm package manifest before publishing.

Publish **only from** `packages/runtime/` (or `npm publish -w @ai-mde/runtime`). Never publish the workspace root.

## Reference application import

The original HR-Prototype X is still in [AI-MDE/hr-prototypex](https://github.com/AI-MDE/hr-prototypex). Import it with full history into `examples/hr-prototype/` using `git subtree add --prefix=examples/hr-prototype https://github.com/AI-MDE/hr-prototypex.git main` from this branch. The GitHub connector cannot transfer Git objects between independent repositories; the subtree import must run in a Git environment with access to both private repositories. Do not use `--squash` if preserving history.

Then update the example's package dependency to `"@ai-mde/runtime": "file:../../../packages/runtime"` or use npm workspace resolution, replace its `mde runtime` startup with a direct runtime entrypoint, and run integration and browser tests before merging to main. Do not archive the original until all tests pass.
