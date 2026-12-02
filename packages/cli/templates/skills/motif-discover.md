# motif-discover

**Mode:** orientation — map what already exists before editing.

Motif is substrate for render, compare, inspect, validate, and export. You edit ordinary source files (design modules, boards, recipes); Motif is not a vector GUI and does not own a canvas pen tool.

- Run `motif list --json` and `motif inspect <selector> --schema --json` to learn designs, variants, and boards.
- Use selectors `design/variant`, `tag:<name>`, and `status:<name>`.
- Read `motif.config.ts`; treat `.motif/` as generated cache unless an export recipe targets elsewhere.

Discover only. Do not scrape third-party product repositories for “reference brands,” invent placeholder company names, or publish packages to npm.