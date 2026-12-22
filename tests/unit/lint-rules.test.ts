import { ESLint } from "eslint";
import tseslint from "typescript-eslint";
import { describe, expect, it } from "vitest";

const eslint = new ESLint({ overrideConfig: [tseslint.configs.disableTypeChecked] });

async function failingRules(filePath: string, code: string): Promise<(string | null)[]> {
  const results = await eslint.lintText(code, { filePath });
  return results.flatMap((result) => result.messages.map((message) => message.ruleId));
}

const importing = (path: string) =>
  `import { thing } from "${path}";\nexport const used = thing;\n`;

describe("layer imports", () => {
  it.each([
    ["src/core/a.ts", "@/platform/storage/database"],
    ["src/core/report/a.ts", "../../application/ports"],
    ["src/core/a.ts", "wxt/browser"],
    ["src/application/a.ts", "@/platform/cdp/client"],
    ["src/application/a.ts", "@/ui/App"],
    ["src/platform/cdp/a.ts", "@/application/mark-bug"],
    ["src/platform/cdp/a.ts", "@/ui/App"],
    ["src/core/model/a.ts", "devtools-protocol"],
    ["src/application/a.ts", "devtools-protocol"],
    ["src/ui/a.tsx", "devtools-protocol"],
    ["src/recorder/a.ts", "@/core/redaction/redact"],
    ["src/recorder/a.ts", "wxt/browser"],
    ["src/ui/a.tsx", "@/platform/storage/database"],
    ["src/ui/a.tsx", "wxt/browser"],
  ])("rejects %s importing %s", async (filePath, path) => {
    expect(await failingRules(filePath, importing(path))).toContain("no-restricted-imports");
  });

  it.each([
    ["src/core/report/a.ts", "../model/events"],
    ["src/core/normalize/a.ts", "devtools-protocol"],
    ["src/application/a.ts", "@/core/model/session"],
    ["src/platform/cdp/a.ts", "@/application/ports"],
    ["src/platform/cdp/a.ts", "wxt/browser"],
    ["src/recorder/a.ts", "@/core/model/events"],
    ["src/ui/a.tsx", "@/application/ports"],
    ["src/entrypoints/a.ts", "@/platform/cdp/client"],
  ])("accepts %s importing %s", async (filePath, path) => {
    expect(await failingRules(filePath, importing(path))).toEqual([]);
  });

  it("rejects extension globals outside platform", async () => {
    const code = "export const id = chrome.runtime.id;\n";
    expect(await failingRules("src/core/a.ts", code)).toContain("no-restricted-globals");
    expect(await failingRules("src/ui/a.tsx", code)).toContain("no-restricted-globals");
  });

  it("rejects dynamic imports", async () => {
    const code = 'export const load = () => import("@/platform/cdp/client");\n';
    expect(await failingRules("src/core/a.ts", code)).toContain("no-restricted-syntax");
  });
});

describe("comments", () => {
  it.each(["TODO: later", "FIXME", "HACK around it"])("rejects %s", async (comment) => {
    const code = `// ${comment}\nexport const value = 1;\n`;
    expect(await failingRules("src/core/a.ts", code)).toContain("no-warning-comments");
  });

  it.each(["@ts-ignore", "@ts-expect-error: known", "@ts-nocheck"])(
    "rejects %s",
    async (comment) => {
      const code = `// ${comment}\nexport const value = 1;\n`;
      expect(await failingRules("src/core/a.ts", code)).toContain(
        "@typescript-eslint/ban-ts-comment",
      );
    },
  );

  it("rejects eslint-disable and does not honor it", async () => {
    const code = "/* eslint-disable */\nexport const id = chrome.runtime.id;\n";
    const rules = await failingRules("src/core/a.ts", code);
    expect(rules).toContain("no-warning-comments");
    expect(rules).toContain("no-restricted-globals");
  });

  it("accepts a link to external documentation", async () => {
    const code =
      "// https://developer.chrome.com/docs/extensions/reference/api/debugger\nexport const value = 1;\n";
    expect(await failingRules("src/core/a.ts", code)).toEqual([]);
  });
});
