#!/usr/bin/env node
import console from "node:console";
import process from "node:process";
import { parseArgs } from "node:util";
import { findInstance, removeInstance, request } from "./instance.js";

const REWRITTEN_PATH = /^[a-z]:\/(.*\/)?git\//i;

const USAGE = `Usage: node control.js <command> [arguments] [--run <id>]
Start an instance first: node launch.js [--run <id>] [--headed]

  doctor                                Check that the instance is worth driving
  open [path or url]                    Load a shop path in the recorded tab. No path: the catalog
  close-tab                             Close the shop tab
  reload-panel                          Reload the panel page
  click <shop|panel> <role> <name>      Click an element
  fill <shop|panel> <role> <name> <v>   Replace the value of a field
  select <shop|panel> <role> <name> <v> Choose an option of a combobox
  wait <shop|panel> <role> <name> [t]   Wait until it is visible and, with t, contains that text
  gone <shop|panel> <role> <name>       Wait until it is not visible
  dialog <accept|dismiss>               Answer the alert or confirm open in the shop
  snapshot <shop|panel> <label>         Print and save the ARIA tree
  screenshot <shop|panel> <label>       Save a PNG
  download <label> [button name]        Click "Export .zip" or another button, save and unzip it
  stored <label> [text...]              Save IndexedDB as JSON and say where each text is stored
  stop                                  Close everything this run started and keep its evidence

<role> is an ARIA role, or "label" or "text". Role and label names match exactly, or in part
when written as ~name. Text always matches in part.
--in <role>:<name> looks only inside that element. An empty name ("") matches any name.
--nth <n> chooses one of several matches, counting from 1.`;

async function main() {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      run: { type: "string" },
      in: { type: "string" },
      nth: { type: "string" },
      help: { type: "boolean", default: false },
    },
  });
  const [command, ...args] = positionals;
  if (values.help || command === undefined) {
    console.log(USAGE);
    return;
  }
  const rewritten = args.find((arg) => REWRITTEN_PATH.test(arg));
  if (rewritten !== undefined) {
    throw new Error(`Git Bash rewrote an argument to ${rewritten}. Write it without the first slash.`);
  }

  const instance = await findInstance(values.run);
  const { ok, output } = await request(instance, {
    command,
    args,
    inside: values.in,
    nth: values.nth,
  }).catch(
    async (error) => {
      if (command !== "stop") {
        const reason = error instanceof Error ? error.message : String(error);
        throw new Error(`Run ${instance.run} does not answer (${reason}). Stop it and launch again.`, {
          cause: error,
        });
      }
      await removeInstance(instance);
      return { ok: true, output: "The host was already gone. Removed what it left behind." };
    },
  );
  console.log(output);
  if (!ok) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
