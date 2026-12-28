# Vinnu

Vinnu is a desktop voice assistant for Windows, macOS and Linux. Speak or type in English, Hindi or Telugu to open apps, navigate windows, take notes and complete supported desktop tasks.

## Download

- [Windows installer (64-bit)](https://github.com/vinaykumar-star/vinnu/releases/latest/download/Vinnu-Windows-Setup.exe)
- [Windows portable version (64-bit)](https://github.com/vinaykumar-star/vinnu/releases/latest/download/Vinnu-Windows-Portable.zip)
- [macOS installer (Apple silicon)](https://github.com/vinaykumar-star/vinnu/releases/latest/download/Vinnu-Mac-AppleSilicon.dmg)
- [Linux x64 builds and offline browser practice](https://github.com/vinaykumar-star/vinnu/releases/latest)
- [All releases](https://github.com/vinaykumar-star/vinnu/releases)

The macOS download currently supports Apple silicon Macs.
The macOS build is not notarized, so macOS may ask you to approve it in **System Settings → Privacy & Security** the first time you open it.

## Voice and sharing

After installing, open **Voice**, select the input device and click **Test microphone**. Try the mic on Home or the floating bar. The Windows **Dictate once** and **Hey Vinnu** shortcuts use Windows speech.

For OpenAI text and vision models, including GPT-6.1 Terra, Vinnu uses bundled Whisper by default. Leaving **Use OpenAI transcription** off keeps speech recognition local. Turning it on submits each completed clip to the OpenAI transcription API, including local commands. Charges may apply. Your selected vision model can receive the transcript and primary screen for AI tasks. Use your own API key in Connections. ChatGPT via Codex and realtime models have separate audio settings.

For local models, start a vision-capable Ollama or LM Studio server and use **Connections → Custom API** with the corresponding URL. Local commands work without a model. The **Guide & practice** tab offers three tools.

- **Guide only** previews the primary screen locally. Select an area and ask a question to send that crop and question to OpenAI. Each preview is single-use and expires after two minutes. Answers are text only. The normal assistant can still see the primary display when you start a separate task.
- **Offline practice** runs in a separate window with simulated notes. For browser use, unzip the practice release and open `practice.html`.
- **Coding agent bridge** creates a ten-minute session over a Windows named pipe or Unix socket. Enable the bridge and copy the displayed client configuration into a trusted local MCP client that supports Node.js stdio. Start or restart the client for each session. Keep the target app in front. Each Page Up or Page Down requires approval. Other commands, screenshots and text access are unavailable. Stop or **End bridge session** revokes access. Platforms without a foreground target check cannot dispatch keys.

Hover over the update icon to snooze for 24 hours or skip the displayed release. You can still check manually.

## Run from source

You need Node.js 22.13 or newer and Git. Local speech builds also need CMake and a C++ compiler. The first build downloads pinned Whisper source and weights.

```bash
git clone https://github.com/vinaykumar-star/vinnu.git
cd vinnu
npm ci
npm run whisper
npm start
```

Add your own provider key in **Connections** to use AI features. Local commands work without a key. The app does not include paid API access.

## Desktop controls

Press **Esc twice within one second** during a task to pause. Choose **Carry on** in the floating bar to continue, or **Stop** to cancel. Moving the mouse while the assistant thinks no longer pauses the task. Keep the target window in front during input. Vinnu can still refuse an action when the target changes, Windows blocks input or approval is required.

On Windows, a paused local typing command resumes at the next character if the original window and field still have focus. For other commands, Carry on can restart the request. Check any changes already made before resuming.

Try **Hey Vinnu, show numbers**, **click 3**, **press Ctrl+L**, or **record my screen for 30 seconds**. Recordings capture the primary display without audio for 1–60 seconds and save a WebM in Videos on Windows. Screen-based AI tasks use screenshots and your configured provider.

## Build

```bash
node --test test/openai.test.js test/bridge-guide.test.js test/updates.test.js
npm run test:whisper
npm run dist
```

Build each package on its target operating system. Use `npm run dist:linux` for x64 Linux. Packages appear in `dist/`. The historical benchmark and demo tests also require the original reference checkout at the revision in `scripts/reference-data.js`. Set `VINNU_REFERENCE_ROOT` to that checkout before running `npm test`. Releases are published from this repository's GitHub Actions workflow when a version tag is pushed.

[Read the 0.1.3 verification report and voice troubleshooting steps](releases/v0.1.3-checks.md)

## Privacy

Provider keys are stored with the operating system's secure storage. Screen content, typed requests and voice clips can be sent to the provider you selected when you ask Vinnu to use AI. Review your provider's privacy and pricing terms before connecting it.

Usage analytics are disabled unless a publisher configures a `VINNU_GA_MEASUREMENT_ID` and enables sharing in the app.

## License

Vinnu is released under the MIT License. See [LICENSE](LICENSE) for the full license and copyright notices.
