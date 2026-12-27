# Mark a bug

A tester marks a bug the moment it happens. The page is captured before any form appears, and the bug can be described then or later.

## Sub-features

- `bug-capture` takes the screenshot when the bug is marked.
- `bug-describe` saves title, severity and details.
- `bug-draft` leaves a bug without a title and finishes it later.
- `bug-dialog` keeps the text of an open page message and captures the page when it closes.
- `bug-block-export` prevents exporting while a bug has no title.

## How to get to it (user POV)

- Press `Mark bug` in the panel while recording or interrupted.
- Press `Alt+Shift+M` on the page, with the panel open or closed. This harness cannot press it: see `IMPLEMENTATION.md` 6.3.

## Driving it with control.js

Preconditions:

- A new instance, and `verify doctor` passes.

- **Record a failure.** Run `verify open checkout`, `verify click panel button "Start"`, `verify wait panel button "Screenshot"`, `verify click shop button "Pay now"` and `verify wait panel group "Network" "1Failed requests"`.
- **Mark.** Run `verify click panel button "Mark bug"`, `verify wait panel form "Bug 1"` and `verify wait panel img "Page when the bug was marked"`. Capture it with `verify screenshot panel bug-form`.
- **Describe.** Run `verify fill panel textbox "Title" "Payment fails"`, `verify click panel radio "High"`, `verify fill panel textbox "Actual result" "Nothing happens"`, `verify click panel button "Save bug"` and `verify wait panel list "Bugs" "Payment fails"`.
- **Mark with a message open.** Run `verify click shop button "Apply coupon"`, which reports the alert, then `verify click panel button "Mark bug"` and `verify wait panel text "The page was showing this message" "This coupon is not valid"`.
- **Close the message.** Run `verify dialog accept` and `verify wait panel text "taken after the message was closed"`. The image appears: `verify wait panel img "Page when the bug was marked"`.
- **Finish later.** Run `verify click panel button "Finish later"` and `verify wait panel list "Bugs" "Needs a title"`.
- **Export is blocked.** Run `verify click panel button "Stop"`, `verify wait panel text "1 bug has no title."` and `verify snapshot panel blocked-export`. The `Export` button is `[disabled]`.
- **Finish it.** Run `verify click panel button "Add a title to bug 2"`, `verify fill panel textbox "Title" "Coupon rejected"`, `verify click panel button "Save bug"` and `verify gone panel text "1 bug has no title."`.
- **Proof.** Run `verify click panel button "Export"` and `verify download export`. The list has a `screenshot.png` in `bugs/01-payment-fails/` and in `bugs/02-coupon-rejected/`. Open both images, and check that `session.json` has `"severity": "high"` for the first.

## Gotchas

- While a page message is open, the page is frozen: `doctor` fails on `dialog`, and shop commands time out until `verify dialog` answers it.
- While a bug form is open, the counters and the other bugs are hidden. Save it or choose `Finish later` first.
