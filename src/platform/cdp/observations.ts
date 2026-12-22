import type { ProtocolMapping } from "devtools-protocol/types/protocol-mapping";
import type { Observation } from "@/application/ports";
import type { EventDraft } from "@/core/model/draft";
import type { NetworkSignal } from "@/core/model/network-signal";
import { isEventStream } from "@/core/normalize/body";
import { consoleCallDraft, exceptionDraft, logEntryDraft } from "@/core/normalize/console";
import { dialogDraft } from "@/core/normalize/dialog";
import { stepDraft } from "@/core/normalize/step";
import {
  failedSignal,
  finishedSignal,
  requestHeadersSignal,
  requestSignal,
  responseHeadersSignal,
  responseSignal,
} from "@/core/normalize/network";
import { isRecorderBinding } from "./recorder";

type Events = ProtocolMapping.Events;
type Observers = {
  [Name in keyof Events]?: (event: Events[Name][0], now: number) => Observation[];
};

const recorded = (draft: EventDraft | null): Observation[] =>
  draft ? [{ type: "event", draft }] : [];

const network = (signal: NetworkSignal | null): Observation[] =>
  signal ? [{ type: "network", signal }] : [];

const OBSERVERS: Observers = {
  "Runtime.consoleAPICalled": (event) => recorded(consoleCallDraft(event)),
  "Runtime.exceptionThrown": (event) => recorded(exceptionDraft(event)),
  "Runtime.bindingCalled": (event) =>
    isRecorderBinding(event.name) ? recorded(stepDraft(event)) : [],
  "Log.entryAdded": (event) => recorded(logEntryDraft(event)),
  "Page.javascriptDialogOpening": (event, now) => recorded(dialogDraft(event, now)),
  "Page.javascriptDialogClosed": ({ result }) => [{ type: "dialog-closed", accepted: result }],
  "Network.requestWillBeSent": (event) => network(requestSignal(event)),
  "Network.requestWillBeSentExtraInfo": (event) => network(requestHeadersSignal(event)),
  "Network.responseReceived": (event) => [
    ...network(responseSignal(event)),
    ...(isEventStream(event.response.mimeType)
      ? [{ type: "uncaptured-channel", channel: "eventsource" } as const]
      : []),
  ],
  "Network.responseReceivedExtraInfo": (event) => network(responseHeadersSignal(event)),
  "Network.loadingFinished": (event, now) => network(finishedSignal(event, now)),
  "Network.loadingFailed": (event, now) => network(failedSignal(event, now)),
  "Target.attachedToTarget": ({ targetInfo }) =>
    targetInfo.type === "iframe"
      ? [{ type: "uncaptured-channel", channel: "cross-origin-iframe" }]
      : [],
  "Network.webSocketCreated": () => [{ type: "uncaptured-channel", channel: "websocket" }],
};

const observers = new Map(Object.entries(OBSERVERS)) as ReadonlyMap<
  string,
  (event: unknown, now: number) => Observation[]
>;

export function observationsFrom(method: string, event: unknown, now: number): Observation[] {
  return observers.get(method)?.(event, now) ?? [];
}
