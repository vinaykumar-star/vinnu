// Run the real speech server from a build or an unpacked app. It transcribes a
// public recording and never opens the microphone.
//   npm run test:whisper -- [path to the whisper folder]
const assert = require("node:assert/strict");
const { fork } = require("node:child_process");
const { createHash } = require("node:crypto");
const path = require("node:path");
const { setTimeout: delay } = require("node:timers/promises");
const { WhisperServer, programs } = require("../app/whisper");
const { transcribe, usePackagedWhisper } = require("../app/local-services");

const sample = {
  // President Kennedy's inaugural address, from the pinned whisper.cpp source.
  url: "https://raw.githubusercontent.com/ggml-org/whisper.cpp/96ec4d9823e9d0211944172da35f9f29134af990/samples/jfk.wav",
  sha256: "59dfb9a4acb36fe2a2affc14bacbee2920ff435cb13cc314a08c13f66ba7860e",
};
const folder = path.resolve(
  process.argv[2] ||
    path.join(
      __dirname,
      "../vendor/whisper",
      require("./native-build").os + "-" + process.arch,
    ),
);

async function main() {
  setTimeout(() => {
    console.error("Speech test timed out");
    process.exit(1);
  }, 360000).unref();
  const res = await fetch(sample.url, { signal: AbortSignal.timeout(30000) });
  const data = Buffer.from(await res.arrayBuffer());
  assert.equal(createHash("sha256").update(data).digest("hex"), sample.sha256);
  const clip = "data:audio/wav;base64," + data.toString("base64");
  for (const program of programs(process.platform)) {
    const server = new WhisperServer(folder, { list: [program] });
    assert(server.available(), "Incomplete speech files in " + folder);
    usePackagedWhisper(server);
    try {
      const { signal } = new AbortController();
      let start = performance.now();
      console.log("Starting", program);
      const url = await server.start();
      console.log("Ready", program);
      const startup = Math.round(performance.now() - start);
      // Anything that doesn't know the address must not reach the server.
      const root = new URL("/", url);
      for (const name of ["health", "inference", "load"])
        assert.equal(
          (
            await fetch(new URL(name, root), {
              signal: AbortSignal.timeout(10000),
            })
          ).status,
          404,
        );
      start = performance.now();
      // Follow the exact path used by an OpenAI text and vision model.
      const { OpenAI } = require("../app/openai");
      const client = new OpenAI(
        "unused",
        { model: "gpt-6.1-terra", language: "en" },
        (target, init) => {
          assert.equal(target, url + "/inference");
          assert.equal(init.headers?.Authorization, undefined);
          return fetch(target, init);
        },
      );
      await client.voiceReady();
      const text = await client.speech.transcript(clip, signal);
      client.close();
      const elapsed = Math.round(performance.now() - start);
      assert.match(text, /ask not what your country can do for you/i);
      console.log(
        `${program} started in ${startup} ms and transcribed 11 s in ${elapsed} ms`,
      );
      const child = server.child;
      child.kill("SIGKILL");
      for (let wait = 0; server.url; wait++) {
        assert(wait < 250, "Server did not exit after SIGKILL");
        await delay(20);
      }
      assert.match(await transcribe(clip, fetch, signal, "en"), /ask not/i);
      assert.notEqual(server.child.pid, child.pid);
    } finally {
      server.close();
    }
  }
  console.log("A stopped server restarts on the next request");

  // Simulate a crash. The parent gets no chance to clean up after itself.
  const parent = fork(__filename, [folder], {
    env: { ...process.env, VINNU_WHISPER_PARENT: "1" },
  });
  const pid = await new Promise((resolve, reject) => {
    parent.once("message", resolve);
    parent.once("exit", () => reject(Error("The test app exited early.")));
  });
  parent.kill("SIGKILL");
  for (let wait = 0; alive(pid); wait++) {
    if (wait > 100) {
      process.kill(pid);
      throw Error("The speech server outlived Vinnu.");
    }
    await delay(50);
  }
  console.log("The server exits when Vinnu is force quit");
}
function alive(pid) {
  try {
    return process.kill(pid, 0);
  } catch {
    return false;
  }
}
async function parent() {
  const server = new WhisperServer(folder);
  await server.start();
  process.send(server.child.pid);
  setInterval(() => {}, 1000);
}
(process.env.VINNU_WHISPER_PARENT ? parent() : main()).catch((e) => {
  console.error(e);
  process.exit(1);
});
