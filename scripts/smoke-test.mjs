// Smoke test, run *inside* the container (Node >= 22 has a global WebSocket):
//   docker exec -i <container> node --input-type=module - < scripts/smoke-test.mjs
// Checks the web UI, the projects API and that each project's Lean server
// answers an LSP `initialize` request over the websocket.
const base = "http://localhost:" + (process.env.PORT ?? 8080);

function fail(msg) {
  console.error("SMOKE TEST FAILED: " + msg);
  process.exit(1);
}

const index = await fetch(base + "/");
if (index.status !== 200) fail(`GET / returned ${index.status}`);
console.log("GET / -> 200");

const res = await fetch(base + "/api/projects");
if (res.status !== 200) fail(`GET /api/projects returned ${res.status}`);
const projects = await res.json();
const folders = projects.map((p) => p.folder ?? p.name);
console.log("projects:", JSON.stringify(folders));
if (!projects.length) fail("no projects");

function lspInitialize(folder) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(base.replace(/^http/, "ws") + "/websocket/" + folder);
    const timer = setTimeout(() => {
      ws.close();
      reject(new Error(`${folder}: no LSP response within 180s`));
    }, 180_000);
    ws.onopen = () =>
      ws.send(
        JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "initialize",
          // No `rootUri: null`: lean4web calls .replace() on it and drops the message.
          params: { processId: null, capabilities: {} },
        }),
      );
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id !== 1) return;
      clearTimeout(timer);
      ws.close();
      if (msg.result?.capabilities) resolve(msg.result.serverInfo);
      else reject(new Error(`${folder}: bad initialize response ${ev.data}`));
    };
    ws.onerror = () => {
      clearTimeout(timer);
      reject(new Error(`${folder}: websocket error`));
    };
  });
}

for (const p of projects) {
  const folder = p.folder ?? p.name;
  try {
    const info = await lspInitialize(folder);
    console.log(`${folder}: Lean server OK ${JSON.stringify(info ?? {})}`);
  } catch (e) {
    fail(e.message);
  }
}
console.log("SMOKE TEST PASSED");
