# lean4web-docker

Docker image for [lean4web](https://github.com/leanprover-community/lean4web),
the Lean 4 web editor.

The image is **always built from an upstream release tag** (e.g. `v0.2.2`), never from `main`.
A GitHub Actions workflow checks for a new upstream release every day and
publishes it to GHCR.

## Usage

```sh
docker run -d -p 8080:8080 ghcr.io/imwithye/lean4web:latest
# or pin a release
docker run -d -p 8080:8080 ghcr.io/imwithye/lean4web:v0.2.2
```

Open http://localhost:8080.

### Image tags

| tag               | meaning                                                      |
| ----------------- | ------------------------------------------------------------ |
| `latest`          | latest upstream release (linux/amd64 + linux/arm64)          |
| `vX.Y.Z`          | that upstream release (most recent build)                    |
| `vX.Y.Z-YYYYMMDD` | that release, built on that date                             |

### Mathlib version

By default (`MATHLIB=pinned`) the `MathlibDemo` project uses **exactly the Mathlib
revision and Lean toolchain pinned in the lean4web release** (`lake-manifest.json`,
`lean-toolchain`), so the bundled examples work and rebuilding a release gives the
same Mathlib. For v0.2.2 that is Lean `v4.30.0-rc2`.

Upstream's own build script instead updates to the newest Mathlib master. You can
get that with `--build-arg MATHLIB=latest`, but the bundled examples may then fail
when Mathlib moves files (e.g. `Mathlib.Logic.Basic` became
`Mathlib.Basic.Logic.Basic` in Aug 2026).

## Build locally

```sh
docker build --build-arg LEAN4WEB_VERSION=v0.2.2 -t lean4web:v0.2.2 .

# Smaller image without Mathlib (only the "Stable Lean" project)
docker build --build-arg LEAN4WEB_VERSION=v0.2.2 --build-arg WITH_MATHLIB=false -t lean4web:v0.2.2-nomathlib .
```

## Configuration

| env                             | default    | description                                          |
| ------------------------------- | ---------- | ---------------------------------------------------- |
| `PORT`                          | `8080`     | HTTP port                                            |
| `NO_BWRAP`                      | `true`     | Bubblewrap is disabled; the container is the sandbox |
| `VITE_COLLAB`                   | (upstream) | Collaboration feature                                |
| `SSL_CRT_FILE` / `SSL_KEY_FILE` | —          | Serve HTTPS directly (mount the files)               |

Since Lean runs without bubblewrap inside the container, consider running it
with resource limits, e.g. `--memory 8g --cpus 4 --pids-limit 512`, and
behind a reverse proxy.

## Publishing a specific release

Actions → *Build & publish image* → *Run workflow*, enter a tag such as `v0.2.1`.
Only tags that are real upstream **releases** are accepted.

## Patches applied to upstream

- `scripts/fix-server-deps.mjs`: upstream's `server/package.json` does not list
  every package `server/index.mjs` imports (e.g. `vscode-ws-jsonrpc`), so a
  server-only install crashes with `ERR_MODULE_NOT_FOUND`. The script adds the
  missing ones at the versions pinned in `package-lock.json`.
- `scripts/build-projects.sh`: builds the Lean projects (pinned Mathlib by
  default) and, unlike upstream's `server/build.sh`, fails the image build if any
  project is not fully built.
- `leantar`: the Lean `v4.30.0-rc2` linux_aarch64 toolchain (pinned by
  lean4web v0.2.2) ships an x86-64 `leantar`, so the Mathlib cache cannot be
  unpacked on arm64. `build-projects.sh` replaces it with the matching aarch64
  build from [digama0/leangz](https://github.com/digama0/leangz) when needed.
- CI runs `scripts/smoke-test.mjs` against each architecture's image (web UI,
  `/api/projects`, and an LSP `initialize` per project) before tagging it.
