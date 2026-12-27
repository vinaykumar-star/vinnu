# Usage analytics

Usage analytics are disabled in the default build. The Activity toggle appears only when the publisher sets 'VINNU_GA_MEASUREMENT_ID' in the app's environment at launch. No analytics measurement ID is included in this repository.

When configured and enabled, Vinnu sends a fixed set of event names and limited parameters to Google Analytics in a separate sandboxed Electron session. It does not send commands, API keys, screenshots, recordings or model responses. Turning sharing off clears local analytics storage and stops future events.

## Verification

Run `node --test test/analytics.test.js` for consent and event rules. Run `node scripts/start.js scripts/check-analytics.js` to exercise the transport against a local capture handler using a test measurement ID.
