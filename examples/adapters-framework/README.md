# Framework adapters example

Demonstrates Motif Phase 5 framework bridges:

- `@motif/adapter-react`
- `@motif/adapter-vue`
- `@motif/adapter-svelte`
- `@motif/adapter-solid`
- Explicit host Vite aliases via `hostIntegration` / `motifHostPlugin`

```bash
pnpm --filter @motif/example-adapters-framework test
pnpm motif list --json --root examples/adapters-framework
pnpm motif render react-mark/Primary --format svg --json --root examples/adapters-framework
pnpm motif graph --json --root examples/adapters-framework
```

Host app Vite (opt-in):

```ts
import { motifHostPlugin } from "@motif/vite-plugin";

export default {
  plugins: [motifHostPlugin({ root: process.cwd() })],
};
```
