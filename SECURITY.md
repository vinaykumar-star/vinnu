# Security

Vinnu can inspect the screen and control the mouse and keyboard, so review each target before allowing an action.

## Reporting a problem

Please do not post an exploitable security issue in a public issue. Open a private security advisory from this repository's Security tab and include steps to reproduce the problem.

## How Vinnu protects you

Usage analytics are disabled unless a publisher configures a measurement ID. When enabled, the Google tag runs in a separate sandboxed session without a preload, Node access or device permissions. The main process sends only predefined event names and parameters.

- API keys are encrypted with your operating system's secure storage.
- Screen content and voice clips may be sent to the AI provider you choose while an AI session is active.
- Saved screenshots remain on disk after quitting.
- Routine actions can run without a prompt. Vinnu asks before actions it identifies as permanent deletion, sending, paying, uploading, granting permissions or running destructive commands. Detection can fail. Check the target and press **Esc** to stop.
- The Windows attachment tool checks the selected file and active browser picker before attaching. A website can receive the file once the picker closes.
