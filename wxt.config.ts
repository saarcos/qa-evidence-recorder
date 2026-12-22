import { defineConfig } from "wxt";

export default defineConfig({
  srcDir: "src",
  imports: false,
  modules: ["@wxt-dev/module-react"],
  manifest: {
    name: "QA Evidence Recorder",
    action: { default_title: "Open QA Evidence Recorder" },
    permissions: ["debugger", "sidePanel", "storage", "unlimitedStorage"],
  },
});
