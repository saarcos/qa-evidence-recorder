# Review evidence

After stopping, a tester filters the evidence, corrects steps and bugs, and deletes what should not be shared. The export has only what is left.

## Sub-features

- `review-filter` shows only bugs, steps, scripts or screenshots, with their count.
- `review-edit-step` corrects the name and value of a step.
- `review-edit-bug` corrects a bug.
- `review-delete` deletes a step, bug or screenshot after confirming, and `Keep` cancels.

## How to get to it (user POV)

- Press `Stop`. The review opens by itself.
- Open an earlier session from `Saved sessions`.

## Driving it with control.js

Preconditions:

- A new instance, and `verify doctor` passes.

- **Record.** Run `verify open checkout`, `verify click panel button "Start"`, `verify wait panel button "Screenshot"`, `verify fill shop label "Coupon" "ana@example.test"`, `verify click shop button "Pay now"` and `verify wait panel group "Network" "1Failed requests"`.
- **Add a bug and a loose screenshot.** Run `verify click panel button "Mark bug"`, `verify fill panel textbox "Title" "Payment fails"`, `verify click panel button "Save bug"`, `verify wait panel list "Bugs" "Payment fails"`, `verify click panel button "Screenshot"` and `verify wait panel text "2 screenshots saved"`.
- **Stop.** Run `verify click panel button "Stop"`, `verify wait panel list "Evidence" "Payment fails"` and `verify snapshot panel before`.
- **Edit the bug.** Run `verify click panel button "Edit bug 1"`, `verify fill panel textbox "Title" "Card payment fails"`, `verify click panel button "Save bug"` and `verify wait panel list "Evidence" "Card payment fails"`.
- **Edit a step.** Run `verify click panel button "Steps 3"`, `verify click panel button "Edit step 2"`, `verify fill panel textbox "Name" "Discount code"`, `verify fill panel textbox "Value" "SAVE10"`, `verify click panel button "Save step"` and `verify wait panel list "Evidence" "Discount code"`.
- **Cancel a deletion.** Run `verify click panel button "Delete step 3"`, `verify click panel button "Keep"` and `verify wait panel button "Steps 3"`.
- **Delete the step.** Run `verify click panel button "Delete step 3"`, `verify click panel button "Delete" --in "group:Confirm deleting step 3"` and `verify wait panel button "Steps 2"`.
- **Delete the loose screenshot.** Run `verify click panel button "Shots 2"`, `verify click panel button "Delete screenshot 2"`, `verify click panel button "Delete" --in "group:Confirm deleting screenshot 2"` and `verify wait panel button "Shots 1"`. Capture it with `verify screenshot panel after`.
- **Proof.** Run `verify click panel button "Export"`, `verify download export` and `verify stored after-review "ana@example.test" "SAVE10"`. The first text is absent from disk and the second is present. There is no `screenshots/` folder, and searching `export/` for `Pay now` finds nothing outside `network.har`.

## Gotchas

- Numbers follow the current list. After deleting step 2, the old step 3 becomes step 2.
- Correcting a step does not change `network.har`. What was typed can still be in a request.
