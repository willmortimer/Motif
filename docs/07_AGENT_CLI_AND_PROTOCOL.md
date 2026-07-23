# Agent CLI and Protocol

## Principle

The command line is the primary interface for coding agents.

The gallery is important, but an agent should be able to complete the entire workflow without manually interacting with it.

## Command surface

### Project lifecycle

```bash
motif init
motif dev
motif doctor
motif clean
```

### Discovery

```bash
motif list
motif designs
motif variants <design>
motif boards
motif inspect <selector> --schema
```

### Rendering

```bash
motif render <selector>
motif capture <selector>
motif matrix <design>
motif board <board>
```

### Analysis

```bash
motif inspect <selector>
motif diff <left> <right>
motif diff <selector> --against-baseline
motif validate <selector>
motif graph
motif baseline update|status
motif ci
```

### Agents

```bash
motif mcp
```

### Export

```bash
motif export <recipe>
motif export <selector> --format svg,png,webp
```

## Selectors

Examples:

```text
tilde-mark
tilde-mark/Signal
tilde-mark/StrokeStudy/strokeWidth-96_cap-round
boards/identity-comparison
file:designs/logo.svg
tag:featured
status:candidate
```

Selectors should be unambiguous and shell friendly.

## Machine-output rules

When `--json` is present:

- stdout contains exactly one JSON document or JSON Lines stream when explicitly requested
- no colors
- no banners
- no progress bars
- no prose
- diagnostics go to stderr
- errors still return structured JSON
- exit codes remain meaningful

## Exit-code categories

Suggested categories:

```text
0  success
2  invalid CLI usage
3  project configuration error
4  design discovery error
5  render failure
6  validation failure
7  export failure
8  browser unavailable
9  policy or security violation
10 cache corruption
```

Exact codes may change, but categories should remain stable.

## List output

```bash
motif list --json
```

```json
{
  "ok": true,
  "projectRoot": "/repo",
  "designs": [
    {
      "id": "tilde-mark",
      "title": "Tilde Mark",
      "adapter": "svg-jsx",
      "file": "designs/tilde-mark.design.tsx",
      "variants": 8,
      "tags": [
        "brand",
        "mark"
      ]
    }
  ],
  "boards": [
    {
      "id": "identity-comparison",
      "title": "Identity Comparison",
      "file": "designs/boards/identity-comparison.board.tsx"
    }
  ]
}
```

## Inspect output

```bash
motif inspect tilde-mark/Signal --json
```

```json
{
  "ok": true,
  "designId": "tilde-mark",
  "variantId": "Signal",
  "adapter": "svg-jsx",
  "artifact": {
    "kind": "vector",
    "width": 1024,
    "height": 1024,
    "viewBox": [
      0,
      0,
      1024,
      1024
    ],
    "vectorSafe": true,
    "containsRasterImages": false,
    "containsExternalReferences": false
  },
  "visualBounds": {
    "x": 172,
    "y": 338,
    "width": 686,
    "height": 388
  },
  "colors": [
    {
      "value": "#17283a",
      "usage": "background"
    },
    {
      "value": "#f5f1e8",
      "usage": "primary-stroke"
    },
    {
      "value": "#48dc87",
      "usage": "accent"
    }
  ],
  "warnings": []
}
```

## Schema output

```bash
motif inspect tilde-mark --schema --json
```

The response should include:

- Argument definitions
- Defaults
- Min/max/step
- Enum values
- Canvas defaults
- Adapter capabilities
- Available variants
- Applicable policies

## Render output

```bash
motif render \
  tilde-mark/Signal \
  --format svg,png,webp \
  --size 1024 \
  --json
```

```json
{
  "ok": true,
  "designId": "tilde-mark",
  "variantId": "Signal",
  "cacheHit": false,
  "artifacts": [
    {
      "format": "svg",
      "path": ".motif/output/tilde-mark/Signal.svg",
      "width": 1024,
      "height": 1024,
      "sha256": "b3412f370b991e54fe60cd6071b46883"
    },
    {
      "format": "png",
      "path": ".motif/output/tilde-mark/Signal.png",
      "width": 1024,
      "height": 1024,
      "sha256": "83e1ac7c7cc43d207d801082db742ed2"
    },
    {
      "format": "webp",
      "path": ".motif/output/tilde-mark/Signal.webp",
      "width": 1024,
      "height": 1024,
      "sha256": "7b938516528bcc73c585a50430cb6d9a"
    }
  ],
  "inspection": {
    "vectorSafe": true,
    "containsRasterImages": false,
    "containsExternalReferences": false,
    "visualBounds": {
      "x": 172,
      "y": 338,
      "width": 686,
      "height": 388
    }
  }
}
```

## Capture behavior

`capture` is for browser-rendered surfaces and gallery routes.

```bash
motif capture \
  tilde-mark/Signal \
  --viewport 1440x1200 \
  --element canvas \
  --transparent \
  --json
```

The CLI should:

1. Resolve the project.
2. Start an ephemeral Vite server if needed.
3. Discover or launch the browser.
4. Open a stable render route.
5. Wait for the readiness contract.
6. Capture the requested viewport or element.
7. Return the output path and metadata.
8. Stop the ephemeral server.

## Stable render URLs

Examples:

```text
http://127.0.0.1:<port>/render/tilde-mark/Signal
http://127.0.0.1:<port>/board/identity-comparison
http://127.0.0.1:<port>/gallery/design/tilde-mark
```

The agent should not need to parse the human gallery to find a render surface.

## Matrix generation

```bash
motif matrix tilde-mark \
  --arg strokeWidth=48,64,80,96 \
  --arg cap=round,square \
  --contact-sheet \
  --json
```

The result should include:

- Resolved generated variants
- Render statuses
- Cache hits
- Contact-sheet path
- Failed combinations
- Validation summaries

## Diff command

Initial comparison modes:

```bash
motif diff candidate-a candidate-b --mode pixel
motif diff candidate-a candidate-b --mode alpha
motif diff candidate-a candidate-b --mode bounds
motif diff candidate-a candidate-b --mode perceptual
```

Structured output should include:

- Dimensions
- changed-pixel count
- changed-pixel percentage
- bounding box of differences
- perceptual hash distance
- generated diff-image path

## Validation

```bash
motif validate tilde-mark/Signal --policy logo --json
```

Example error:

```json
{
  "ok": false,
  "valid": false,
  "errors": [
    {
      "code": "RASTER_IN_VECTOR_ASSET",
      "message": "The logo contains an embedded 1024×1024 PNG."
    }
  ],
  "warnings": [
    {
      "code": "THIN_STROKE_AT_TARGET_SIZE",
      "message": "A 1.4px effective stroke may disappear at 16px."
    }
  ]
}
```

## Agent workflow

Recommended loop:

```text
1. motif list --json
2. motif inspect <design> --schema --json
3. edit design source
4. motif render <candidate> --json
5. inspect image and structured metadata
6. motif matrix or board
7. compare candidates
8. mark selected candidate as featured/final
9. motif validate
10. motif export
```

## Generated agent instructions

`motif init` should generate an `AGENTS.md` describing:

- Commands
- File locations
- How to use JSON mode
- Deterministic rendering rules
- Prohibited edits
- Output paths
- Promotion and rejection conventions
- Validation requirements

## MCP

`@motif/mcp` and `motif mcp` wrap the same CLI service layer over stdio (no separate render logic).

Tools:

```text
list_designs
get_design_schema
render_design
render_board
inspect_artifact
compare_artifacts
validate_artifact
export_recipe
```

Cursor / VS Code / GitHub templates: [`packages/editor-bundle`](../packages/editor-bundle/README.md).

## CI mode

CI should support:

```bash
motif validate --all
motif baseline update
motif diff <selector> --against-baseline --json
motif ci --json
motif export brand
```

`motif ci` writes a PR artifact bundle under `.motif/ci/<stamp>/`:

- `summary.json` — validation + annotations + board graph
- `graph.json` — machine-readable board dependency graph
- `annotations.json` — candidate notices + validation failures
- board SVG exports when available

Potential CI artifacts:

- Identity board
- Candidate matrix
- Validation report
- Diff images
- Export bundle
- Provenance manifest
- Baseline diffs
- Annotation payload for PR bots

## Completion and discoverability

Shell completions should be generated for:

- bash
- zsh
- fish
- PowerShell

The CLI should support:

```bash
motif completion zsh
```

## Error quality

Errors should answer:

- What failed?
- Which design and variant?
- Which adapter?
- At what stage?
- Which source file?
- Was the browser involved?
- Can the failure be retried?
- What is the likely fix?

This is critical for agents, which need actionable failures rather than stack traces alone.
