import { useState, type SubmitEvent } from "react";
import type { BuildRule } from "@/core/model/settings";
import { IconButton } from "../components/IconButton";
import { ruleFrom, ruleText, type RuleDraft, type RuleKind } from "./build-rule";

interface BuildRulesProps {
  rules: readonly BuildRule[];
  currentSite: string | undefined;
  onChange: (rules: BuildRule[]) => void;
}

const KINDS: Record<RuleKind, { name: string; target: string; example: string }> = {
  selector: { name: "Text on the page", target: "CSS selector", example: "footer .version" },
  variable: { name: "JavaScript variable", target: "Variable name", example: "APP.version" },
  endpoint: { name: "Path of the site", target: "Path", example: "/version.json" },
};

const KIND_NAMES = Object.keys(KINDS) as RuleKind[];

export function BuildRules({ rules, currentSite, onChange }: BuildRulesProps) {
  const empty: RuleDraft = { site: currentSite ?? "", kind: "selector", target: "", field: "" };
  const [draft, setDraft] = useState(empty);
  const [problem, setProblem] = useState<string | null>(null);
  const { target, example } = KINDS[draft.kind];

  function change(changes: Partial<RuleDraft>): void {
    setDraft({ ...draft, ...changes });
  }

  function add(event: SubmitEvent): void {
    event.preventDefault();
    const result = ruleFrom(draft);
    setProblem(result.ok ? null : result.problem);
    if (!result.ok) return;
    onChange([...rules.filter(({ site }) => site !== result.rule.site), result.rule]);
    setDraft(empty);
  }

  return (
    <section aria-labelledby="build-rules-title">
      <h2 id="build-rules-title">Where to find the version</h2>
      <p className="hint">
        Common version tags are found without a rule. Add one for a site that shows its version
        somewhere else. It applies from the next recording, and each site has one rule.
      </p>
      {rules.length > 0 && (
        <ul className="card rows">
          {rules.map((rule) => (
            <li key={rule.site}>
              <span className="grow">
                <strong>{rule.site}</strong>
                <small>
                  {KINDS[rule.kind].name}: <code>{ruleText(rule)}</code>
                </small>
              </span>
              <IconButton
                icon="trash"
                label={`Remove the rule for ${rule.site}`}
                onClick={() => {
                  onChange(rules.filter(({ site }) => site !== rule.site));
                }}
              />
            </li>
          ))}
        </ul>
      )}
      <form className="fields" onSubmit={add}>
        <label>
          Site
          <input
            required
            value={draft.site}
            placeholder="staging.example.com"
            onChange={(event) => {
              change({ site: event.target.value });
            }}
          />
        </label>
        <label>
          The version is in
          <select
            value={draft.kind}
            onChange={(event) => {
              const kind = KIND_NAMES.find((name) => name === event.target.value);
              if (kind) change({ kind, target: "", field: "" });
            }}
          >
            {KIND_NAMES.map((kind) => (
              <option key={kind} value={kind}>
                {KINDS[kind].name}
              </option>
            ))}
          </select>
        </label>
        <label>
          {target}
          <input
            required
            value={draft.target}
            placeholder={example}
            onChange={(event) => {
              change({ target: event.target.value });
            }}
          />
        </label>
        {draft.kind === "endpoint" && (
          <label>
            JSON field, if it is not version, build, commit or release
            <input
              value={draft.field}
              placeholder="build.version"
              onChange={(event) => {
                change({ field: event.target.value });
              }}
            />
          </label>
        )}
        {problem !== null && (
          <p role="alert" className="error">
            {problem}
          </p>
        )}
        <button type="submit">Save rule</button>
      </form>
    </section>
  );
}
