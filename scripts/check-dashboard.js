// Run via node scripts/start.js scripts/check-dashboard.js [resources/app.asar/app]
const { app, BrowserWindow, ipcMain } = require("electron");
const path = require("node:path");
const fs = require("node:fs");
const assert = require("node:assert/strict");
const root = path.resolve(process.argv[2] || path.join(__dirname, "../app"));
app.disableHardwareAcceleration();
app.setPath(
  "userData",
  fs.mkdtempSync(path.join(require("node:os").tmpdir(), "vinnu-dashboard-")),
);
setTimeout(() => app.exit(2), 60000).unref();
app
  .whenReady()
  .then(async () => {
    const state = {
      configured: true,
      provider: "openai",
      model: "gpt-6.1-terra",
      packagedSpeech: true,
      voiceEnabled: true,
      windows: true,
      review: "never",
      wake: "off",
      theme: "system",
      update: { phase: "available", version: "1.0.0" },
    };
    let image, region;
    ipcMain.handle("vinnu:action", (e, op, data) => {
      if (op === "openaiAudio") state.openaiAudio = data;
      if (op === "preview") return { frame: image };
      if (op === "guide") {
        region = data.rect;
        return { answer: "Choose the button." };
      }
      return state;
    });
    const win = new BrowserWindow({
      show: false,
      width: 1100,
      height: 760,
      webPreferences: {
        preload: path.join(root, "vinnu-preload.js"),
        contextIsolation: true,
        sandbox: true,
        backgroundThrottling: false,
      },
    });
    const errors = [];
    win.webContents.on("console-message", (details) => {
      if (["error", 3].includes(details.level)) {
        console.error(details.message);
        errors.push(details.message);
      }
    });
    const run = (code) => win.webContents.executeJavaScript(code);
    await win.loadFile(path.join(root, "vinnu.html"));
    const until = async (code) => {
      for (let n = 0; n < 60; n++) {
        if (await run(code)) return;
        await new Promise((r) => setTimeout(r, 50));
      }
      throw Error("Check failed: " + code);
    };
    await until('current.provider==="openai"');
    await run('tab("voice")');
    assert(
      await run(
        '!$("openaiAudioOption").hidden&&!$("openaiAudio").checked&&$("openaiAudioHint").textContent.includes("Whisper")',
      ),
    );
    await run('$("openaiAudio").click()');
    await until("current.openaiAudio===true");
    assert(await run('!$("deferrals").hidden'));
    image = await run(
      '(()=>{let c=document.createElement("canvas");c.width=500;c.height=300;return c.toDataURL()})()',
    );
    await run('tab("guide");$("preview").click()');
    await until("!!previewImage");
    await run(
      '(()=>{const r=guideCanvas.getBoundingClientRect();startPoint={x:5,y:15};guideCanvas.onpointerup({isPrimary:true,clientX:r.left+r.width/2,clientY:r.top+r.height/2});$("question").value="How?";updateGuideButton();$("askGuide").click()})()',
    );
    await until('$("guideAnswer").textContent==="Choose the button."');
    assert.deepEqual(region, { x: 5, y: 15, width: 245, height: 135 });
    win.webContents.send("vinnu:guide-clear");
    await until("!previewImage && guideCanvas.hidden");
    console.log(
      "Dashboard voice selection, offline default, update controls and screen selection passed",
    );
    await win.loadFile(path.join(root, "practice.html"));
    assert(
      await run(
        'run("show numbers");run("click 2");run("type Blue sky");run("scroll down");run("undo");state.selected===1&&state.drafts[1]==="Blue sky"',
      ),
    );
    assert.deepEqual(errors, []);
    console.log("Practice canvas navigation, typing and undo passed");
    app.exit(0);
  })
  .catch((e) => {
    console.error(e);
    app.exit(1);
  });
