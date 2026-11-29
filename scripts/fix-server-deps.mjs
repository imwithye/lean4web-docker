// Upstream lean4web's server/index.mjs imports packages that are only declared
// in client/package.json (e.g. `vscode-ws-jsonrpc`). Installing just the server
// workspace (`npm ci --workspace server`) then leaves them out and the server
// crashes with ERR_MODULE_NOT_FOUND.
//
// This script adds every bare import of server/*.mjs that is missing from
// server/package.json, using the exact version pinned in package-lock.json, and
// keeps the lockfile's workspace entry in sync so `npm ci` still accepts it.
//
// Usage: node fix-server-deps.mjs /app
import fs from "node:fs";
import path from "node:path";
import { builtinModules } from "node:module";

const root = path.resolve(process.argv[2] ?? ".");
const serverDir = path.join(root, "server");
const pkgPath = path.join(serverDir, "package.json");
const lockPath = path.join(root, "package-lock.json");

const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
const lock = JSON.parse(fs.readFileSync(lockPath, "utf8"));
const declared = new Set(Object.keys(pkg.dependencies ?? {}));
const builtins = new Set(builtinModules);

const importRe =
  /(?:^|[^\w$.])(?:import\s+(?:[\w*{}\s,$]+\s+from\s+)?|import\s*\(\s*|from\s+|require\s*\(\s*)["']([^"']+)["']/g;

const imported = new Set();
for (const file of fs.readdirSync(serverDir)) {
  if (!/\.(mjs|cjs|js)$/.test(file)) continue;
  const src = fs.readFileSync(path.join(serverDir, file), "utf8");
  for (const [, spec] of src.matchAll(importRe)) {
    if (spec.startsWith(".") || spec.startsWith("/") || spec.startsWith("node:")) continue;
    const parts = spec.split("/");
    const name = spec.startsWith("@") ? parts.slice(0, 2).join("/") : parts[0];
    if (!builtins.has(name)) imported.add(name);
  }
}

const added = [];
for (const name of [...imported].sort()) {
  if (declared.has(name)) continue;
  const entry = lock.packages?.[`node_modules/${name}`];
  if (!entry?.version) {
    console.error(`fix-server-deps: ${name} is imported but not in package-lock.json`);
    process.exit(1);
  }
  const range = entry.version;
  pkg.dependencies = { ...(pkg.dependencies ?? {}), [name]: range };
  const ws = lock.packages?.server;
  if (ws) ws.dependencies = { ...(ws.dependencies ?? {}), [name]: range };
  // The package must be installed for production, not only as a dev dep.
  if (entry.dev) delete entry.dev;
  added.push(`${name}@${range}`);
}

if (added.length) {
  fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + "\n");
  fs.writeFileSync(lockPath, JSON.stringify(lock, null, 2) + "\n");
  console.log(`fix-server-deps: added ${added.join(", ")}`);
} else {
  console.log("fix-server-deps: nothing to add");
}
