import type { ProtocolMapping } from "devtools-protocol/types/protocol-mapping";
import type { Observation } from "@/application/ports";
import { frameUrl, navigationDraft } from "@/core/normalize/navigation";
import type { SendCommand } from "./client";

type Events = ProtocolMapping.Events;

interface MainFrame {
  id: string;
  url: string;
}

export interface NavigationObserver {
  start: (tabId: number, now: number) => Promise<Observation>;
  loaded: (
    tabId: number,
    event: Events["Page.frameNavigated"][0],
    now: number,
  ) => Observation | null;
  movedWithinDocument: (
    tabId: number,
    event: Events["Page.navigatedWithinDocument"][0],
    now: number,
  ) => Promise<Observation | null>;
}

const observed = (url: string, now: number, spa: boolean): Observation => ({
  type: "event",
  draft: navigationDraft(url, now, spa),
});

export function createNavigationObserver(send: SendCommand): NavigationObserver {
  const mainFrames = new Map<number, MainFrame>();

  async function readMainFrame(tabId: number): Promise<MainFrame> {
    const { frameTree } = await send({ tabId }, "Page.getFrameTree");
    return { id: frameTree.frame.id, url: frameUrl(frameTree.frame) };
  }

  async function mainFrameIdOr(fallback: string, tabId: number): Promise<string> {
    try {
      return (await readMainFrame(tabId)).id;
    } catch {
      return fallback;
    }
  }

  return {
    async start(tabId, now) {
      const frame = await readMainFrame(tabId);
      mainFrames.set(tabId, frame);
      return observed(frame.url, now, false);
    },

    loaded(tabId, { frame }, now) {
      if (frame.parentId !== undefined) return null;
      const url = frameUrl(frame);
      mainFrames.set(tabId, { id: frame.id, url });
      return observed(url, now, false);
    },

    async movedWithinDocument(tabId, { frameId, url }, now) {
      const known = mainFrames.get(tabId);
      const id = known?.id ?? (await mainFrameIdOr(frameId, tabId));
      if (frameId !== id || url === known?.url) return null;
      mainFrames.set(tabId, { id, url });
      return observed(url, now, true);
    },
  };
}
