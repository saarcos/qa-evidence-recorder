import type { Bug, Screenshot } from "../model/bug";
import { HIDDEN_VALUE, type SessionEvent } from "../model/events";
import type { NetworkEntry } from "../model/network";
import { MAX_RESULT_LENGTH } from "../model/script";
import type { Session } from "../model/session";
import type { RecoverableToken } from "./markers";
import { createScrubber, type RedactionOptions, type Scrubber } from "./scrubber";

class RedactedValue<T> {
  protected readonly sealed = true;

  constructor(readonly value: T) {}
}

export type Redacted<T> = RedactedValue<T>;

export interface RedactionResult<T> {
  data: Redacted<T>;
  newTokens: RecoverableToken[];
}

function redactWith<T>(clean: (value: T, scrubber: Scrubber) => T) {
  return (value: T, options: RedactionOptions): RedactionResult<T> => {
    const scrubber = createScrubber(options);
    const data = new RedactedValue(clean(value, scrubber));
    return { data, newTokens: scrubber.newTokens() };
  };
}

const cut = (text: string) =>
  text.length > MAX_RESULT_LENGTH ? `${text.slice(0, MAX_RESULT_LENGTH)}…` : text;

function cleanEvent(event: SessionEvent, { text, url, labelled }: Scrubber): SessionEvent {
  switch (event.type) {
    case "step":
      return {
        ...event,
        label: text(event.label),
        selector: text(event.selector),
        url: url(event.url),
        ...(event.value !== undefined && {
          value: event.value === HIDDEN_VALUE ? HIDDEN_VALUE : labelled(event.label, event.value),
        }),
      };
    case "navigation":
      return { ...event, url: url(event.url) };
    case "console":
      return {
        ...event,
        text: text(event.text),
        ...(event.stack !== undefined && { stack: text(event.stack) }),
      };
    case "dialog":
      return { ...event, message: text(event.message), url: url(event.url) };
    case "script":
      return {
        ...event,
        code: text(event.code),
        url: url(event.url),
        ...(event.name !== undefined && { name: text(event.name) }),
        ...(event.result !== undefined && { result: cut(text(event.result)) }),
        ...(event.error !== undefined && { error: cut(text(event.error)) }),
      };
    case "gap":
      return event;
  }
}

function cleanNetworkEntry(entry: NetworkEntry, scrubber: Scrubber): NetworkEntry {
  const { request, response } = entry;
  return {
    ...entry,
    request: {
      ...request,
      url: scrubber.url(request.url),
      headers: scrubber.headers(request.headers),
      ...(request.body && { body: scrubber.body(request.body) }),
    },
    ...(response && {
      response: {
        ...response,
        headers: scrubber.headers(response.headers),
        ...(response.body && { body: scrubber.body(response.body) }),
      },
    }),
    ...(entry.error !== undefined && { error: scrubber.text(entry.error) }),
  };
}

function cleanBug(bug: Bug, { text, url }: Scrubber): Bug {
  return {
    ...bug,
    url: url(bug.url),
    title: text(bug.title),
    ...(bug.dialogMessage !== undefined && { dialogMessage: text(bug.dialogMessage) }),
    ...(bug.summary !== undefined && { summary: text(bug.summary) }),
    ...(bug.actual !== undefined && { actual: text(bug.actual) }),
    ...(bug.expected !== undefined && { expected: text(bug.expected) }),
    ...(bug.acceptanceCriteria !== undefined && {
      acceptanceCriteria: text(bug.acceptanceCriteria),
    }),
  };
}

function cleanSession(session: Session, { text }: Scrubber): Session {
  const { build } = session;
  return {
    ...session,
    build: { ...build, value: build.value === null ? null : text(build.value) },
  };
}

function cleanScreenshot(screenshot: Screenshot, { url }: Scrubber): Screenshot {
  return { ...screenshot, url: url(screenshot.url) };
}

export const redactEvent = redactWith(cleanEvent);
export const redactNetworkEntry = redactWith(cleanNetworkEntry);
export const redactBug = redactWith(cleanBug);
export const redactSession = redactWith(cleanSession);
export const redactScreenshot = redactWith(cleanScreenshot);
