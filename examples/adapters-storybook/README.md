# Storybook CSF-simple bridge fixture

Minimal Motif project using `@motif/adapter-storybook` (`adapter: "storybook-csf"`).

## Render

```bash
pnpm --filter @motif/example-adapters-storybook exec motif render story-fixture/Primary --format svg --json --root .
```

Or from the monorepo root:

```bash
pnpm motif render story-fixture/Primary --format svg --json --root examples/adapters-storybook
```

## Tests

```bash
pnpm --filter @motif/adapter-storybook test
pnpm --filter @motif/example-adapters-storybook test
```
