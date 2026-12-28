const { app, ipcMain, BrowserWindow, session } = require("electron");
const fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict"),
  { setTimeout: delay } = require("node:timers/promises");
const { OpenAI } = require("../app/openai");
const { usePackagedWhisper } = require("../app/local-services");
app.setPath(
  "userData",
  fs.mkdtempSync(path.join(require("node:os").tmpdir(), "vinnu-audio-")),
);
app.disableHardwareAcceleration();
app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required");
setTimeout(() => app.exit(2), 40000).unref();
app
  .whenReady()
  .then(async () => {
    const root = path.join(__dirname, "../app");
    session.defaultSession.setPermissionRequestHandler((a, b, callback) =>
      callback(false),
    );
    session.defaultSession.setDisplayMediaRequestHandler((r, callback) =>
      callback({}),
    );
    const bar = new BrowserWindow({
      show: false,
      webPreferences: {
        preload: path.join(root, "preload.js"),
        contextIsolation: true,
        sandbox: true,
        backgroundThrottling: false,
      },
    });
    let bot,
      blocks = 0;
    ipcMain.handle("settings", () => ({
      platform: "win32",
      locale: "en",
      startedAtLogin: true,
    }));
    ipcMain.handle("voice", async () => {
      await bot.voiceReady();
      return { capture: false, rate: bot.rate, micDevice: "synthetic" };
    });
    ipcMain.on("audio", (_, data) => {
      blocks++;
      assert.equal(data.byteLength, 640);
      bot.audio(data);
    });
    ipcMain.on("stop", (_, why) => console.log("Stop", why));
    const run = (s) => bar.webContents.executeJavaScript(s);
    await bar.loadFile(path.join(root, "bar.html"));
    for (const openaiAudio of [false, true]) {
      const calls = [],
        acts = [],
        completed = [];
      usePackagedWhisper(
        openaiAudio
          ? { incomplete: true }
          : { start: async () => "http://127.0.0.1:8178/test" },
      );
      bot = new OpenAI(
        "synthetic",
        {
          model: "gpt-6.1-terra",
          language: "en",
          openaiAudio,
          arm() {},
          cancel() {},
          status() {},
          act: async (steps) => {
            acts.push(steps);
          },
          done: (msg) => completed.push(msg),
          error: (msg) => {
            throw Error(msg);
          },
        },
        async (url, init) => {
          calls.push(url);
          assert.equal(
            url,
            openaiAudio
              ? "https://api.openai.com/v1/audio/transcriptions"
              : "http://127.0.0.1:8178/test/inference",
          );
          assert.equal(init.body.get("file").type, "audio/wav");
          return Response.json({ text: "scroll down" });
        },
      );
      blocks = 0;
      await run(`(async()=>{
     navigator.mediaDevices.getUserMedia=async ({audio})=>{
       if(audio.deviceId.exact!=="synthetic") throw Error("Wrong input");
       const a=window.testContext=new AudioContext({sampleRate:16000});
       const out=a.createMediaStreamDestination(), src=a.createBufferSource(),buffer=a.createBuffer(1,12000,16000);
       for(let j=0;j<12000;j++)buffer.getChannelData(0)[j]=(j%2===1?-1:1)*0.12;
       src.buffer=buffer; src.connect(out); await a.resume();src.start(a.currentTime+0.4);
       window.testTrack=out.stream.getAudioTracks()[0];return out.stream;
     };
     await beginVoice();
   })()`);
      for (let i = 0; i < 130 && !completed.length; i++) await delay(75);
      console.log({ openaiAudio, blocks, calls, completed, acts: acts.length });
      assert.equal(acts.length, 1);
      assert.equal(acts[0][0].action, "scroll");
      assert.equal(calls.length, 1);
      assert(await run("voice"));
      await run("reset();testContext.close()");
      assert.equal(await run("testTrack.readyState"), "ended");
      bot.close();
    }
    console.log(
      "Stereo input, Worklet, 16 kHz IPC, local and cloud routing, one action per command and device release passed",
    );
    app.exit(0);
  })
  .catch((e) => {
    console.error(e);
    app.exit(1);
  });
