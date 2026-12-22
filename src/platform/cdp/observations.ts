import type { ProtocolMapping } from "devtools-protocol/types/protocol-mapping";
import type { Observation } from "@/application/ports";
import { consoleCallDraft, exceptionDraft, logEntryDraft } from "@/core/normalize/console";
import { dialogDraft } from "@/core/normalize/dialog";
import type { EventDraft } from "@/core/model/draft";

type Events = ProtocolMapping.Events;
type Observers = {
  [Name in keyof Events]?: (event: Events[Name][0], now: number) => Observation | null;
};

const recorded = (draft: EventDraft | null): Observation | null =>
  draft && { type: "event", draft };

const OBSERVERS: Observers = {
  "Runtime.consoleAPICalled": (event) => recorded(consoleCallDraft(event)),
  "Runtime.exceptionThrown": (event) => recorded(exceptionDraft(event)),
  "Log.entryAdded": (event) => recorded(logEntryDraft(event)),
  "Page.javascriptDialogOpening": (event, now) => recorded(dialogDraft(event, now)),
  "Page.javascriptDialogClosed": ({ result }) => ({ type: "dialog-closed", accepted: result }),
};

const observers = new Map(Object.entries(OBSERVERS)) as ReadonlyMap<
  string,
  (event: unknown, now: number) => Observation | null
>;

export function observationFrom(method: string, event: unknown, now: number): Observation | null {
  return observers.get(method)?.(event, now) ?? null;
}
