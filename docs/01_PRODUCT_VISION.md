# Product Vision

## One-line description

Motif is a repository-local visual design harness that lets humans and coding agents author, compare, inspect, and export brand identity assets and other graphics as code.

## Product category

Motif occupies a space between:

- Storybook
- A code-first brand-identity workbench
- A deterministic rendering pipeline
- A screenshot and visual-inspection harness
- A production asset exporter
- An agent tool protocol

It is not principally a drawing program. It provides the environment in which an agent can behave like a visual designer through repeated evidence-based iteration.

## Core problem

A model can generate SVG markup, but good identity work requires more than syntactically valid vectors.

A serious iteration loop needs:

- Better abstractions than manual path strings
- Multiple graphics libraries for different effects
- Rapid creation of large variant spaces
- Human-comprehensible comparison views
- Machine-readable render results
- Deterministic screenshots
- Reproducible procedural generation
- Small-size previews
- Vector-safety checks
- Export recipes for application and web use
- A stable way to promote, reject, and preserve candidates

Without those pieces, an agent tends to produce one SVG, inspect it loosely, and make brittle edits. Motif makes the work systematic.

## Primary users

### Coding agents

The first-class user is a coding agent operating inside a repository.

It should be able to:

- Discover the available designs and variants
- Read the authoring schema
- Edit a design source
- Render one variant
- Render a matrix
- Capture a contact sheet
- Inspect structured output
- Compare candidates
- Validate production constraints
- Export final assets
- Know exactly where outputs were written

The agent should not need to click around a UI or guess a browser port.

### Human developers and designers

The human-facing gallery should make the agent's work understandable and easy to direct.

A human should be able to:

- Open a fast local URL
- Browse all design candidates
- Compare marks and lockups
- Change parameters
- Pin or promote candidates
- View actual-size previews
- Check light and dark contexts
- Export chosen assets
- Review the provenance and validation results

### Repository maintainers

A maintainer should be able to add Motif without changing the application's primary stack.

The tool should work cleanly in:

- JavaScript and TypeScript repositories
- Rust and Tauri repositories
- Python repositories
- Swift and Apple-platform repositories
- Go repositories
- Nix-managed repositories
- Monorepos
- Mixed-language repositories

## Product thesis

The tool becomes powerful because it does not attempt to invent one universal graphics API.

Instead, it:

1. Supports many authoring systems.
2. Normalizes their outputs.
3. Adds deterministic orchestration.
4. Makes variants first-class.
5. Provides a fast gallery.
6. Gives agents a strict CLI and JSON protocol.
7. Exports production artifacts.

The product's coherence comes from the normalized artifact and orchestration layers, not from forcing every design through one DSL.

## Core product statement

> Motif is not a collection of graphics libraries. It is a deterministic orchestration layer over graphics libraries.

## Naming

**Motif** is the product name.

Advantages:

- Broad enough for marks, icons, lockups, diagrams, and graphic systems
- Feels like a technical workbench
- Works well as a CLI command
- Does not limit the project to logos

## Product boundaries

### In scope

- Logos and icon marks
- Wordmarks and lockups
- Brand identity boards
- App icons
- Favicons
- Social cards
- README hero graphics
- Product diagrams
- Color and typography specimens
- Application mockups
- Generative graphics
- Static frames from animated graphics
- Storybook-based visual artifacts
- Production export packages

### Out of scope for the core

- General-purpose vector editing
- A Figma competitor
- Freehand drawing
- Collaborative cloud canvas
- A generic UI component documentation platform
- Full video editing
- Full 3D scene authoring
- An embedded model chat product
- A proprietary visual format that traps output inside Motif

## Success criteria

Motif succeeds when this loop feels natural:

```text
The agent creates twenty serious candidates
→ the gallery displays them instantly
→ the agent and human narrow them to four
→ the agent captures a comparison board
→ the human selects one
→ Motif validates it
→ final web and application assets are generated
```

The final production asset should remain usable without Motif.

## Long-term opportunity

The same architecture can expand beyond brand marks while preserving the original focus.

Potential future domains:

- Architecture diagrams
- Technical illustrations
- Product screenshot composition
- Documentation graphics
- Design-token specimens
- Data-visualization artifacts
- Lightweight motion identity
- Marketing asset families
- App Store and Play Store screenshot sets
- Design-system visual tests

The expansion should happen through adapters, boards, recipes, and policies rather than by bloating the core renderer.
