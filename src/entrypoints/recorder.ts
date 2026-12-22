import { defineUnlistedScript } from "wxt/utils/define-unlisted-script";
import { BINDING_NAME_KEY } from "@/core/model/recorded-step";
import { observeSteps } from "@/recorder/observe-steps";

export default defineUnlistedScript(() => {
  const world = globalThis as unknown as Record<string, unknown>;
  const send = world[String(world[BINDING_NAME_KEY])] as (payload: string) => void;
  observeSteps(window, (step) => {
    send(JSON.stringify(step));
  });
});
