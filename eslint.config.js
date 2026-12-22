import eslint from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import reactHooks from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";

const FROM_ANOTHER_LAYER = "^(@/|~/|(\\.\\./)+)";

const outside = (allowed, forbiddenPaths) => ({
  regex: `${FROM_ANOTHER_LAYER}(${forbiddenPaths.join("|")})(?=/|$)`,
  message: `This layer may only import: ${allowed}. See IMPLEMENTATION.md 4.2.`,
});

const EXTENSION_APIS = {
  regex: "^wxt/(browser|testing)",
  message: "Extension APIs belong in platform. See IMPLEMENTATION.md 4.2.",
};

const CDP_TYPES = {
  regex: "^devtools-protocol",
  message: "CDP types stay in platform/cdp and core/normalize. See IMPLEMENTATION.md 4.3, A9.",
};

const EXTENSION_GLOBALS = ["chrome", "browser", "indexedDB"];
const DOM_GLOBALS = ["window", "document", "navigator", "localStorage", "sessionStorage"];

const layer = (name, patterns, globals) => ({
  files: [`src/${name}/**/*.{ts,tsx}`],
  rules: {
    "no-restricted-imports": ["error", { patterns }],
    "no-restricted-globals": ["error", ...globals],
  },
});

const CORE_IMPORTS = [
  outside("nothing", ["application", "platform", "recorder", "ui", "entrypoints"]),
  EXTENSION_APIS,
];
const CORE_GLOBALS = [...EXTENSION_GLOBALS, ...DOM_GLOBALS, "fetch"];

export default defineConfig(
  globalIgnores([".output/", ".wxt/", "coverage/"]),
  eslint.configs.recommended,
  tseslint.configs.strictTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        projectService: { allowDefaultProject: ["eslint.config.js"] },
        tsconfigRootDir: import.meta.dirname,
      },
    },
    linterOptions: { noInlineConfig: true },
    rules: {
      "no-warning-comments": [
        "error",
        { terms: ["todo", "fixme", "hack", "xxx", "eslint-disable"], location: "anywhere" },
      ],
      "no-empty-pattern": ["error", { allowObjectPatternsAsParameters: true }],
      "no-restricted-syntax": [
        "error",
        { selector: "ImportExpression", message: "Use static imports so layer rules apply." },
      ],
      "@typescript-eslint/ban-ts-comment": [
        "error",
        { "ts-ignore": true, "ts-expect-error": true, "ts-nocheck": true },
      ],
      "@typescript-eslint/consistent-type-imports": "error",
      "@typescript-eslint/switch-exhaustiveness-check": "error",
    },
  },
  { files: ["**/*.js"], extends: [tseslint.configs.disableTypeChecked] },
  {
    files: ["tests/fixtures/app/**/*.js"],
    languageOptions: {
      globals: Object.fromEntries(
        [
          ...DOM_GLOBALS,
          "FormData",
          "addEventListener",
          "alert",
          "confirm",
          "console",
          "fetch",
          "history",
          "location",
        ].map((name) => [name, "readonly"]),
      ),
    },
  },
  { files: ["src/**/*.tsx"], extends: [reactHooks.configs.flat.recommended] },
  layer("core", [...CORE_IMPORTS, CDP_TYPES], CORE_GLOBALS),
  layer("core/normalize", CORE_IMPORTS, CORE_GLOBALS),
  layer(
    "application",
    [outside("core", ["platform", "recorder", "ui", "entrypoints"]), EXTENSION_APIS, CDP_TYPES],
    [...EXTENSION_GLOBALS, ...DOM_GLOBALS],
  ),
  layer(
    "platform",
    [
      outside("core, application/ports", [
        "recorder",
        "ui",
        "entrypoints",
        "application(?!/ports$)",
      ]),
    ],
    ["localStorage"],
  ),
  layer(
    "recorder",
    [
      outside("core/model", ["application", "platform", "ui", "entrypoints", "core(?!/model/)"]),
      EXTENSION_APIS,
      CDP_TYPES,
    ],
    EXTENSION_GLOBALS,
  ),
  layer(
    "ui",
    [
      outside("core, application", ["platform", "recorder", "entrypoints"]),
      EXTENSION_APIS,
      CDP_TYPES,
    ],
    EXTENSION_GLOBALS,
  ),
);
