import type Protocol from "devtools-protocol";
import type { EventDraft } from "../model/draft";

type NavigationDraft = Extract<EventDraft, { type: "navigation" }>;

export const frameUrl = ({ url, urlFragment, unreachableUrl }: Protocol.Page.Frame): string =>
  unreachableUrl ?? url + (urlFragment ?? "");

export function navigationDraft(url: string, at: number, spa: boolean): NavigationDraft {
  return { type: "navigation", at, url, spa };
}
