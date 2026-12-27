# Record a session

A tester records one browser tab, sees steps, console errors and failed requests counted live, and keeps the session when the tab closes or the panel is reopened.

## Sub-features

- `record-restricted` explains that a browser page cannot be recorded.
- `record-start` starts recording the tab in front.
- `record-live` shows steps and counters while testing.
- `record-reopen` shows the running session after the panel is closed and opened.
- `record-reconnect` continues in another tab after the recorded one closes.
- `record-stop` saves the session and lists it under saved sessions.
- `record-delete` deletes a saved session.

## How to get to it (user POV)

- Press `Start` on the "Ready to record" screen.
- Press `New session` at the bottom of a stopped session.
- Press `Reconnect` on an interrupted session.
- Open a stopped session from `Saved sessions`.

## Driving it with control.js

Preconditions:

- A new instance, and `verify doctor` passes.

- **Restricted page.** Try to record a browser page. Run `verify open chrome://version`, `verify click panel button "Start"` and `verify wait panel alert "" "Chrome does not allow recording this page"`.
- **Start.** Open the shop and record it. Run `verify open`, `verify click panel button "Start"` and `verify wait panel button "Screenshot"`. `verify wait panel status "" "Recording"` prints the state.
- **Live steps.** Buy a lamp. Run `verify click shop link "Desk lamp"`, `verify wait panel text "Navigate to /products/lamp"`, `verify click shop button "Add to cart"` and `verify click shop button "Pay now"`.
- **Live counters.** Run `verify wait panel group "Network" "1Failed requests"` and `verify wait panel group "Console" "Console errors"`. The console number is 1 or 2. Capture it with `verify screenshot panel recording`.
- **Reopen the panel.** Run `verify reload-panel` and `verify wait panel button "Screenshot"`. The counters keep their numbers.
- **Interrupt.** Close the recorded tab. Run `verify close-tab` and `verify wait panel status "" "Recording interrupted"`.
- **Reconnect.** Open the shop again and continue. Run `verify open`, `verify click panel button "Reconnect"`, `verify wait panel button "Screenshot"`, `verify click shop link "Ceramic mug"` and `verify wait panel text "Navigate to /products/mug"`.
- **Stop.** Run `verify click panel button "Stop"` and `verify wait panel status "" "Session saved"`. `verify wait panel list "Evidence" "Ceramic mug"` shows the steps of both tabs.
- **Second session.** Run `verify click panel button "New session"`, `verify wait panel button "Screenshot"`, `verify click panel button "Stop"` and `verify wait panel status "" "Session saved"`.
- **Proof of the saved data.** Run `verify stored after-stop "products/lamp" "products/mug"`. Both are `disk PRESENT`.
- **Saved sessions.** Run `verify click panel button "Saved sessions"` and `verify wait panel heading "Saved sessions (2)"`. Capture it with `verify snapshot panel saved-sessions`.
- **Delete one.** The newest is first, so delete the second. Run `verify click panel button "~Delete session" --nth 2`, `verify click panel button "Delete" --in "group:~Confirm deleting session"`, `verify wait panel heading "Saved sessions (1)"` and `verify stored after-delete "products/lamp"`. The text is now absent from disk.

## Gotchas

- `Recording` also matches `Recording interrupted`. To know that it is recording, wait for the `Screenshot` button, which only exists in that state.
