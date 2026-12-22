import { defineBackground } from "wxt/utils/define-background";
import { openSidePanelOnActionClick } from "@/platform/browser/side-panel";

export default defineBackground(() => {
  void openSidePanelOnActionClick();
});
