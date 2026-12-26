# arcanada-shared

Reusable cross-project modules for the projects of Arcanada, the
Laboratory of Autonomous Systems and Technologies (LAST), prepared as
independent packages under the [`@arcanada`](https://www.npmjs.com/org/arcanada)
npm scope.

The laboratory runs on a single stack (NestJS, TypeScript, Zod, pino,
Redis, React) and re-implements the same building blocks across many repos.
This monorepo extracts those building blocks once, so a security fix, a
dependency bump, or a new pattern rolls out everywhere at once.

> **Boundary.** Public repository, no secrets, no project-specific folder
> structure — implementation only. Secret configuration and proprietary
> business logic stay in the private project repositories.

## Packages

| Package                                                               | Description                                                                                  | Status                             |
| --------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | ---------------------------------- |
| [`@arcanada/tsconfig`](packages/tsconfig)                             | Shared TypeScript base configs (`base` / `nestjs` / `react`).                                | in this repository, not on npm yet |
| [`@arcanada/eslint-config`](packages/eslint-config)                   | Flat ESLint config factories (`nestjs()` / `react()`).                                       | in this repository, not on npm yet |
| [`@arcanada/jev-decision-templates`](packages/jev-decision-templates) | English JEV decision templates, state whitelists/deny-list, and `validate(template, state)`. | in this repository, not on npm yet |
| [`@arcanada/layout-search`](packages/layout-search)                   | Substring filter tolerant of a wrong EN/RU keyboard layout, with limited Chinese pinyin.     | in this repository, not on npm yet |

More packages (`@arcanada/throttle`, `@arcanada/nest-common`,
`@arcanada/logger`, `@arcanada/ui`, …) land as the laboratory extracts further
duplicated code.

## Development

```bash
pnpm install
pnpm build      # tsc --build across all packages
pnpm test       # workflow-policy node:test + package Vitest suites
pnpm lint       # eslint + prettier --check
```

Requires Node `>=22.14.0` and pnpm `>=11`. Shared dev-dependency versions are
pinned once in `pnpm-workspace.yaml` under `catalog:`.

## Releasing

Versioning is handled by [Changesets](https://github.com/changesets/changesets)
(independent versioning per package). Add a changeset when you change a
published package:

```bash
pnpm changeset
```

On merge to `main`, the release workflow opens a Version PR; merging it
publishes the changed packages to npm from our own runner with a repository
secret. npm accepts Trusted Publishing and provenance only from GitHub-hosted
runners, so packages carry no provenance attestation. A registry preflight
fails closed before publish when an allowlisted package has not completed the
one-time operator bootstrap documented in [`.changeset/README.md`](.changeset/README.md).

## About

Laboratory website: <https://arcanada.ai/en/>. Contact: mail@arcanada.ai.

Project page: <https://arcanada.ai/en/ecosystem/shared-component-library>.

## License

[MIT](LICENSE)
