import type { NavigationEvent, ScriptEvent, StepEvent } from "../model/events";

const quoted = (text: string) => `"${text}"`;

function stepText({ action, element, label, value = "" }: StepEvent): string {
  const name = quoted(label);
  switch (action) {
    case "click":
      return element === "element" ? `Click ${name}` : `Click ${element} ${name}`;
    case "fill":
      return value === "" ? `Clear ${name}` : `Fill ${name} with ${quoted(value)}`;
    case "select":
      return value === "" ? `Select ${name}` : `Select ${quoted(value)} in ${name}`;
    case "check":
      return `Check ${name}`;
    case "uncheck":
      return `Uncheck ${name}`;
    case "choose-file":
      return value === "" ? `Remove the file from ${name}` : `Choose ${quoted(value)} in ${name}`;
    case "submit":
      return `Submit form ${name}`;
    case "press-enter":
      return `Press Enter in ${name}`;
    case "press-escape":
      return "Press Escape";
  }
}

function destination(url: string, previousUrl: string | undefined): string {
  const target = URL.parse(url);
  if (!target || target.origin === "null") return url;
  const sameSite = target.origin === URL.parse(previousUrl ?? "")?.origin;
  return sameSite ? target.pathname + target.search + target.hash : url;
}

const scriptText = ({ id, name }: ScriptEvent, scripts: readonly ScriptEvent[]) =>
  name === undefined
    ? `Run script ${String(scripts.findIndex((script) => script.id === id) + 1)}`
    : `Run script ${quoted(name)}`;

export function actionTexts(
  actions: readonly (StepEvent | NavigationEvent | ScriptEvent)[],
  scripts: readonly ScriptEvent[] = [],
): string[] {
  return actions.map((action, index) => {
    switch (action.type) {
      case "step":
        return stepText(action);
      case "script":
        return scriptText(action, scripts);
      case "navigation":
        return `Navigate to ${destination(action.url, actions[index - 1]?.url)}`;
    }
  });
}
