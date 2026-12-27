# Console scripts

A tester runs a script in the recorded page from the panel. Its code and result become evidence and travel with the bugs marked after it.

## Sub-features

- `script-run` runs code in the page and shows its result.
- `script-error` keeps the error of a script that fails.
- `script-save` saves a named script and loads it again.
- `script-link` includes earlier scripts in a bug, and lets the tester remove one.
- `script-manual` adds a script that was run in DevTools.

## How to get to it (user POV)

- Open `Console scripts` in the panel while recording, and press `Run`.
- Press `Use` on a saved script.
- Press `Add one from DevTools` in the same section, while recording or after stopping.

## Driving it with control.js

Preconditions:

- A new instance, and `verify doctor` passes.

- **Record with a cart.** Run `verify open products/lamp`, `verify click panel button "Start"`, `verify wait panel button "Screenshot"` and `verify click shop button "Add to cart"`.
- **Run.** Run `verify click panel text "Console scripts"`, `verify fill panel textbox "Script name (optional)" "read-cart"`, `verify fill panel textbox "Script" "sessionStorage.getItem('cart')"`, `verify click panel button "Run"` and `verify wait panel list "Used scripts" "read-cart"`.
- **Save it.** Run `verify click panel button "Save for later"` and `verify wait panel button "Use read-cart"`.
- **Run one that fails.** Run `verify fill panel textbox "Script name (optional)" ""`, `verify fill panel textbox "Script" "missing.value"`, `verify click panel button "Run"` and `verify wait panel list "Used scripts" "Failed"`.
- **Load the saved one.** Run `verify click panel button "Use read-cart"` and `verify snapshot panel editor`. The `Script` textbox has `sessionStorage.getItem('cart')`.
- **Link to a bug.** Run `verify click panel button "Mark bug"`, `verify fill panel textbox "Title" "Cart is wrong"`, `verify click panel checkbox "~Script 2"`, `verify click panel button "Save bug"` and `verify wait panel list "Bugs" "Cart is wrong"`. Both scripts start checked, and `Script 2` is now out.
- **Add one from DevTools.** Run `verify click panel button "Stop"`, `verify wait panel status "" "Session saved"`, `verify click panel button "Add one from DevTools"`, `verify fill panel textbox "Script you ran" "clearCart()"`, `verify click panel button "Add script"` and `verify wait panel list "Evidence" "Added manually"`.
- **Proof.** Run `verify click panel button "Export"` and `verify download export`. In `bugs/01-cart-is-wrong/`, `scripts/01-read-cart.js` has the code, its `.result.txt` has `lamp`, and `ticket.md` does not contain `missing.value`.

## Gotchas

- `Console scripts` is a toggle. Clicking it again hides the editor.
- Scripts can only run while recording. After `Stop`, only `Add one from DevTools` is left.
- A script is cut after 10 seconds. `wait` allows 15.
