---
name: verify-qa-evidence-recorder
description: Drives the real QA Evidence Recorder Chrome extension (its side panel UI) against the demo shop in an isolated Chromium and captures proof. Use after changing anything in src/, before closing a ticket, or when asked to run, check, reproduce or screenshot recording, bugs, console scripts, session review or the exported zip.
---

# Verify QA Evidence Recorder

The surface is the extension's panel, `sidepanel.html`, recording a tab. `scripts/launch.js` builds the extension, starts the demo shop that fails on purpose and opens both in Chromium. `scripts/control.js` drives them by accessible name. It sees what a tester sees. It does not replace `npm run check` or `npm run test:e2e`.

Below and in `features/`, `verify` stands for this command, run from the repo root:

```bash
node .claude/skills/verify-qa-evidence-recorder/scripts/control.js
```

In Bash, define it in each call that uses it: `verify() { node .claude/skills/verify-qa-evidence-recorder/scripts/control.js "$@"; }`

## Launch

Requires Node 22.18 or later, `npm install`, and `npx playwright install chromium` the first time.

```bash
node .claude/skills/verify-qa-evidence-recorder/scripts/launch.js --run my-change
```

Run it in the background: it stays alive until `verify stop`. It is ready when it prints `READY run=... shop=... evidence=...`, about 5 seconds later. By then the panel has rendered "Ready to record" with an empty profile. There is no seed data, login or environment variable to set.

- Without `--run`, the id is the current time. An id that already has evidence is refused.
- `launch.js --headed` shows the browser.
- Each run has its own build, profile, shop ports and control port, so several can run at once, also next to `npm run dev`. With more than one, add `--run <id>` to every command.
- The build is a copy taken at launch. After editing source, stop and launch again.

## Doctor

```bash
verify doctor
```

Read-only. Run it after launch and whenever something looks wrong. It fails, with exit code 1, when the build is older than the source, the panel does not render or threw an error, the shop does not answer, or a page dialog is blocking the tab. If the host is gone, every command says so: `verify stop` clears what is left.

## Drive

Read [features/README.md](features/README.md), then follow the file of the feature you changed. `verify --help` lists every command.

```bash
verify open checkout
verify click panel button "Start"
verify wait panel button "Screenshot"
verify click shop button "Pay now"
verify wait panel group "Network" "1Failed requests"
verify snapshot panel after-payment
```

- `shop` is the tab being recorded and `panel` is the extension. Elements are found by ARIA role and exact name, by `label`, or by `text`. Fill panel fields by `textbox`.
- Write `~name` to match part of a name, and `--in <role>:<name>` to look inside one element. `--nth <n>` chooses one of several matches.
- When you don't know a name, take a `snapshot` instead of guessing.
- A command exits with 1 and prints `FAILED:` when the element or state does not appear. Nothing needs a fixed sleep.
- The panel records the tab in front, as in Chrome. The driver brings the shop to the front for `Start`, `New session` and `Reconnect`, and the target page for everything else.

## Evidence

Everything goes to `.output/verify/<run>/`, which git and ESLint ignore:

| File | Content |
|---|---|
| `transcript.log` | Every command and its result, written automatically |
| `<label>.png`, `<label>.aria.yml` | What was on screen |
| `<label>.zip` and `<label>/` | The exported file, as downloaded and unzipped |
| `<label>.stored.json` | IndexedDB at that moment |

A proof is valid when:

- It uses the panel and the shop as a tester would. Never send messages to the service worker or write to storage to reach a state.
- It has the action and the state it produced, not only the last screen.
- It checks the side effect too: open the exported files, or use `stored`. The panel saying "Session saved" does not prove what was saved.
- Secrets are checked with `stored <label> <secret>` and by searching the unzipped export. Passwords must be absent from disk and memory. Tokens may be in memory only.
- You looked at the screenshots you cite.

Nothing is mocked. The shop is a real local server whose payment always answers 500.

### What this cannot prove

The panel opens as a tab, not in Chrome's side panel, and in Playwright's Chromium, not in Chrome. Say these were not verified and point to the manual list in `IMPLEMENTATION.md` 6.3:

- Opening the panel from the toolbar icon.
- The `Alt+Shift+M` shortcut.
- F12 during a recording.
- Cancelling from the debugging bar.

## Cleanup

```bash
verify stop
```

Closes the browser and the shop of that run and deletes its build and profile. It keeps `.output/verify/<run>/`. Run it also after a failed attempt. Never kill `chrome` or `node` by name: the user's browser and other runs would close too. `npx wxt clean` deletes `.output`, evidence included.
