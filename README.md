# Vinnu

Vinnu is a desktop voice assistant for Windows and macOS. Speak or type in English, Hindi or Hinglish to open apps, navigate windows, take notes and complete supported desktop tasks.

## Download

- [Windows installer (64-bit)](https://github.com/vinaykumar-star/vinnu/releases/latest/download/Vinnu-Windows-Setup.exe)
- [Windows portable version (64-bit)](https://github.com/vinaykumar-star/vinnu/releases/latest/download/Vinnu-Windows-Portable.zip)
- [macOS installer (Apple silicon)](https://github.com/vinaykumar-star/vinnu/releases/latest/download/Vinnu-Mac-AppleSilicon.dmg)
- [All releases](https://github.com/vinaykumar-star/vinnu/releases)

The macOS download currently supports Apple silicon Macs.
The macOS build is not notarized, so macOS may ask you to approve it in **System Settings → Privacy & Security** the first time you open it.

## Run from source

You need Node.js 22.13 or newer and Git.

```bash
git clone https://github.com/vinaykumar-star/vinnu.git
cd vinnu
npm ci
npm start
```

Add your own provider key in **Connections** to use AI features. Local commands work without a key. The app does not include paid API access.

## Build

```bash
npm test
npm run dist
```

The Windows installer and Mac package are written to `dist/`. Build the Mac package on macOS. Releases are published from this repository's GitHub Actions workflow when a version tag is pushed.

## Privacy

Provider keys are stored with the operating system's secure storage. Screen content, typed requests and voice clips can be sent to the provider you selected when you ask Vinnu to use AI. Review your provider's privacy and pricing terms before connecting it.

Usage analytics are disabled unless a publisher configures a `VINNU_GA_MEASUREMENT_ID` and enables sharing in the app.

## License

Vinnu is released under the MIT License. See [LICENSE](LICENSE) for the full license and copyright notices.
