# Storybook CSF-simple bridge fixture

Minimal Motif project using `@motif/adapter-storybook` (`adapter: "storybook-csf"`).

Includes:

- `story-fixture` — CSF-simple `defineStorybookCsfDesign`
- `portable-fixture` — Portable Stories–style `composePortableStory`

## Render

```bash
pnpm motif render story-fixture/Primary --format svg --json --root examples/adapters-storybook
pnpm motif render portable-fixture/Primary --format svg --json --root examples/adapters-storybook
```

## Capture an existing Storybook

```bash
pnpm motif capture --url "http://127.0.0.1:6006/iframe.html?id=button--primary" --json --root examples/adapters-storybook
```

## Tests

```bash
pnpm --filter @motif/adapter-storybook test
pnpm --filter @motif/example-adapters-storybook test
```
