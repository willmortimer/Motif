# motif-explore

**Mode:** exploration — widen the search space before committing.

Edit sources in the repo; use Motif to render and compare candidates. Motif does not become a drag-and-drop vector editor — exploration happens through variants, matrices, boards, and diffs on code-authored designs.

- Branch with `defineVariant`, `motif matrix`, and `motif board` to compare layouts side by side.
- Use `motif diff` and baselines to see visual drift without mutating approved variants silently.
- Tag exploratory work (`status:candidate`) until a critique pass narrows the set.

Prefer local renders and receipts. Do not bulk-clone external repos for ideas, fabricate demo brands, or ship npm releases from this workflow.