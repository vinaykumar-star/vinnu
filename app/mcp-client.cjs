// A stdio coding agent runs this client with Node. No Electron or npm dependencies.
const fs = require("node:fs");
const net = require("node:net");
const path = require("node:path");
const keys = ["pageup", "pagedown"];
const descriptor = "vinnu-session.json";
function exchange(session, key) {
  return new Promise((resolve) => {
    if (!session || Date.now() >= session.expires || !keys.includes(key))
      return resolve(false);
    const socket = net.createConnection({ path: session.endpoint });
    const finish = (ok) => {
      socket.destroy();
      resolve(ok);
    };
    socket.setTimeout(35000, () => finish(false));
    socket.on("error", () => finish(false));
    socket.on("close", () => resolve(false));
    socket.once("connect", () =>
      socket.write(JSON.stringify({ token: session.token, key }) + "\n"),
    );
    socket.once("data", (chunk) => finish(chunk.toString() === "ok\n"));
  });
}
async function serve() {
  let session,
    initialized = false;
  try {
    session = JSON.parse(
      fs.readFileSync(path.join(__dirname, descriptor), "utf8"),
    );
  } catch {}
  const tool = {
    name: "vinnu_navigate",
    description:
      "Request a single Page Up or Page Down in the foreground app. Requires approval in Vinnu. Returns no screen contents.",
    inputSchema: {
      type: "object",
      properties: { key: { type: "string", enum: keys } },
      required: ["key"],
      additionalProperties: false,
    },
  };
  const lines = require("node:readline").createInterface({
    input: process.stdin,
    crlfDelay: Infinity,
  });
  const write = (value) => process.stdout.write(JSON.stringify(value) + "\n");
  for await (const line of lines) {
    if (line.length > 65536) continue;
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      write({
        jsonrpc: "2.0",
        id: null,
        error: { code: -32700, message: "Invalid JSON" },
      });
      continue;
    }
    if (message?.jsonrpc !== "2.0" || message.id == null) continue;
    const { id, method, params } = message;
    const reply = (result) => write({ jsonrpc: "2.0", id, result });
    const fail = (code, message) =>
      write({ jsonrpc: "2.0", id, error: { code, message } });
    if (method === "initialize") {
      const v = params?.protocolVersion;
      initialized = true;
      reply({
        protocolVersion: [
          "2024-11-05",
          "2025-03-26",
          "2025-06-18",
          "2025-11-25",
        ].includes(v)
          ? v
          : "2025-11-25",
        capabilities: { tools: {} },
        serverInfo: { name: "vinnu", version: "1.0.0" },
      });
    } else if (method === "ping") reply({});
    else if (!initialized) fail(-32600, "Initialize first");
    else if (method === "tools/list") reply({ tools: [tool] });
    else if (method === "tools/call") {
      const args = params?.arguments;
      if (
        params?.name !== tool.name ||
        !keys.includes(args?.key) ||
        Object.keys(args).length !== 1
      ) {
        fail(-32602, "Unsupported command");
        continue;
      }
      const ok = await exchange(session, args.key).catch(() => false);
      reply({
        isError: !ok,
        content: [
          {
            type: "text",
            text: ok
              ? "Navigation key dispatched."
              : "No confirmed action. Check foreground focus, approval and the Vinnu session. Do not retry automatically.",
          },
        ],
      });
    } else fail(-32601, "Unknown method");
  }
}
if (require.main === module)
  serve().catch(() => {
    process.exitCode = 1;
  });
module.exports = { exchange, descriptor, keys };
