import { readFile, readdir, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = fileURLToPath(new globalThis.URL("../../../../", import.meta.url));
export const RUNS = join(ROOT, ".output", "verify");
export const SCRATCH_PREFIX = join(tmpdir(), "verify-qa-evidence-recorder-");

const BUILD_INPUTS = ["src", "public", "wxt.config.ts", "package.json"];

export const instanceFile = (run) => join(RUNS, run, "instance.json");

export async function findInstance(run) {
  const runs = run === undefined ? await readdir(RUNS).catch(() => []) : [run];
  const found = [];
  for (const name of runs) {
    const content = await readFile(instanceFile(name), "utf8").catch(() => null);
    if (content !== null) found.push(JSON.parse(content));
  }
  if (found.length === 1) return found[0];
  if (found.length === 0) throw new Error("No instance is running. Launch one first.");
  const names = found.map((instance) => instance.run).join(", ");
  throw new Error(`Several instances exist (${names}). Choose yours with --run <id>.`);
}

export async function request({ port, token }, message) {
  const response = await globalThis.fetch(`http://127.0.0.1:${port}/`, {
    method: "POST",
    headers: { authorization: token },
    body: JSON.stringify(message),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

export async function removeInstance({ run, scratch }) {
  if (scratch.startsWith(SCRATCH_PREFIX)) {
    await rm(scratch, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
  await rm(instanceFile(run), { force: true });
}

export async function lastSourceChange() {
  let latest = { file: "", at: 0 };
  const visit = async (path) => {
    const info = await stat(path);
    if (info.isDirectory()) {
      for (const name of await readdir(path)) await visit(join(path, name));
    } else if (info.mtimeMs > latest.at) {
      latest = { file: path, at: info.mtimeMs };
    }
  };
  for (const input of BUILD_INPUTS) await visit(join(ROOT, input));
  return latest;
}
