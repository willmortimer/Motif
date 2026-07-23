# Determinism, Security, and Sandboxing

## Determinism goals

A render should be reproducible from:

- Source
- Configuration
- Variant
- Arguments
- Seed
- Time
- Frame
- Dimensions
- Pixel ratio
- Fonts
- Assets
- Renderer versions
- Browser version
- Export options

## Deterministic render context

Every adapter receives:

```ts
export interface RenderContext<TArgs> {
  args: Readonly<TArgs>;
  canvas: {
    width: number;
    height: number;
    pixelRatio: number;
  };
  seed: number;
  time: number;
  frame: number;
  fps: number;
  random(): number;
  asset(path: string): ResolvedAsset;
  fonts: FontRegistry;
  signal: AbortSignal;
}
```

Adapters should not call uncontrolled global randomness.

## Time control

Animation-capable adapters should render from explicit time.

```bash
motif render animated-mark --time 1.25
motif render animated-mark --frame 48 --fps 60
```

The render host should:

- Freeze or override time where possible
- Disable unrelated CSS animation
- Provide adapter-specific clocks
- Wait for a stable frame

## Font determinism

Fonts are a major source of visual drift.

Motif should:

- Resolve project font paths
- Hash font files
- Wait for font loading
- Report fallback use
- Optionally prohibit unregistered fonts
- Disable network font fetching in deterministic mode
- Record system-font usage as less portable

## Asset determinism

Assets should be:

- Resolved relative to explicit roots
- Hashed
- Decoded before readiness
- Copied or embedded according to export policy
- Rejected when external URLs are forbidden

## Network policy

Render requests support:

```text
deny
local
allow
```

### deny

No network requests.

Best for production asset generation and CI.

### local

Allow only:

- Motif server
- Explicitly approved local development origins
- Local project assets

### allow

Allow external network access.

This should be opt-in and recorded in provenance.

## Filesystem policy

The Vite server should use strict filesystem access.

Allowed roots:

- Internal gallery package
- Project design directories
- Configured asset directories
- Configured font directories

The host repository should not be broadly exposed to browser routes by default.

## Adapter trust levels

Potential model:

```text
pure
project
third-party
remote
```

### pure

No browser, no network, deterministic function.

### project

Local code in the repository.

### third-party

Installed adapter package.

### remote

External Storybook or remote render source.

Trust level can influence:

- Isolation
- Network defaults
- Filesystem access
- Process boundaries
- Warnings

## Browser isolation

DOM and WebGL adapters should run in isolated frames or pages.

Use:

- Unique render routes
- Strict origin handling
- Content-security policy where possible
- No inherited host cookies
- No host application auth state
- Explicit asset roots
- No arbitrary navigation

## Arbitrary code execution

Motif design modules are executable project code.

This is similar to:

- Vite config
- Storybook stories
- Test files
- Build scripts

The CLI must be clear that opening an untrusted Motif project can execute code.

Potential safety features:

- `--safe` mode for raw SVG only
- Project trust prompt
- Adapter allowlist
- External-process isolation
- Containerized renderer
- No-network mode
- Package-script warnings

## Safe mode

A future safe mode could permit only:

- Raw SVG
- Static local assets
- Known built-in normalization
- No executable TS/JS
- No browser scripts
- No external URLs

This is valuable for inspecting third-party repositories.

## Browser discovery

Puppeteer Core should discover browsers carefully.

Possible sources:

- Explicit config
- Environment variable
- Known platform locations
- Chrome for Testing installation
- System Chrome or Chromium
- Edge where CDP-compatible

The chosen executable and version should appear in provenance.

## Process lifecycle

The CLI must clean up:

- Ephemeral Vite servers
- Browser processes
- Pages
- WebGL contexts
- Worker threads
- Temporary files

Aborted renders should propagate `AbortSignal`.

## Resource limits

Adapters may be constrained by:

- Timeout
- Memory budget
- Maximum canvas size
- Maximum frame count
- Maximum variant count
- Maximum concurrent WebGL contexts
- Maximum external asset size

This protects both agents and humans from accidental runaway jobs.

## Cache security

Cache entries should not be trusted merely because a key exists.

The cache can record:

- Content hash
- Metadata hash
- Producer version
- Size
- Media type

Potential future safeguards:

- Checksum verification
- Cache repair
- Isolated cache namespaces
- Cleanup quotas

## External references

Vector policies should detect:

- `<image href="https://...">`
- External CSS
- Remote fonts
- External filter resources
- Linked scripts
- Data URLs
- File URLs

A strict logo policy should reject them.

## SVG safety

When displaying SVG in the gallery, sanitize or isolate it.

Risks include:

- Scripts
- Event handlers
- External resource loads
- Embedded HTML
- Malicious URLs

Raw trusted project SVG can be rendered in a sandboxed frame.

Untrusted SVG should be sanitized or rasterized before display.

## Reproducibility manifest

An export bundle should optionally include:

```text
motif-manifest.json
```

Contents:

- Source selector
- Variant
- Arguments
- Hashes
- Versions
- Outputs
- Policies
- Validation results
- Browser and renderer metadata

## CI behavior

CI should default to:

- Denied network
- Pinned dimensions
- Pinned DPR
- Registered fonts
- Explicit browser
- Strict validation
- Deterministic seeds
- No interactive prompts

## Security non-goals

Motif cannot make arbitrary repository code safe merely by loading it through Vite.

Security comes from:

- Trust decisions
- Isolation
- Capability restrictions
- Safe mode
- Explicit network and filesystem policy
- Process boundaries

The documentation must not imply stronger guarantees than the implementation provides.
