# Export evidence

A tester exports the session as one zip with the report, console, network and a folder per bug. Passwords and known tokens are hidden, unless the tester confirms a HAR with real tokens. Passwords are never exported.

## Sub-features

- `export-zip` downloads the redacted zip.
- `export-secrets` keeps passwords and tokens off the disk and out of every file.
- `export-tokens` exports real tokens, only after confirming.
- `export-warning` lists what is not detected.

## How to get to it (user POV)

- Press `Export` in a stopped session, then `Export .zip`.
- Choose `Real tokens`, press `Export .zip` and confirm with `Export with tokens`.

## Driving it with control.js

Preconditions:

- A new instance, and `verify doctor` passes.

- **Record a sign in and a failure.** Run `verify open login`, `verify click panel button "Start"`, `verify wait panel button "Screenshot"`, `verify fill shop label "Email" "tester@example.com"`, `verify fill shop label "Password" "verify-password-90"`, `verify click shop button "Sign in"`, `verify wait shop link "Demo Tester"`, `verify click shop link "Desk lamp"`, `verify click shop button "Add to cart"`, `verify click shop button "Pay now"` and `verify wait panel group "Network" "1Failed requests"`.
- **Add a bug.** Run `verify click panel button "Mark bug"`, `verify fill panel textbox "Title" "Payment fails"`, `verify click panel button "Save bug"`, `verify wait panel list "Bugs" "Payment fails"`, `verify click panel button "Stop"` and `verify wait panel status "" "Session saved"`.
- **Check the disk.** Run `verify stored after-stop "api/login" "verify-password-90" "demo-access-token-7f3a91" "demo-session-cookie-c25e08"`. The request is on disk, the password is absent everywhere, and both tokens are only in memory.
- **Read the warning.** Run `verify click panel button "Export"`, `verify click panel text "Check the files before sharing them"` and `verify wait panel text "Personal data, such as names and emails."`. Capture it with `verify screenshot panel export-screen`.
- **Export.** Run `verify download redacted`. The list has `report.md`, `session.json`, `console.json`, `network.har`, and `ticket.md`, `prompt.md`, `console.txt` and `screenshot.png` in `bugs/01-payment-fails/`.
- **Export real tokens.** Run `verify click panel radio "Real tokens"`, `verify click panel button "Export .zip"`, `verify wait panel group "Confirm real tokens"` and `verify download with-tokens "Export with tokens"`. The HAR is now `network.UNREDACTED.har`, and `verify snapshot panel after-tokens` shows `Hidden tokens` checked again.
- **Proof.** Search the evidence folder for the three secrets. The password is in no exported file, and the tokens are only in `with-tokens/network.UNREDACTED.har`. `redacted/report.md` has `POST /api/orders -> 500` and `Bugs: 1`.

## Gotchas

- `transcript.log` has the password because the command that typed it is logged. Search `redacted/`, `with-tokens/` and `*.stored.json`, not the whole folder.
- Search for secrets in the unzipped folders. The zip is compressed, so a search in it always finds nothing.
- Real tokens are lost when Chrome closes. The choice is then disabled, which is correct.
