#!/usr/bin/env bash
# install-motif.sh — provision a checkout-independent Motif runtime (0.4.2).
#
# Destination (default):
#   ~/.local/share/motif/versions/0.4.2
#
# Layout written:
#   <runtime>/runtime.json
#   <runtime>/node/packages + <runtime>/node/node_modules
#   <runtime>/python/motif_server + <runtime>/python/.venv
#   <runtime>/bin/motif-svg
#   <runtime>/gallery/
#
# Stages under versions/.staging-<pin> and renames into versions/<pin>.
# Never installs into the live pin in place. Never rewrites a published 0.4.1 tree.
# uv sync runs against the published pin path so .venv is path-stable (no .staging-).
#
# Also installs ~/.local/bin/motif (global launcher). That wrapper is a stable
# dispatcher: it walks for a Motif project / capsule pin, execs that pin's Node
# CLI, and sets MOTIF_LAUNCHER=global. It does not export MOTIF_RUNTIME (so the
# project pin is not treated as an override). It does not fall back to a git
# checkout.
#
# Optional env:
#   MOTIF_VERSION   pin under versions/ (default 0.4.2)
#   MOTIF_REPO      Motif checkout to sync from (default: parent of scripts/)
#   MOTIF_SKIP_WRAPPER  if set, skip installing ~/.local/bin/motif

set -euo pipefail

PIN="${MOTIF_VERSION:-0.4.2}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${MOTIF_REPO:-$SCRIPT_DIR/..}" && pwd)"
VERSIONS_DIR="${HOME}/.local/share/motif/versions"
STAGING="${VERSIONS_DIR}/.staging-${PIN}"
FINAL="${VERSIONS_DIR}/${PIN}"
WRAPPER_PATH="${HOME}/.local/bin/motif"

# Workspace packages required for CLI, MCP, worker, and gallery (and their @motif imports).
REQUIRED_NODE_PACKAGES=(
  cache
  cli
  contracts
  core
  gallery
  geometry
  identity
  inspector
  mcp
  motif
  project
  renderer
  service
  svg-document
  theme
  ui
  vite-plugin
)

die() {
  echo "error: $*" >&2
  exit 1
}

if [[ "${PIN}" == "0.4.1" ]]; then
  die "refusing to rewrite published runtime 0.4.1; install pin 0.4.2 (or newer) instead"
fi

if [[ -n "${MOTIF_RUNTIME:-}" ]]; then
  die "MOTIF_RUNTIME must not be set during install (refusing in-place live installs); unset it and re-run"
fi

if [[ ! -f "${REPO_ROOT}/python/motif_server/__init__.py" ]]; then
  die "Motif python package not found at ${REPO_ROOT}/python (set MOTIF_REPO to a Motif checkout)"
fi

if [[ ! -f "${REPO_ROOT}/pnpm-lock.yaml" ]]; then
  die "pnpm-lock.yaml missing at ${REPO_ROOT}"
fi

if [[ ! -f "${REPO_ROOT}/python/uv.lock" ]]; then
  die "python/uv.lock missing at ${REPO_ROOT}/python"
fi

command -v pnpm >/dev/null 2>&1 || die "pnpm is required"
command -v uv >/dev/null 2>&1 || die "uv is required"
command -v cargo >/dev/null 2>&1 || die "cargo is required"
command -v rsync >/dev/null 2>&1 || die "rsync is required"
command -v python3 >/dev/null 2>&1 || die "python3 is required"
command -v node >/dev/null 2>&1 || die "node is required"

SOURCE_COMMIT="$(git -C "${REPO_ROOT}" rev-parse HEAD 2>/dev/null || true)"
if [[ -z "${SOURCE_COMMIT}" ]]; then
  die "unable to resolve sourceCommit via git rev-parse HEAD in ${REPO_ROOT}"
fi

echo "Motif runtime install"
echo "  pin:      ${PIN}"
echo "  repo:     ${REPO_ROOT}"
echo "  staging:  ${STAGING}"
echo "  final:    ${FINAL}"
echo "  commit:   ${SOURCE_COMMIT}"
echo

rm -rf "${STAGING}"
mkdir -p "${STAGING}/bin" "${STAGING}/gallery" "${STAGING}/node/packages" "${STAGING}/python"

echo "==> Syncing python package → ${STAGING}/python"
rsync -a \
  --exclude '.venv/' \
  --exclude '__pycache__/' \
  --exclude '*.pyc' \
  --exclude '.pytest_cache/' \
  --exclude '.ruff_cache/' \
  "${REPO_ROOT}/python/" "${STAGING}/python/"

# Defer `uv sync` until after publish so pyvenv.cfg / console scripts use the
# final versions/<pin> path (not .staging-<pin>).

echo "==> Copying Node workspace → ${STAGING}/node"
cp "${REPO_ROOT}/package.json" "${STAGING}/node/package.json"
cp "${REPO_ROOT}/pnpm-lock.yaml" "${STAGING}/node/pnpm-lock.yaml"
cp "${REPO_ROOT}/pnpm-workspace.yaml" "${STAGING}/node/pnpm-workspace.yaml"
# Package tsconfigs extend ../../tsconfig.base.json. From node/packages/* that
# file is node/tsconfig.base.json. The gallery dev server fails its scan without it.
cp "${REPO_ROOT}/tsconfig.base.json" "${STAGING}/node/tsconfig.base.json"

for pkg in "${REQUIRED_NODE_PACKAGES[@]}"; do
  src="${REPO_ROOT}/packages/${pkg}"
  [[ -d "${src}" ]] || die "required package missing: packages/${pkg}"
done

# Copy every packages/* tree so the frozen lockfile importers resolve. Required
# packages above are the closure Motif actually launches; others ship as source too.
rsync -a \
  --exclude 'node_modules/' \
  --exclude 'dist/' \
  --exclude 'coverage/' \
  --exclude '.turbo/' \
  --exclude '__pycache__/' \
  "${REPO_ROOT}/packages/" "${STAGING}/node/packages/"

# examples/* are lockfile importers — stub package.json only (not full example trees).
if [[ -d "${REPO_ROOT}/examples" ]]; then
  mkdir -p "${STAGING}/node/examples"
  python3 - <<'PY' "${REPO_ROOT}" "${STAGING}/node"
import json, os, sys
repo, node_root = sys.argv[1], sys.argv[2]
examples_src = os.path.join(repo, "examples")
examples_dst = os.path.join(node_root, "examples")
for name in sorted(os.listdir(examples_src)):
    pkg_json = os.path.join(examples_src, name, "package.json")
    if not os.path.isfile(pkg_json):
        continue
    data = json.load(open(pkg_json, encoding="utf-8"))
    stub_dir = os.path.join(examples_dst, name)
    os.makedirs(stub_dir, exist_ok=True)
    stub = {
        "name": data.get("name", f"@motif/example-{name}"),
        "version": data.get("version", "0.0.0"),
        "private": True,
        "description": "Runtime stub for frozen lockfile.",
    }
    for key in (
        "dependencies",
        "devDependencies",
        "peerDependencies",
        "peerDependenciesMeta",
        "optionalDependencies",
    ):
        if key in data:
            stub[key] = data[key]
    out = os.path.join(stub_dir, "package.json")
    with open(out, "w", encoding="utf-8") as fh:
        json.dump(stub, fh, indent=2)
        fh.write("\n")
PY
fi

# apps/* may be listed in the workspace; keep an empty docs placeholder if present.
if [[ -d "${REPO_ROOT}/apps" ]]; then
  mkdir -p "${STAGING}/node/apps"
  rsync -a --exclude 'node_modules/' "${REPO_ROOT}/apps/" "${STAGING}/node/apps/"
fi

echo "==> pnpm install --frozen-lockfile (in node/)"
(
  cd "${STAGING}/node"
  pnpm install --frozen-lockfile
)

echo "==> motif-svg (cargo build --release --locked)"
NATIVE_MANIFEST="${REPO_ROOT}/native/motif-svg/Cargo.toml"
NATIVE_BIN="${REPO_ROOT}/native/motif-svg/target/release/motif-svg"
cargo build --release --locked --manifest-path "${NATIVE_MANIFEST}"
[[ -f "${NATIVE_BIN}" ]] || die "expected binary missing at ${NATIVE_BIN}"
cp "${NATIVE_BIN}" "${STAGING}/bin/motif-svg"
chmod +x "${STAGING}/bin/motif-svg"

echo "==> Gallery entry"
rsync -a \
  --exclude 'node_modules/' \
  --exclude 'dist/' \
  --exclude 'coverage/' \
  "${REPO_ROOT}/packages/gallery/" "${STAGING}/gallery/"

WORKER_REL="node/packages/service/bin/worker.mjs"
PYTHON_REL="python/.venv/bin/python"
MOTIF_SVG_REL="bin/motif-svg"
GALLERY_REL="gallery"
NODE_ROOT_REL="node"

require_path() {
  local root="$1"
  local rel="$2"
  local abs="${root}/${rel}"
  [[ -e "${abs}" ]] || die "required runtime path missing: ${rel} (under ${root})"
}

require_path "${STAGING}" "${MOTIF_SVG_REL}"
require_path "${STAGING}" "node/node_modules"
require_path "${STAGING}" "${WORKER_REL}"
require_path "${STAGING}" "${GALLERY_REL}"
[[ -f "${STAGING}/gallery/index.html" || -f "${STAGING}/gallery/package.json" ]] \
  || die "gallery entry missing (index.html or package.json)"
[[ -f "${STAGING}/python/motif_server/__init__.py" ]] \
  || die "python package missing under staging"

echo "==> Publishing ${STAGING} → ${FINAL}"
mkdir -p "${VERSIONS_DIR}"
# Replace the pin directory via staging rename (never mutate the live tree in place).
if [[ -e "${FINAL}" ]]; then
  OLD_BACKUP="${VERSIONS_DIR}/.prev-${PIN}.$$"
  mv "${FINAL}" "${OLD_BACKUP}"
  if ! mv "${STAGING}" "${FINAL}"; then
    mv "${OLD_BACKUP}" "${FINAL}"
    die "failed to publish staging runtime to ${FINAL}"
  fi
  rm -rf "${OLD_BACKUP}"
else
  mv "${STAGING}" "${FINAL}"
fi

RUNTIME_ROOT="${FINAL}"

echo "==> uv sync --locked --extra shaping (published path)"
(
  cd "${RUNTIME_ROOT}/python"
  uv sync --locked --extra shaping
)

require_path "${RUNTIME_ROOT}" "${PYTHON_REL}"
require_path "${RUNTIME_ROOT}" "${MOTIF_SVG_REL}"
require_path "${RUNTIME_ROOT}" "node/node_modules"
require_path "${RUNTIME_ROOT}" "${WORKER_REL}"
require_path "${RUNTIME_ROOT}" "${GALLERY_REL}"

if grep -q '\.staging-' "${RUNTIME_ROOT}/python/.venv/pyvenv.cfg" 2>/dev/null; then
  die "python/.venv/pyvenv.cfg still references .staging- after publish; uv sync must run on the final path"
fi

NODE_VERSION="$(node -v)"
PYTHON_VERSION="$("${RUNTIME_ROOT}/${PYTHON_REL}" -c 'import sys; print("%d.%d.%d" % sys.version_info[:3])')"
MOTIF_SVG_VERSION_JSON="$("${RUNTIME_ROOT}/${MOTIF_SVG_REL}" version 2>/dev/null || true)"
MOTIF_SVG_COMPONENT="$(
  python3 -c '
import json, sys
raw = sys.argv[1].strip()
if not raw:
    raise SystemExit("motif-svg version produced no output")
data = json.loads(raw)
resvg = data.get("resvg")
name = data.get("name")
if isinstance(resvg, str) and resvg:
    print(resvg)
elif isinstance(name, str) and name:
    print(name)
else:
    print(raw)
' "${MOTIF_SVG_VERSION_JSON}"
)"

MANIFEST_PATH="${RUNTIME_ROOT}/runtime.json"
python3 - <<PY
import json
manifest = {
  "schemaVersion": 1,
  "version": "${PIN}",
  "python": "${PYTHON_REL}",
  "motifSvg": "${MOTIF_SVG_REL}",
  "gallery": "${GALLERY_REL}",
  "nodeRoot": "${NODE_ROOT_REL}",
  "worker": "${WORKER_REL}",
  "sourceCommit": "${SOURCE_COMMIT}",
  "componentVersions": {
    "node": "${NODE_VERSION}",
    "python": "${PYTHON_VERSION}",
    "motif-svg": "${MOTIF_SVG_COMPONENT}",
  },
}
path = "${MANIFEST_PATH}"
with open(path, "w", encoding="utf-8") as fh:
  json.dump(manifest, fh, indent=2)
  fh.write("\n")
print(f"Wrote {path}")
PY

if [[ -z "${MOTIF_SKIP_WRAPPER:-}" ]]; then
  echo "==> Installing global launcher ${WRAPPER_PATH}"
  mkdir -p "$(dirname "${WRAPPER_PATH}")"
  cat > "${WRAPPER_PATH}" <<'EOF'
#!/usr/bin/env bash
# Motif global launcher — checkout-independent. Generated by scripts/install-motif.sh.
# Stable dispatcher: selects ~/.local/share/motif/versions/<pin> from the project
# capsule pin. Does not export MOTIF_RUNTIME. Does not fall back to a git checkout.
set -euo pipefail

VERSIONS_DIR="${HOME}/.local/share/motif/versions"
DEFAULT_PIN="0.4.2"

die() {
  echo "error: $*" >&2
  exit 1
}

# Parse a simple --root <dir> before choosing a version (not a full CLI parser).
WALK_START="$(pwd)"
args=("$@")
i=0
while [[ $i -lt ${#args[@]} ]]; do
  case "${args[$i]}" in
    --root)
      next_i=$((i + 1))
      if [[ $next_i -ge ${#args[@]} ]]; then
        die "Missing value for --root"
      fi
      WALK_START="${args[$next_i]}"
      break
      ;;
    --root=*)
      WALK_START="${args[$i]#--root=}"
      break
      ;;
  esac
  i=$((i + 1))
done

# Same capsule rule as findProjectRoot: motif.config.ts, or motif/motif.config.ts.
find_project_root() {
  local current
  current="$(cd "$1" 2>/dev/null && pwd)" || return 1
  while true; do
    if [[ -f "${current}/motif.config.ts" ]]; then
      printf '%s\n' "${current}"
      return 0
    fi
    if [[ -f "${current}/motif/motif.config.ts" ]]; then
      printf '%s\n' "${current}/motif"
      return 0
    fi
    local parent
    parent="$(dirname "${current}")"
    if [[ "${parent}" == "${current}" ]]; then
      return 1
    fi
    current="${parent}"
  done
}

read_project_pin() {
  local project_root="$1"
  local package_json="${project_root}/package.json"
  if [[ ! -f "${package_json}" ]]; then
    return 1
  fi
  python3 - "${package_json}" <<'PY'
import json, sys
try:
    raw = json.load(open(sys.argv[1], encoding="utf-8"))
except Exception:
    raise SystemExit(1)
motif = raw.get("motif") if isinstance(raw, dict) else None
runtime = motif.get("runtime") if isinstance(motif, dict) else None
if not isinstance(runtime, str) or not runtime.strip():
    raise SystemExit(1)
print(runtime.strip())
PY
}

PIN=""
if PROJECT_ROOT="$(find_project_root "${WALK_START}")"; then
  if PROJECT_PIN="$(read_project_pin "${PROJECT_ROOT}")"; then
    PIN="${PROJECT_PIN}"
  fi
fi
if [[ -z "${PIN}" ]]; then
  if [[ -n "${MOTIF_VERSION:-}" ]]; then
    PIN="${MOTIF_VERSION}"
  else
    PIN="${DEFAULT_PIN}"
  fi
fi

# User MOTIF_RUNTIME override: pass through unchanged; do not force a pin path.
if [[ -n "${MOTIF_RUNTIME:-}" ]]; then
  RUNTIME_ROOT="${MOTIF_RUNTIME}"
else
  RUNTIME_ROOT="${VERSIONS_DIR}/${PIN}"
  if [[ ! -d "${RUNTIME_ROOT}" ]]; then
    die "Motif runtime version ${PIN} is missing at ${RUNTIME_ROOT} (re-run scripts/install-motif.sh)"
  fi
  if [[ ! -f "${RUNTIME_ROOT}/runtime.json" ]]; then
    die "Motif runtime version ${PIN} is missing runtime.json at ${RUNTIME_ROOT}/runtime.json (re-run scripts/install-motif.sh)"
  fi
fi

MANIFEST="${RUNTIME_ROOT}/runtime.json"
if [[ ! -f "${MANIFEST}" ]]; then
  die "Motif runtime manifest missing at ${MANIFEST}"
fi

read_manifest_field() {
  local key="$1"
  python3 - "$MANIFEST" "$key" <<'PY'
import json, sys
manifest = json.load(open(sys.argv[1], encoding="utf-8"))
key = sys.argv[2]
value = manifest.get(key)
if not isinstance(value, str) or not value:
    raise SystemExit(f"missing manifest field: {key}")
print(value)
PY
}

MOTIF_SVG_REL="$(read_manifest_field motifSvg)"
WORKER_REL="$(read_manifest_field worker)"
PYTHON_REL="$(read_manifest_field python)"
VERSION="$(read_manifest_field version)"

resolve_abs() {
  local rel="$1"
  if [[ "$rel" = /* ]]; then
    printf '%s\n' "$rel"
  else
    printf '%s\n' "${RUNTIME_ROOT}/${rel}"
  fi
}

export MOTIF_VERSION="${VERSION}"
export MOTIF_LAUNCHER="global"
export MOTIF_SVG="$(resolve_abs "${MOTIF_SVG_REL}")"
export MOTIF_NODE_WORKER="$(resolve_abs "${WORKER_REL}")"
export MOTIF_PYTHON="$(resolve_abs "${PYTHON_REL}")"
# Intentionally do not export MOTIF_RUNTIME — resolveMotifRuntime treats that as a
# user override and would ignore the project pin. Pass through only if the user set it.

CLI_BIN="${RUNTIME_ROOT}/node/packages/cli/bin/motif.mjs"
if [[ ! -f "${CLI_BIN}" ]]; then
  die "Motif CLI missing at ${CLI_BIN}"
fi
if ! command -v node >/dev/null 2>&1; then
  die "node is required to run Motif"
fi
exec node "${CLI_BIN}" "$@"
EOF
  chmod +x "${WRAPPER_PATH}"
fi

echo
echo "Done. Runtime published at ${RUNTIME_ROOT}"
echo "  launcher: ${WRAPPER_PATH}"
echo "  Global launcher selects the project pin; it does not export MOTIF_RUNTIME."
echo
