const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { setTimeout: delay } = require("node:timers/promises");
const { guide, crop } = require("../app/guide");
const { Bridge } = require("../app/bridge");
const { exchange } = require("../app/mcp-client.cjs");
const { Updates } = require("../app/updates");
test("Guide only shares a validated selection and excludes tools, history and screen", async () => {
  const rect = { x: 10, y: 20, width: 100, height: 100 };
  const image = {
    getSize: () => ({ width: 640, height: 480 }),
    toDataURL: () => {
      throw Error("Full screen exposed");
    },
    crop: (r) => {
      assert.deepEqual(r, rect);
      return { toDataURL: () => "data:image/png;base64,crop" };
    },
  };
  for (const invalid of [
    { width: 0 },
    { height: -1 },
    { x: 1.5 },
    { y: -1 },
    { x: 620 },
    { height: Infinity },
    { width: 12 },
  ])
    assert.throws(() => crop(image, { ...rect, ...invalid }));
  const text = await guide(
    {
      image,
      rect,
      key: "synthetic",
      question: "Where?",
      model: "gpt-6.1-terra",
      signal: new AbortController().signal,
    },
    async (url, init) => {
      assert.equal(init.redirect, "error");
      const payload = JSON.parse(init.body);
      assert.equal(payload.store, false);
      assert.equal(payload.tools, undefined);
      assert.equal(payload.input.length, 1);
      assert.equal(
        payload.input[0].content[1].image_url,
        "data:image/png;base64,crop",
      );
      return Response.json({
        status: "completed",
        output: [
          { type: "function_call", name: "desktop" },
          {
            type: "message",
            content: [{ type: "output_text", text: "Look left." }],
          },
        ],
      });
    },
  );
  assert.equal(text, "Look left.");
});
function openBridge(t, run) {
  const root = fs.mkdtempSync(
    path.join(require("node:os").tmpdir(), "vinnu-bridge-"),
  );
  const bridge = new Bridge(root, run);
  t.after(() => {
    bridge.close();
    fs.rmSync(root, { recursive: true, force: true });
  });
  return bridge;
}
test("local MCP pipe validates a session and requires each navigation decision", async (t) => {
  const actions = [];
  const bridge = openBridge(t, async (key) => {
    actions.push(key);
    return key === "pageup";
  });
  await bridge.start();
  const session = JSON.parse(fs.readFileSync(bridge.file));
  assert.ok(
    session.endpoint.startsWith(
      process.platform === "win32" ? "\\\\.\\pipe\\" : "/tmp/",
    ),
  );
  assert.ok(!bridge.info().config.includes(session.token));
  assert.equal(await exchange({ ...session, token: "wrong" }, "pageup"), false);
  assert.equal(await exchange(session, "enter"), false);
  assert.equal(await exchange(session, "pageup"), true);
  assert.equal(await exchange(session, "pagedown"), false);
  assert.deepEqual(actions, ["pageup", "pagedown"]);
  bridge.close();
  assert.equal(fs.existsSync(bridge.file), false);
  assert.equal(await exchange(session, "pageup"), false);
});
test("expiry revokes pending approval", async (t) => {
  let asked = false,
    stopped = false;
  const bridge = openBridge(t, async (key, signal) => {
    asked = true;
    await new Promise((r) =>
      signal.addEventListener("abort", r, { once: true }),
    );
    stopped = true;
    return false;
  });
  await bridge.start(400);
  const session = JSON.parse(fs.readFileSync(bridge.file));
  assert.equal(await exchange(session, "pageup"), false);
  await delay(50);
  assert.ok(asked && stopped);
  assert.equal(bridge.info(), null);
});
test("a real stdio MCP process lists only one restricted tool and rejects extra arguments", async (t) => {
  const actions = [];
  const bridge = openBridge(t, async (key) => {
    actions.push(key);
    return true;
  });
  await bridge.start();
  const child = spawn(process.execPath, [bridge.client], {
    windowsHide: true,
    stdio: ["pipe", "pipe", "pipe"],
  });
  const result = new Promise((res, rej) => {
    child.on("close", res);
    child.on("error", rej);
  });
  let data = "";
  child.stdout.on("data", (d) => (data += d));
  const messages = [
    ["initialize", { protocolVersion: "2025-06-18" }],
    ["tools/list"],
    [
      "tools/call",
      { name: "vinnu_navigate", arguments: { key: "pageup", extra: true } },
    ],
    ["tools/call", { name: "vinnu_navigate", arguments: { key: "pagedown" } }],
  ];
  child.stdin.end(
    messages
      .map(([method, params], i) =>
        JSON.stringify({ id: i, jsonrpc: "2.0", method, params }),
      )
      .join("\n") + "\n",
  );
  assert.equal(await result, 0);
  const replies = data
    .trim()
    .split("\n")
    .map((s) => JSON.parse(s));
  assert.equal(replies[1].result.tools.length, 1);
  assert.equal(replies[2].error.code, -32602);
  assert.equal(replies[3].result.isError, false);
  assert.deepEqual(actions, ["pagedown"]);
});
test("busy and snoozed updates wait, skip is per-version, manual checks work", async () => {
  let active = true,
    calls = 0;
  const client = new Updates({
    app: { isPackaged: true, getVersion: () => "0.1.1" },
    busy: () => active,
  });
  client.enabled = true;
  client.latest = async () => {
    calls++;
    return { version: "0.1.2", automatic: true };
  };
  await client.scan(true);
  assert.equal(calls, 0);
  active = false;
  await client.scan(true);
  assert.ok(client.defer("0.1.2", false).snoozeUntil > Date.now());
  await client.scan(true);
  assert.equal(calls, 1);
  await client.scan();
  assert.equal(client.defer("0.1.2", true).skipVersion, "0.1.2");
  await client.scan(true);
  assert.equal(client.status.phase, "skipped");
  client.latest = async () => ({ version: "0.1.3", automatic: true });
  await client.scan(true);
  assert.equal(client.status.version, "0.1.3");
  client.schedule(false);
});
