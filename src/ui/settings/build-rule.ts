import {
  ENDPOINT_PATH,
  FIELD_PATH,
  VARIABLE_PATH,
  type BuildRule,
  type BuildSource,
} from "@/core/model/settings";

export type RuleKind = BuildSource["kind"];

export interface RuleDraft {
  site: string;
  kind: RuleKind;
  target: string;
  field: string;
}

export type RuleResult = { ok: true; rule: BuildRule } | { ok: false; problem: string };

function siteFrom(text: string): string | null {
  const address = /^https?:\/\//i.test(text) ? text : `https://${text}`;
  return URL.canParse(address) ? new URL(address).host : null;
}

function isSelector(text: string): boolean {
  try {
    document.createDocumentFragment().querySelector(text);
    return true;
  } catch {
    return false;
  }
}

export function ruleFrom(draft: RuleDraft): RuleResult {
  const site = siteFrom(draft.site.trim());
  const target = draft.target.trim();
  const field = draft.field.trim();
  if (site === null) return { ok: false, problem: "Write a site such as staging.example.com." };
  switch (draft.kind) {
    case "selector":
      return isSelector(target)
        ? { ok: true, rule: { site, kind: "selector", selector: target } }
        : { ok: false, problem: "That is not a valid CSS selector." };
    case "variable":
      return VARIABLE_PATH.test(target)
        ? { ok: true, rule: { site, kind: "variable", path: target } }
        : { ok: false, problem: "Write only the name of the variable, such as APP.version." };
    case "endpoint":
      if (!ENDPOINT_PATH.test(target)) {
        return { ok: false, problem: "Write a path of the same site, such as /version.json." };
      }
      if (field !== "" && !FIELD_PATH.test(field)) {
        return { ok: false, problem: "Write the JSON field as build.version." };
      }
      return {
        ok: true,
        rule: { site, kind: "endpoint", path: target, ...(field !== "" && { field }) },
      };
  }
}

export function ruleText(rule: BuildRule): string {
  switch (rule.kind) {
    case "selector":
      return rule.selector;
    case "variable":
      return rule.path;
    case "endpoint":
      return rule.field === undefined ? rule.path : `${rule.path} (${rule.field})`;
  }
}
