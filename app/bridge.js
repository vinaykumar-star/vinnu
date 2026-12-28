const { randomBytes } = require("node:crypto");
const net = require("node:net");
const fs = require("node:fs");
const path = require("node:path");
const { descriptor, keys } = require("./mcp-client.cjs");
class Bridge {
  constructor(root, dispatch, changed = () => {}) {
    this.root = root;
    this.dispatch = dispatch;
    this.changed = changed;
    this.client = path.join(root, "vinnu-mcp.cjs");
    this.file = path.join(root, descriptor);
    this.connections = new Set();
  }
  info() {
    return this.server && this.expires > Date.now()
      ? {
          expires: this.expires,
          config: JSON.stringify(
            { mcpServers: { vinnu: { command: "node", args: [this.client] } } },
            null,
            2,
          ),
        }
      : null;
  }
  async start(duration = 600000) {
    if (this.server) throw Error("Bridge already open");
    fs.mkdirSync(this.root, { recursive: true, mode: 0o700 });
    const id = randomBytes(16).toString("hex");
    const token = randomBytes(32).toString("hex");
    const endpoint =
      process.platform === "win32"
        ? "\\\\.\\pipe\\vinnu-" + id
        : path.join(fs.mkdtempSync("/tmp/vinnu-"), "agent.sock");
    if (process.platform !== "win32") this.dir = path.dirname(endpoint);
    const server = (this.server = net.createServer((socket) => {
      this.connections.add(socket);
      const controller = new AbortController();
      socket.setTimeout(32000, () => socket.destroy());
      socket.on("error", () => socket.destroy());
      socket.on("close", () => {
        controller.abort();
        this.connections.delete(socket);
      });
      let line = "";
      socket.setEncoding("utf8");
      socket.on("data", async (chunk) => {
        line += chunk;
        if (line.length > 256) return socket.destroy();
        if (!line.includes("\n")) return;
        socket.pause();
        let msg;
        try {
          msg = JSON.parse(line);
        } catch {
          return socket.destroy();
        }
        if (
          this.server !== server ||
          this.pending ||
          Date.now() >= this.expires ||
          msg?.token !== token ||
          !keys.includes(msg.key)
        )
          return socket.destroy();
        this.pending = controller;
        const timer = setTimeout(
          () => controller.abort(),
          Math.min(30000, this.expires - Date.now()),
        );
        try {
          const result = await this.dispatch(msg.key, controller.signal);
          socket.end(
            result === true && !controller.signal.aborted ? "ok\n" : "no\n",
          );
        } catch {
          socket.destroy();
        } finally {
          clearTimeout(timer);
          if (this.pending === controller) this.pending = null;
        }
      });
    }));
    server.maxConnections = 4;
    try {
      await new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen({ path: endpoint }, resolve);
      });
      if (this.server !== server) throw Error("Cancelled");
      server.on("error", () => this.close());
      this.expires = Date.now() + duration;
      fs.copyFileSync(path.join(__dirname, "mcp-client.cjs"), this.client);
      fs.rmSync(this.file, { force: true });
      fs.writeFileSync(
        this.file,
        JSON.stringify({ token, endpoint, expires: this.expires }),
        { flag: "wx", mode: 0o600 },
      );
      this.timer = setTimeout(() => this.close(), duration);
      this.timer.unref();
      this.changed();
    } catch (e) {
      this.close();
      throw e;
    }
  }
  close() {
    if (!this.server) return;
    clearTimeout(this.timer);
    this.pending?.abort();
    for (const socket of this.connections) socket.destroy();
    this.server.close();
    this.server = null;
    try {
      fs.rmSync(this.file, { force: true });
    } catch {}
    if (this.dir) {
      try {
        fs.rmdirSync(this.dir);
      } catch {}
      this.dir = null;
    }
    this.changed();
  }
}
module.exports = { Bridge };
