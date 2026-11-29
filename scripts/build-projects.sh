#!/usr/bin/env bash
# Build the Lean projects bundled with lean4web.
#   Usage: build-projects.sh [lean4web root, default: .]
#
#   MATHLIB=pinned (default): MathlibDemo uses exactly the Mathlib revision and
#     Lean toolchain pinned in the release's lake-manifest.json / lean-toolchain,
#     so the bundled examples match the Mathlib they were written for and every
#     build of a release is reproducible.
#   MATHLIB=latest: run upstream's leanweb-build.sh, which updates to the newest
#     Mathlib master at build time (examples may break when Mathlib moves files).
#
# Unlike upstream's server/build.sh, any failure here fails the image build.
set -euo pipefail

MATHLIB=${MATHLIB:-pinned}

# Some Lean toolchains ship a leantar for the wrong architecture (e.g. the
# v4.30.0-rc2 linux_aarch64 release contains an x86-64 leantar), which breaks
# `lake exe cache get`. Replace it with the matching build from digama0/leangz.
LEANTAR_FALLBACK_VERSION=${LEANTAR_FALLBACK_VERSION:-v0.1.19}
fix_leantar() {
  local bin
  bin="$(lean --print-prefix)/bin/leantar"
  [ -e "$bin" ] || return 0
  "$bin" --version >/dev/null 2>&1 && return 0
  echo "leantar in $(lean --print-prefix) does not run here; installing ${LEANTAR_FALLBACK_VERSION} for $(uname -m)"
  local tmp name
  tmp=$(mktemp -d)
  name="leantar-${LEANTAR_FALLBACK_VERSION}-$(uname -m)-unknown-linux-musl"
  curl -sSfL "https://github.com/digama0/leangz/releases/download/${LEANTAR_FALLBACK_VERSION}/${name}.tar.gz" \
    | tar -xz -C "$tmp"
  install -m 755 "$(find "$tmp" -type f -name leantar | head -n1)" "$bin"
  rm -rf "$tmp"
  "$bin" --version
}
cd "${1:-.}/${PROJECTS_BASE_PATH:-Projects}"

for dir in */; do
  dir=${dir%/}
  [ -f "$dir/leanweb-build.sh" ] || { echo "Skipping $dir: no leanweb-build.sh"; continue; }
  echo "=== Building $dir (MATHLIB=$MATHLIB)"
  SECONDS=0
  if [ "$dir" = MathlibDemo ] && [ "$MATHLIB" = pinned ]; then
    (
      cd "$dir"
      echo "toolchain: $(cat lean-toolchain)"
      fix_leantar
      lake exe cache get
      lake build
      lake build Batteries
    )
  else
    "./$dir/leanweb-build.sh"
  fi

  # Verify everything is actually built (upstream CI does the same check).
  if [ "$dir" = MathlibDemo ] && [ "$MATHLIB" != pinned ]; then
    # Examples may not compile against the newest Mathlib; require Mathlib itself.
    (cd "$dir" && lake build --no-build Mathlib)
  else
    (cd "$dir" && lake build --no-build)
  fi
  echo "=== Finished $dir in $((SECONDS / 60)):$((SECONDS % 60)) min"
done
