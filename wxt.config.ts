import { defineConfig } from "wxt";

export default defineConfig({
  srcDir: "src",
  imports: false,
  modules: ["@wxt-dev/module-react"],
  manifest: {
    name: "QA Evidence Recorder",
    action: { default_title: "Open QA Evidence Recorder" },
    commands: {
      "mark-bug": {
        suggested_key: { default: "Alt+Shift+M" },
        description: "Mark a bug and capture the page",
      },
    },
    permissions: ["debugger", "sidePanel", "storage", "unlimitedStorage"],
  },
});
