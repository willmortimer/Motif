# motif-wordmark

**Mode:** refinement (typographic) — wordmarks and logotypes in source.

Wordmarks live in design modules like any other mark: edit paths, spacing, and variant args in code. Motif renders and inspects; it does not provide a live letterspacing GUI.

- Keep lettering geometry in the module; use variants for weight, case, and tracking presets.
- Inspect bounds and color reports with `motif inspect --json` before locking a variant.
- Compare wordmark lockups on boards before identity export.

Do not import untraced web fonts from random repos without license review. Do not publish wordmark packages to npm or invent placeholder brand names for demos.