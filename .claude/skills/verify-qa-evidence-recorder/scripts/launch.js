#!/usr/bin/env node
import console from "node:console";
import { randomUUID } from "node:crypto";
import { access, appendFile, mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { join } from "node:path";
import process from "node:process";
import { parseArgs, stripVTControlCharacters } from "node:util";
import { chromium } from "@playwright/test";
import { build } from "wxt";
import { startShopFixture } from "../../../../tests/fixtures/server.ts";
import { createCommands } from "./commands.js";
import { ROOT, RUNS, SCRATCH_PREFIX, instanceFile, removeInstance } from "./instance.js";

const newRunId = () => new Date().toISOString().slice(0, 19).replaceAll(/\D/g, "");

async function openBrowser(scratch, headed) {
  const extension = join(scratch, "build", "chrome-mv3");
  const context = await chromium.launchPersistentContext(join(scratch, "profile"), {
    channel: "chromium",
    headless: !headed,
    viewport: null,
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
  });
  context.setDefaultTimeout(10_000);
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
  const panel = await context.newPage();
  await panel.setViewportSize({ width: 380, height: 900 });
  await panel.goto(`chrome-extension://${new globalThis.URL(worker.url()).host}/sidepanel.html`);
  await panel.getByRole("heading", { name: "Ready to record" }).waitFor();
  return { context, panel };
}

async function bodyOf(incoming) {
  let body = "";
  for await (const chunk of incoming) body += chunk;
  return JSON.parse(body);
}

async function launch({ run = newRunId(), headed }) {
  if (!/^[\w-]+$/.test(run)) throw new Error("A run id may only use letters, numbers, - and _.");
  const evidence = join(RUNS, run);
  const used = await access(evidence).then(
    () => true,
    () => false,
  );
  if (used) throw new Error(`Run ${run} already has evidence. Choose another id.`);
  await mkdir(evidence, { recursive: true });

  const scratch = await mkdtemp(SCRATCH_PREFIX);
  const instance = { run, evidence, scratch, pid: process.pid, token: randomUUID() };
  const open = {};
  let closing;
  const close = () => {
    closing ??= (async () => {
      await open.context?.close();
      await open.shop?.close();
      await removeInstance(instance);
    })();
    return closing;
  };
  const closeAndExit = (code) => {
    void close().finally(() => {
      process.exit(code);
    });
  };
  process.on("SIGINT", () => {
    closeAndExit(130);
  });
  process.on("SIGTERM", () => {
    closeAndExit(143);
  });

  try {
    const builtAt = Date.now();
    await build({ root: ROOT, outDir: join(scratch, "build") });
    open.shop = await startShopFixture();
    const { context, panel } = await openBrowser(scratch, headed);
    open.context = context;
    const execute = createCommands({ builtAt, context, evidence, panel, run, shop: open.shop });

    let queue = Promise.resolve();
    const answer = async (message) => {
      const { command, args, inside, nth } = message;
      if (command === "stop") {
        await close();
        return { ok: true, output: `Stopped run ${run}. Evidence kept in ${evidence}` };
      }
      const result = await execute(message).then(
        (output) => ({ ok: true, output }),
        (error) => ({ ok: false, output: `FAILED: ${stripVTControlCharacters(error.message)}` }),
      );
      const typed = [
        command,
        ...args,
        ...(inside === undefined ? [] : ["--in", inside]),
        ...(nth === undefined ? [] : ["--nth", nth]),
      ];
      const line = typed.map((part) => (/^[\w./-]+$/.test(part) ? part : JSON.stringify(part)));
      const entry = `${new Date().toISOString()} $ ${line.join(" ")}\n${result.output}\n\n`;
      await appendFile(join(evidence, "transcript.log"), entry);
      return result;
    };

    const server = createServer((incoming, response) => {
      if (incoming.headers.authorization !== instance.token) {
        response.writeHead(403).end();
        return;
      }
      queue = queue
        .then(async () => {
          const message = await bodyOf(incoming);
          const result = await answer(message);
          response.end(JSON.stringify(result), () => {
            if (message.command === "stop") process.exit(0);
          });
        })
        .catch((error) => {
          response.writeHead(500).end(String(error));
        });
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address();
    await writeFile(instanceFile(run), JSON.stringify({ ...instance, port }));
    console.log(`READY run=${run} shop=${open.shop.shopUrl} evidence=${evidence}`);
  } catch (error) {
    await close();
    throw error;
  }
}

const { values } = parseArgs({
  options: { run: { type: "string" }, headed: { type: "boolean", default: false } },
});

launch(values).catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
