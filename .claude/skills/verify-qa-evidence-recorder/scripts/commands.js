import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, relative } from "node:path";
import { unzipSync } from "fflate";
import { ROOT, lastSourceChange } from "./instance.js";

const RECORDS_FRONT_TAB = new Set(["Start", "New session", "Reconnect"]);
const WAIT = 15_000;

function find(scope, role, name) {
  if (role === undefined || name === undefined) throw new Error("A role and a name are required.");
  if (role === "text") return scope.getByText(name);
  const exact = !name.startsWith("~");
  const wanted = exact ? name : name.slice(1);
  if (role === "label") return scope.getByLabel(wanted, { exact });
  return scope.getByRole(role, wanted === "" ? {} : { name: wanted, exact });
}

function locate(page, role, name, { inside, nth }) {
  const found = findInside(page, role, name, inside);
  return nth === undefined ? found : found.nth(Number(nth) - 1);
}

function findInside(page, role, name, inside) {
  if (inside === undefined) return find(page, role, name);
  const colon = inside.indexOf(":");
  if (colon < 1) throw new Error("Write --in as <role>:<name>.");
  return find(find(page, inside.slice(0, colon), inside.slice(colon + 1)), role, name);
}

const readStorage = async () => {
  const settled = (pending) =>
    new Promise((resolve, reject) => {
      pending.onsuccess = () => {
        resolve(pending.result);
      };
      pending.onerror = () => {
        reject(new Error(pending.error?.message));
      };
    });
  const disk = {};
  for (const { name } of await globalThis.indexedDB.databases()) {
    const database = await settled(globalThis.indexedDB.open(name));
    for (const store of database.objectStoreNames) {
      disk[store] = await settled(database.transaction(store).objectStore(store).getAll());
    }
    database.close();
  }
  const memory = await globalThis.chrome.storage.session.get(null);
  return { disk: JSON.stringify(disk, null, 2), memory: JSON.stringify(memory) };
};

export function createCommands({ builtAt, context, evidence, panel, run, shop }) {
  let tab = null;
  let dialog = null;
  const panelErrors = [];
  panel.on("pageerror", (error) => panelErrors.push(error.message));

  const pageFor = (target) => {
    if (target === "panel") return panel;
    if (target !== "shop") throw new Error('The target must be "shop" or "panel".');
    if (!tab || tab.isClosed()) throw new Error("The shop tab is not open. Run: open");
    return tab;
  };

  const fileFor = (label, extension) => {
    if (!/^[\w-]+$/.test(label ?? "")) throw new Error("A label of letters, numbers and - is required.");
    return join(evidence, `${label}${extension}`);
  };

  const shown = (path) => relative(ROOT, path).replaceAll("\\", "/");

  async function save(path, content) {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, content);
    return `Saved ${shown(path)}`;
  }

  async function front(target, name) {
    const page = pageFor(target);
    const recorded = target === "panel" && RECORDS_FRONT_TAB.has(name);
    await (recorded ? pageFor("shop") : page).bringToFront();
    return page;
  }

  async function openTab(path = "") {
    if (!tab || tab.isClosed()) {
      tab = await context.newPage();
      tab.on("dialog", (opened) => {
        dialog = opened;
      });
    }
    await tab.goto(new globalThis.URL(path, `${shop.shopUrl}/`).href);
    await tab.bringToFront();
    return `Shop tab at ${tab.url()}`;
  }

  async function doctor() {
    const change = await lastSourceChange();
    const version = await globalThis
      .fetch(`${shop.shopUrl}/version.json`)
      .then(async (response) => (await response.json()).version)
      .catch(() => null);
    const { version: expected } = JSON.parse(await readFile(join(ROOT, "package.json"), "utf8"));
    const loaded = await panel
      .evaluate(() => globalThis.chrome.runtime.getManifest().version)
      .catch(() => null);
    const heading = await panel
      .getByRole("heading", { level: 1 })
      .textContent()
      .catch(() => null);
    const checks = [
      ["extension", loaded === expected, `loaded ${loaded}, package.json ${expected}`],
      [
        "build",
        change.at < builtAt,
        change.at < builtAt
          ? `newer than every source file`
          : `${shown(change.file)} changed after the build. Stop and launch again`,
      ],
      ["panel", heading !== null, `heading "${heading}"`],
      ["panel errors", panelErrors.length === 0, panelErrors.join("; ") || "none"],
      ["shop", version !== null, `${shop.shopUrl} version ${version}`],
      ["dialog", dialog === null, dialog ? `open: ${dialog.message()}` : "none open"],
    ];
    const report = checks.map(([name, ok, detail]) => `${ok ? "ok  " : "FAIL"} ${name}: ${detail}`);
    const output = [`run ${run}`, ...report].join("\n");
    if (checks.some(([, ok]) => !ok)) throw new Error(`doctor\n${output}`);
    return output;
  }

  const commands = {
    doctor,
    open: (_scope, path) => openTab(path),
    async "close-tab"() {
      await pageFor("shop").close();
      return "Closed the shop tab";
    },
    async "reload-panel"() {
      await panel.reload();
      return "Reloaded the panel";
    },
    async click(scope, target, role, name) {
      const page = await front(target, name);
      const clicked = locate(page, role, name, scope).click();
      if (target === "panel") {
        await clicked;
        return `Clicked ${role} "${name}"`;
      }
      let watch;
      const opened = new Promise((resolve) => {
        watch = () => {
          resolve(true);
        };
        page.once("dialog", watch);
      });
      const blocked = await Promise.race([clicked.then(() => false), opened]);
      page.off("dialog", watch);
      if (!blocked) return `Clicked ${role} "${name}"`;
      clicked.catch(() => undefined);
      return `Clicked ${role} "${name}". The page opened a ${dialog.type()}: ${dialog.message()}`;
    },
    async fill(scope, target, role, name, value) {
      if (value === undefined) throw new Error("A value is required.");
      await locate(await front(target), role, name, scope).fill(value);
      return `Filled ${role} "${name}"`;
    },
    async select(scope, target, role, name, value) {
      if (value === undefined) throw new Error("A value is required.");
      await locate(await front(target), role, name, scope).selectOption(value);
      return `Selected "${value}" in ${role} "${name}"`;
    },
    async wait(scope, target, role, name, text) {
      const found = locate(pageFor(target), role, name, scope);
      await (text === undefined ? found : found.filter({ hasText: text })).waitFor({
        timeout: WAIT,
      });
      return `Visible: ${role} "${name}": ${(await found.innerText()).replaceAll(/\s+/g, " ")}`;
    },
    async gone(scope, target, role, name) {
      await locate(pageFor(target), role, name, scope).waitFor({ state: "hidden", timeout: WAIT });
      return `Not visible: ${role} "${name}"`;
    },
    async dialog(_scope, answer) {
      if (!dialog) throw new Error("The shop has no dialog open.");
      if (answer !== "accept" && answer !== "dismiss") throw new Error("Use accept or dismiss.");
      const message = dialog.message();
      await dialog[answer]();
      dialog = null;
      return `Answered "${message}" with ${answer}`;
    },
    async snapshot(_scope, target, label) {
      const path = fileFor(label, ".aria.yml");
      const tree = await pageFor(target).locator("body").ariaSnapshot();
      return `${tree}\n${await save(path, `${tree}\n`)}`;
    },
    async screenshot(_scope, target, label) {
      const path = fileFor(label, ".png");
      return save(path, await pageFor(target).screenshot({ fullPage: target === "panel" }));
    },
    async download(scope, label, name = "Export .zip") {
      const path = fileFor(label, ".zip");
      const page = await front("panel");
      const [download] = await Promise.all([
        page.waitForEvent("download"),
        locate(page, "button", name, scope).click(),
      ]);
      await download.saveAs(path);
      const files = Object.entries(unzipSync(await readFile(path))).filter(
        ([file]) => !file.endsWith("/"),
      );
      const names = [];
      for (const [file, content] of files) {
        const inner = file.slice(file.indexOf("/") + 1);
        await save(join(evidence, label, inner), content);
        names.push(`  ${inner} (${content.length} bytes)`);
      }
      return [`Saved ${shown(path)} as ${download.suggestedFilename()}`, ...names].join("\n");
    },
    async stored(_scope, label, ...texts) {
      const path = fileFor(label, ".stored.json");
      const { disk, memory } = await panel.evaluate(readStorage);
      const has = (content, text) => (content.includes(text) ? "PRESENT" : "absent");
      const found = texts.map(
        (text) => `${text}: disk ${has(disk, text)}, memory ${has(memory, text)}`,
      );
      return [await save(path, disk), ...found].join("\n");
    },
  };

  return async ({ command, args, inside, nth }) => {
    if (!Object.hasOwn(commands, command)) throw new Error(`Unknown command "${command}".`);
    return commands[command]({ inside, nth }, ...args);
  };
}
