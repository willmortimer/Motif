#!/usr/bin/env bash
# install-motif.sh — provision a checkout-independent Motif runtime.
#
# Destination (default):
#   ~/.local/share/motif/versions/0.4.1
#
# Layout written:
#   <runtime>/python/          synced Motif Python package (no .venv)
#   <runtime>/bin/motif-svg    release binary (when cargo build succeeds)
#   <runtime>/gallery/         placeholder for built gallery assets
#   <runtime>/runtime.json     RuntimeManifest (schemaVersion 1)
#
# This script does NOT publish to npm. It does NOT require the caller to set
# PYTHONPATH — `motif serve` / the CLI set PYTHONPATH to <runtime>/python.
#
# Safe to re-run: python/ is re-synced; runtime.json is rewritten; cargo
# rebuilds overwrite bin/motif-svg when a build is available.
#
# After this script (or when uv/cargo are missing), the operator should:
#   uv sync --project <runtime>/python
#   cargo build --release --manifest-path native/motif-svg/Cargo.toml
#   cp native/motif-svg/target/release/motif-svg <runtime>/bin/motif-svg
#
# Optional env:
#   MOTIF_VERSION   pin under versions/ (default 0.4.1)
#   MOTIF_RUNTIME   override destination root entirely
#   MOTIF_REPO      Motif checkout to sync from (default: parent of scripts/)

set -euo pipefail

PIN="${MOTIF_VERSION:-0.4.1}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${MOTIF_REPO:-$SCRIPT_DIR/..}" && pwd)"

if [[ -n "${MOTIF_RUNTIME:-}" ]]; then
  mkdir -p "${MOTIF_RUNTIME}"
  RUNTIME_ROOT="$(cd "${MOTIF_RUNTIME}" && pwd)"
else
  RUNTIME_ROOT="${HOME}/.local/share/motif/versions/${PIN}"
  mkdir -p "${RUNTIME_ROOT}"
  RUNTIME_ROOT="$(cd "${RUNTIME_ROOT}" && pwd)"
fi

PYTHON_SRC="${REPO_ROOT}/python"
NATIVE_MANIFEST="${REPO_ROOT}/native/motif-svg/Cargo.toml"
NATIVE_BIN="${REPO_ROOT}/native/motif-svg/target/release/motif-svg"

if [[ ! -f "${PYTHON_SRC}/motif_server/__init__.py" ]]; then
  echo "error: Motif python package not found at ${PYTHON_SRC}" >&2
  echo "       Set MOTIF_REPO to a Motif checkout, or run from the Motif tree." >&2
  exit 1
fi

echo "Motif runtime install"
echo "  pin:      ${PIN}"
echo "  repo:     ${REPO_ROOT}"
echo "  runtime:  ${RUNTIME_ROOT}"
echo

mkdir -p "${RUNTIME_ROOT}/python" "${RUNTIME_ROOT}/bin" "${RUNTIME_ROOT}/gallery"

echo "==> Syncing python package → ${RUNTIME_ROOT}/python"
if command -v rsync >/dev/null 2>&1; then
  rsync -a --delete \
    --exclude '.venv/' \
    --exclude '__pycache__/' \
    --exclude '*.pyc' \
    --exclude '.pytest_cache/' \
    --exclude '.ruff_cache/' \
    "${PYTHON_SRC}/" "${RUNTIME_ROOT}/python/"
else
  # Portable fallback (safe re-run): replace tree except an existing .venv.
  if [[ -d "${RUNTIME_ROOT}/python/.venv" ]]; then
    TMP_VENV="$(mktemp -d "${TMPDIR:-/tmp}/motif-venv.XXXXXX")"
    mv "${RUNTIME_ROOT}/python/.venv" "${TMP_VENV}/.venv"
  else
    TMP_VENV=""
  fi
  rm -rf "${RUNTIME_ROOT}/python"
  mkdir -p "${RUNTIME_ROOT}/python"
  cp -R "${PYTHON_SRC}/." "${RUNTIME_ROOT}/python/"
  rm -rf \
    "${RUNTIME_ROOT}/python/.venv" \
    "${RUNTIME_ROOT}/python/.pytest_cache" \
    "${RUNTIME_ROOT}/python/.ruff_cache"
  find "${RUNTIME_ROOT}/python" -type d -name '__pycache__' -prune -exec rm -rf {} + 2>/dev/null || true
  if [[ -n "${TMP_VENV}" && -d "${TMP_VENV}/.venv" ]]; then
    mv "${TMP_VENV}/.venv" "${RUNTIME_ROOT}/python/.venv"
    rm -rf "${TMP_VENV}"
  fi
fi

echo
echo "==> Python dependencies"
echo "    CLI sets PYTHONPATH=${RUNTIME_ROOT}/python — you do not need to export it."
if command -v uv >/dev/null 2>&1; then
  echo "    Running: uv sync --project ${RUNTIME_ROOT}/python"
  uv sync --project "${RUNTIME_ROOT}/python"
else
  echo "    uv not found. Run:"
  echo "      uv sync --project ${RUNTIME_ROOT}/python"
fi

echo
echo "==> motif-svg (native)"
if [[ -f "${NATIVE_MANIFEST}" ]] && command -v cargo >/dev/null 2>&1; then
  echo "    Running: cargo build --release --manifest-path ${NATIVE_MANIFEST}"
  cargo build --release --manifest-path "${NATIVE_MANIFEST}"
  if [[ -f "${NATIVE_BIN}" ]]; then
    cp "${NATIVE_BIN}" "${RUNTIME_ROOT}/bin/motif-svg"
    chmod +x "${RUNTIME_ROOT}/bin/motif-svg"
    echo "    Installed ${RUNTIME_ROOT}/bin/motif-svg"
  else
    echo "    warning: expected binary missing at ${NATIVE_BIN}" >&2
  fi
else
  echo "    cargo or native crate missing. Build and copy manually:"
  echo "      cargo build --release --manifest-path ${REPO_ROOT}/native/motif-svg/Cargo.toml"
  echo "      cp ${REPO_ROOT}/native/motif-svg/target/release/motif-svg ${RUNTIME_ROOT}/bin/motif-svg"
  if [[ -f "${NATIVE_BIN}" ]]; then
    cp "${NATIVE_BIN}" "${RUNTIME_ROOT}/bin/motif-svg"
    chmod +x "${RUNTIME_ROOT}/bin/motif-svg"
    echo "    Copied existing ${NATIVE_BIN}"
  fi
fi

MANIFEST_PATH="${RUNTIME_ROOT}/runtime.json"
cat > "${MANIFEST_PATH}" <<EOF
{
  "schemaVersion": 1,
  "version": "${PIN}",
  "python": "python/.venv/bin/python",
  "motifSvg": "bin/motif-svg",
  "gallery": "gallery"
}
EOF

echo
echo "==> Wrote ${MANIFEST_PATH}"
echo
echo "Done. Use without remembering PYTHONPATH:"
echo "  export MOTIF_RUNTIME=${RUNTIME_ROOT}   # optional; pin ${PIN} is auto-discovered"
echo "  motif serve"
echo
echo "This installer never publishes to npm."
