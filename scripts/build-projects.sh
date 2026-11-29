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
