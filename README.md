<img src="public/icon/128.png" alt="" width="72">

# QA Evidence Recorder

[![CI](https://github.com/saarcos/qa-evidence-recorder/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/saarcos/qa-evidence-recorder/actions/workflows/ci.yml)

A Chrome extension that records a manual testing session and exports the evidence for a bug report: steps, console, network, screenshots and environment, in one `.zip`, with a ticket already drafted for each bug.

![Demo: a tester records a failed payment in a demo shop, marks the bug, describes it and exports it. The export contains a ticket with the steps, the console error and the failed request, and a prompt for an AI assistant.](docs/demo.gif)

## Why

Reporting a bug well means collecting a screenshot, the console output, a HAR file, the steps and the environment by hand, each from a different place. This extension records them together while you test, on one shared clock.

Everything stays in your browser. There is no server and no account.

**Status:** in active development. Everything below works today, except what is listed under [Next steps](#next-steps).

## How it works

1. Open the side panel on the page you want to test and press **Start**.
2. Test as usual. Clicks, form changes, navigation, console messages and network requests are recorded.
3. When something breaks, press **Mark bug** or `Alt+Shift+M`. The screenshot is taken at that moment, before any form appears.
4. If you need a console script, run it from **Console scripts**. Its code and result travel with the bugs marked after it.
5. Press **Stop**, correct or delete anything you don't want to share, choose a ticket template and export.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screens-dark.png">
  <img src="docs/screens-light.png" alt="Three panel screens: running a console script, describing a bug with that script attached, and choosing the ticket template and what to export.">
</picture>

The exported file looks like this:

```
qa-session-2026-12-22-2229/
├── report.md           summary, environment, bugs and timeline
├── session.json        the same data, for other tools
├── console.json        full console log
├── network.har         HAR 1.2, opens in Chrome DevTools
├── bugs/
│   └── 01-payment-fails-with-saved-card/
│       ├── ticket.md       written with your template
│       ├── prompt.md       the same evidence, ready for an AI assistant
│       ├── scripts/        console scripts run before the bug, with their results
│       ├── console.txt     messages around the bug
│       └── screenshot.png
└── screenshots/        screenshots not tied to a bug
```

Start with `report.md`. Each bug comes with what happened around it:

```
00:38  STEP     Click button "Pay now"
00:39  NETWORK  POST /api/orders -> 500 (412 ms)
00:39  CONSOLE  Uncaught (in promise) TypeError: Cannot read properties of undefined (reading 'id')
00:41  BUG 01   Payment fails with saved card
```

## From evidence to ticket

- **Your template.** `ticket.md` follows the format your team uses. Write templates in the settings with names such as `{{steps}}`, `{{environment}}` or `{{console_errors}}`, and the extension fills them in. What you didn't write is marked `[To complete]`.
- **A prompt for your AI assistant.** `prompt.md` has the template, the evidence and rules against inventing facts. You can read it and copy it from the panel, and add your own instructions in the settings. The extension never sends it anywhere.
- **Console scripts.** Run a script in the page, save it for later, or add one you already ran in DevTools. You choose which ones go in each ticket.

## Try it

You need Chrome and Node.js 22.18 or later.

```bash
git clone https://github.com/saarcos/qa-evidence-recorder.git
cd qa-evidence-recorder
npm install
npm run build
```

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Press **Load unpacked** and choose the `.output/chrome-mv3` folder.
3. Run `npm run demo-shop` and open `http://localhost:4173`, a small shop that fails on purpose.
4. Click the extension icon, press **Start**, and try to pay for something.

While recording, Chrome shows a bar saying that the extension is debugging the browser. This is expected: the extension uses the `debugger` permission to read the console and the network. That permission is also why Chrome warns that it can read and change data on all websites. It only connects to the tab where you press **Start**, and disconnects when you stop.

## Technical decisions

**One source of evidence.** Console, network, steps and screenshots all come through the Chrome DevTools Protocol, using `chrome.debugger`. Content scripts would need access to every site and still could not see the full network traffic. Recording continues across reloads and domain changes.

**Known secrets are kept off the disk.** Data is redacted before it is saved, and again on export. Recognized passwords are discarded. Tokens are replaced with an id, and their real values are kept only in memory, so a developer can still get a HAR that replays the requests if the tester chooses to export one. The type system enforces this: the storage layer only accepts `Redacted<T>`, which only the redaction module can create.

**Built for a service worker that can stop at any time.** Chrome can shut down an extension's background process whenever it wants. IndexedDB is the source of truth, events go through a single ordered queue, and the session is recovered on restart. If part of a session could not be recorded, the gap is saved too.

**Layers checked by the linter.** The core logic has no access to Chrome, the DOM or storage, so it can be tested without a browser. ESLint fails the build when a layer imports something it shouldn't.

```
src/
├── core/          pure logic: session states, redaction, HAR, report
├── application/   use cases and ports
├── platform/      Chrome APIs, DevTools Protocol, IndexedDB
├── recorder/      reads the page to describe each step
├── ui/            React side panel
└── entrypoints/   wires everything together
```

**Stack:** TypeScript, React, WXT, IndexedDB, Vitest and Playwright.

The full plan, with architecture rules and the reasoning behind each decision, is in [IMPLEMENTATION.md](IMPLEMENTATION.md) (in Spanish).

## Tests

```bash
npm run check                      # lint, types and unit tests
npx playwright install chromium    # only the first time
npm run test:e2e                   # the real extension, in Chromium
```

The end-to-end tests load the built extension and record the demo shop. Both suites run on every pull request.

## Known limits

Check the files before sharing them. Redaction does not detect:

- Personal data, such as names and emails.
- Secrets sent under a name it doesn't know. You can add names in the settings.
- Unlabeled tokens printed to the console or returned by a script, unless they are JWTs or follow `Bearer`.
- Anything visible in a screenshot.
- The content of uploaded files, beyond a basic text check.

The HAR with real tokens lets anyone who has it use the account you tested with. It never includes known passwords, and it is no longer available once Chrome closes or the extension reloads.

WebSocket messages, server-sent events and iframes from other domains are not recorded.

## Next steps

- Drawing on screenshots, and video.
