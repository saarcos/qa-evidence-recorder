# QA Evidence Recorder verification map

This directory is the maintained source for verifying what a tester can do with the extension. Read this index, then use the file of the feature as the recipe.

## Baseline preconditions

- Launch a new instance for each feature file: `node .claude/skills/verify-qa-evidence-recorder/scripts/launch.js --run <id>`. Every recipe starts with no sessions and default settings.
- `verify doctor` passes.
- Never drive an instance that this run did not start.
- `verify` stands for `node .claude/skills/verify-qa-evidence-recorder/scripts/control.js`, from the repo root.

## Driving conventions

- Treat every command as literal, and run them in order: each recipe is one journey.
- The shop always starts signed out with an empty cart. It has `Desk lamp`, `Ceramic mug` and `Dotted notebook`.
- `Pay now` always produces a 500 from `POST /api/orders` and an uncaught `TypeError`. `Apply coupon` logs a console error and opens an alert.
- Write paths without the first slash (`open checkout`, `stored x "api/login"`). Git Bash rewrites arguments that start with one, and the command refuses them.
- Fill panel fields by `textbox`. `label` stops matching a text area that already has text. The shop password field has no role, so it needs `label`.

## Proof and skip reporting

- Name the run id and the entry point used with every artifact.
- Mutations need a second view: the exported files or `stored`.
- Report an unreachable path with the command tried and what was missing. Never report an entry point as verified through another one.

## Feature entry contract

Each file has an H1, one paragraph, and four H2s in this order: `Sub-features`, `How to get to it (user POV)`, `Driving it with control.js`, `Gotchas`. No implementation details: only user paths, stable names, commands and observable results.

## Features

- [Record a session](./record-session.md): start, live counters, interruption, reconnection, stop and saved sessions.
- [Mark a bug](./mark-bug.md): capture, description, drafts and page messages.
- [Console scripts](./console-scripts.md): run, save, reuse, add from DevTools and include in a ticket.
- [Review evidence](./review-evidence.md): filter, correct and delete before sharing.
- [Export evidence](./export-evidence.md): the zip, hidden secrets and the version with real tokens.

## Not mapped yet

These have e2e tests but no recipe here: the AI prompt (`bugs.spec.ts`), ticket templates and other settings (`bugs.spec.ts`), build version detection (`environment.spec.ts`), and resuming after closing Chrome (`interrupted-session.spec.ts`).
