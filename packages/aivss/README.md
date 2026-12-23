# @arcanada/aivss

Calculates OWASP AIVSS 1.0 severity on your own machine, from one JSON file with
the evidence. It uses no network. It gives the same scores as the official
reference calculator 1.5.0 for the ten published ASI examples.

This package is private and is not published to npm.

```sh
pnpm --filter @arcanada/aivss build
node packages/aivss/dist/cli.js packages/aivss/examples/asi07.evidence.json
```

- [Reference](docs/reference.md): the file format, the rules, the result, and
  the sources.
- [Example evidence](examples/asi07.evidence.json) and
  [its result](examples/asi07.result.json).
- [Third-party notices](THIRD_PARTY_NOTICES.md).

A severity score grants no permission and approves no action.
