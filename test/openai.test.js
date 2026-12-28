const test = require("node:test");
const assert = require("node:assert/strict");
const { OpenAI, Google } = require("../app/openai");
const { endpoint } = require("../app/local-services");
const { defaults } = require("../app/providers");

const stream = (...events) =>
  new Response(
    events
      .map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`)
      .join(""),
    { headers: { "Content-Type": "text/event-stream" } },
  );
const completed = (...output) => ({
  type: "response.completed",
  response: { status: "completed", output },
});
const message = (text) => ({
  type: "message",
  role: "assistant",
  content: [{ type: "output_text", text }],
});
const call = (steps, id = "call-1") => ({
  type: "function_call",
  status: "completed",
  call_id: id,
  name: "desktop",
  arguments: JSON.stringify({ steps }),
});
const reasoning = { type: "reasoning", id: "rs_1", encrypted_content: "xx" };
function client(request, overrides = {}) {
  const log = { done: [], errors: [], statuses: [], acts: [] };
  let frames = 0;
  const bot = new OpenAI(
    "synthetic",
    {
      model: defaults.openai,
      preferences: "Be brief.",
      arm() {},
      cancel() {},
      status: (text) => log.statuses.push(text),
      frame: async () => "data:image/jpeg;base64,frame" + ++frames,
      act: async (steps) => void log.acts.push(steps),
      error: (text) => log.errors.push(text),
      done: (text) => log.done.push(text),
      ...overrides,
    },
    request,
  );
  return { bot, log };
}

test("OpenAI gets the Responses format, with storage off and reasoning replayed", async () => {
  const bodies = [];
  const { bot, log } = client(async (url, init) => {
    assert.equal(url, "https://api.openai.com/v1/responses");
    assert.equal(init.redirect, "error");
    assert.equal(init.headers.Authorization, "Bearer synthetic");
    const body = JSON.parse(init.body);
    bodies.push(body);
    return bodies.length === 1
      ? stream(completed(reasoning, call([{ action: "scroll", dy: 600 }])))
      : stream(
          { type: "response.output_text.delta", delta: "Fin" },
          { type: "response.output_text.delta", delta: "ished" },
          completed(message("Finished")),
        );
  });
  await bot.ask("Go down twice");
  assert.deepEqual(log.errors, []);
  assert.deepEqual(log.acts, [[{ action: "scroll", dy: 600 }]]);
  assert.deepEqual(log.done, ["Finished"]);
  assert(log.statuses.includes("Fin"));
  const [first, second] = bodies;
  assert.equal(first.store, false);
  assert.equal(first.parallel_tool_calls, false);
  assert.match(first.instructions, /Be brief\./);
  assert.equal(first.tools[0].name, "desktop");
  assert.deepEqual(first.input[0].content, [
    { type: "input_text", text: "Go down twice" },
    { type: "input_image", image_url: "data:image/jpeg;base64,frame1" },
  ]);
  assert.deepEqual(second.input.slice(1, 4), [
    reasoning,
    call([{ action: "scroll", dy: 600 }]),
    { type: "function_call_output", call_id: "call-1", output: "Executed" },
  ]);
  // Only the newest screen is sent again.
  assert(!JSON.stringify(second.input).includes("frame1"));
  assert(JSON.stringify(second.input).includes("frame2"));
});

test("OpenAI replies that stop early, fail or ask for two actions never act", async () => {
  const act = call([{ action: "scroll", dy: 600 }]);
  for (const events of [
    [{ type: "response.output_item.done", item: act }],
    [{ type: "response.failed", response: { error: { message: "secret" } } }],
    [{ type: "response.incomplete" }],
    [{ type: "error", message: "secret" }],
    [completed({ ...act, status: "incomplete" })],
    [completed(act, call([{ action: "scroll", dy: 1 }], "call-2"))],
    [completed({ ...act, name: "shell" })],
    [completed({ ...act, arguments: '{"steps":[{"action":"nope"}]}' })],
    [completed()],
  ]) {
    const { bot, log } = client(async () => stream(...events), {
      act: assert.fail,
    });
    await bot.ask("Do it");
    assert.equal(log.errors.length, 1);
    assert(!log.errors[0].includes("secret"));
    assert.deepEqual(log.done, []);
  }
});

test("Stop during an OpenAI reply drops the action", async () => {
  let release;
  const { bot, log } = client(
    async () => {
      await new Promise((resolve) => (release = resolve));
      return stream(completed(call([{ action: "scroll", dy: 600 }])));
    },
    { act: assert.fail },
  );
  const asked = bot.ask("Do it");
  while (!release) await new Promise((resolve) => setImmediate(resolve));
  bot.interrupt();
  release();
  await asked;
  assert.deepEqual([log.done, log.errors], [[], []]);
});

test("OpenAI and Google only get the words, never the recording", async () => {
  for (const Client of [OpenAI, Google]) {
    const sent = [];
    const bot = new Client(
      "synthetic",
      {
        model: "mock",
        preferences: "",
        arm() {},
        cancel() {},
        status() {},
        frame: async () => "data:image/jpeg;base64,AA==",
        act: assert.fail,
        error: assert.fail,
        done() {},
      },
      async (url, init) => {
        if (url === endpoint("whisper") + "/inference")
          return Response.json({ text: "What is this page about?" });
        assert.equal(url, Client.endpoint);
        sent.push(init.body);
        return Client === OpenAI
          ? stream(completed(message("A budget")))
          : new Response(
              'data: {"choices":[{"index":0,"delta":{"role":"assistant","content":"A budget"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n',
              { headers: { "Content-Type": "text/event-stream" } },
            );
      },
    );
    await bot.ask(null, "data:audio/wav;base64,YXVkaW8=");
    assert.equal(sent.length, 1);
    assert.match(sent[0], /What is this page about/);
    assert(!sent[0].includes("YXVkaW8="));
  }
});

const { wave } = require("../app/speech");
const { usePackagedWhisper } = require("../app/local-services");
const clip = wave(Buffer.alloc(32000, 8), 16000);
test("Terra uses packaged speech by default, with no API key or frame sent to Whisper", async (t) => {
  const url = "http://127.0.0.1:8178/secret";
  usePackagedWhisper({ start: async () => url });
  t.after(() => usePackagedWhisper(null));
  const calls = [];
  const { bot, log } = client(
    async (target, init) => {
      calls.push(target);
      assert.equal(init.headers, undefined);
      return Response.json({ text: "scroll down." });
    },
    { model: "gpt-6.1-terra", language: "en" },
  );
  await bot.voiceReady();
  await bot.ask(null, clip);
  assert.deepEqual(log.errors, []);
  assert.deepEqual(calls, [url + "/inference"]);
  assert.equal(log.acts[0][0].action, "scroll");
});
test("opt-in cloud dictation sends just one complete clip then sends only text and image to Terra", async (t) => {
  usePackagedWhisper({ incomplete: true });
  t.after(() => usePackagedWhisper(null));
  const requests = [];
  const { bot, log } = client(
    async (url, init) => {
      requests.push(url);
      assert.equal(init.redirect, "error");
      assert.equal(init.headers.Authorization, "Bearer synthetic");
      if (requests.length === 1) {
        assert.equal(init.body.get("model"), "gpt-transcribe");
        assert.equal(init.body.get("file").type, "audio/wav");
        return Response.json({ text: "Describe the two panels on my screen" });
      }
      const body = JSON.parse(init.body);
      assert.equal(body.model, "gpt-6.1-terra");
      assert.equal(
        body.input[0].content[0].text,
        "Describe the two panels on my screen",
      );
      assert.doesNotMatch(init.body, /data:audio/);
      return stream(completed(message("Panels")));
    },
    { model: "gpt-6.1-terra", openaiAudio: true },
  );
  await bot.voiceReady();
  for (let i = 0; i < 50; i++) bot.audio(Buffer.alloc(640, 8));
  for (let i = 0; i < 36; i++) bot.audio(Buffer.alloc(640));
  assert.equal(requests.length, 0);
  for (let i = 0; i < 5; i++) bot.audio(Buffer.alloc(640));
  for (let i = 0; i < 40 && !log.done.length && !log.errors.length; i++)
    await new Promise((r) => setImmediate(r));
  assert.deepEqual(log.errors, []);
  assert.deepEqual(log.done, ["Panels"]);
  assert.deepEqual(requests, [
    "https://api.openai.com/v1/audio/transcriptions",
    "https://api.openai.com/v1/responses",
  ]);
});
test("transcription denials cannot leak responses, retry or act", async () => {
  for (const status of [401, 403, 404, 429, 500]) {
    let count = 0;
    const { bot, log } = client(
      async () => {
        count++;
        return new Response("sensitive backend message", { status });
      },
      { openaiAudio: true },
    );
    await bot.ask(null, clip);
    assert.equal(count, 1);
    assert.match(log.errors[0], /offline speech/);
    assert.doesNotMatch(log.errors[0], /sensitive/);
    assert.deepEqual(log.acts, []);
  }
});
test("a stop transcript or cancellation before transcription ends never acts", async () => {
  for (const cancel of [false, true]) {
    let stopped = false;
    const { bot, log } = client(
      async () => {
        if (cancel) bot.close();
        return Response.json({ text: cancel ? "scroll down" : "Stop." });
      },
      { openaiAudio: true, stopVoice: () => (stopped = true) },
    );
    await bot.ask(null, clip);
    assert.equal(stopped, !cancel);
    assert.deepEqual(log.acts, []);
    assert.deepEqual(log.errors, []);
  }
});
test("offline speech rejects unfamiliar requests without contacting a model", async () => {
  let count = 0;
  const { bot, log } = client(
    async (url) => {
      assert.ok(url.startsWith("http://127.0.0.1:"));
      count++;
      return Response.json({ text: "Compare the two features" });
    },
    { offlineCommands: true, language: "en" },
  );
  await bot.ask(null, clip);
  assert.equal(count, 1);
  assert.match(log.done[0], /Local command/);
  assert.deepEqual(log.acts, []);
});

test("metadata and odd-sized chunks do not cause a valid long command to be discarded", () => {
  const { suspicious } = require("../app/speech");
  const words =
    "please select the option on the left and scroll down three screens";
  const audio = Buffer.from(
    wave(Buffer.alloc(4 * 32000), 16000).split(",")[1],
    "base64",
  );
  const extra = Buffer.alloc(12);
  extra.write("LIST");
  extra.writeUInt32LE(3, 4);
  const result = Buffer.concat([
    audio.subarray(0, 36),
    extra,
    audio.subarray(36),
  ]);
  result.writeUInt32LE(result.length - 8, 4);
  const clip = () => "data:audio/wav;base64," + result.toString("base64");
  assert.equal(suspicious(words, clip()), false);
  result.writeUInt32LE(3200, 52);
  assert.equal(suspicious(words, clip()), true);
  result.writeUInt32LE(0xffffffff, 40);
  assert.equal(suspicious(words, clip()), true);
});
