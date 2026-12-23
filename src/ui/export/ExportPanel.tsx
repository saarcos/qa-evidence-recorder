import { useEffect, useState } from "react";
import type { HarContent, SessionExporter, TokenAvailability } from "@/application/export-session";
import type { SessionCounters } from "@/application/ports";
import type { Session } from "@/core/model/session";
import { environmentText } from "@/core/report/environment-text";
import { Icon } from "../components/Icon";
import { Notice } from "../components/Notice";
import { ScreenBar } from "../components/ScreenBar";
import { UnknownVariables } from "../components/UnknownVariables";
import type { EditableSettings } from "../settings/use-settings";
import { tokenNotice } from "./notices";

interface ExportPanelProps {
  session: Session;
  counters: SessionCounters;
  bugs: number;
  steps: number;
  exporter: SessionExporter;
  editable: EditableSettings;
  download: (fileName: string, content: Uint8Array<ArrayBuffer>) => void;
  onBack: () => void;
}

type Step = "ready" | "confirming" | "exporting";

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

const amount = (count: number, name: string) => `${String(count)} ${name}${count === 1 ? "" : "s"}`;

export function ExportPanel({
  session,
  counters,
  bugs,
  steps,
  exporter,
  editable,
  download,
  onBack,
}: ExportPanelProps) {
  const { id: sessionId, build, environment } = session;
  const [tokens, setTokens] = useState<TokenAvailability | null>(null);
  const [withTokens, setWithTokens] = useState(false);
  const [step, setStep] = useState<Step>("ready");
  const [chosenTemplateId, setChosenTemplateId] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const templates = editable.settings?.ticketTemplates ?? [];
  const templateId = chosenTemplateId ?? editable.settings?.lastTemplateId;
  const template = templates.find(({ id }) => id === templateId) ?? templates[0];
  const shownProblem = problem ?? editable.problem;

  useEffect(() => {
    let shown = true;
    exporter.tokenAvailability(sessionId).then(
      (availability) => {
        if (shown) setTokens(availability);
      },
      (error: unknown) => {
        if (shown) setProblem(messageOf(error));
      },
    );
    return () => {
      shown = false;
    };
  }, [exporter, sessionId]);

  async function exportWith(har: HarContent): Promise<void> {
    if (!template) return;
    setStep("exporting");
    setProblem(null);
    try {
      const { fileName, content } = await exporter.exportSession({
        sessionId,
        har,
        templateId: template.id,
      });
      download(fileName, content);
      if (bugs > 0) await editable.save({ lastTemplateId: template.id });
    } catch (error) {
      setProblem(`The export failed: ${messageOf(error)}`);
    } finally {
      setWithTokens(false);
      setStep("ready");
    }
  }

  const canRestore = tokens !== null && tokens.missing < tokens.used;
  const choices = [
    {
      label: "Hidden tokens",
      explanation: "Safer to attach to a ticket.",
      value: false,
      available: true,
    },
    {
      label: "Real tokens",
      explanation: tokenNotice(tokens),
      value: true,
      available: canRestore,
    },
  ];

  return (
    <>
      <ScreenBar title="Export evidence" onBack={onBack} />
      <div className="content">
        <dl className="card facts">
          <div>
            <dt>Evidence</dt>
            <dd>
              {[
                amount(bugs, "bug"),
                amount(steps, "step"),
                amount(counters.screenshots, "screenshot"),
              ].join(", ")}
            </dd>
          </div>
          <div>
            <dt>Errors</dt>
            <dd>
              {[
                amount(counters.consoleErrors, "console error"),
                amount(counters.failedRequests, "failed request"),
              ].join(", ")}
            </dd>
          </div>
          <div>
            <dt>Version</dt>
            <dd>{build.value ?? "Not detected"}</dd>
          </div>
          <div>
            <dt>Environment</dt>
            <dd>{environmentText(environment)}</dd>
          </div>
        </dl>
        {bugs > 0 && template && (
          <section className="fields" aria-label="Ticket template">
            <label>
              Ticket template
              <select
                value={template.id}
                disabled={step !== "ready"}
                onChange={(event) => {
                  setChosenTemplateId(event.target.value);
                }}
              >
                {templates.map(({ id, name }) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <UnknownVariables template={template.text} />
          </section>
        )}
        <fieldset className="choices">
          <legend>Network log (HAR)</legend>
          <div className="card">
            {choices.map(({ label, explanation, value, available }) => (
              <div key={label} className="choice">
                <input
                  type="radio"
                  name="har"
                  id={`har-${String(value)}`}
                  checked={withTokens === value}
                  disabled={!available || step !== "ready"}
                  aria-describedby={`har-${String(value)}-text`}
                  onChange={() => {
                    setWithTokens(value);
                  }}
                />
                <div>
                  <label htmlFor={`har-${String(value)}`}>{label}</label>
                  <small id={`har-${String(value)}-text`}>{explanation}</small>
                </div>
              </div>
            ))}
          </div>
        </fieldset>
        {counters.screenshots > 0 && (
          <Notice>
            Screenshots are exported exactly as the page looked. Passwords, tokens and personal data
            visible in them are not hidden, so check each image before sharing it.
          </Notice>
        )}
        <details>
          <summary>Check the files before sharing them</summary>
          <p>Passwords and known tokens are hidden, but these are not detected:</p>
          <ul>
            <li>Personal data, such as names and emails.</li>
            <li>Secrets sent under a name the extension does not know.</li>
            <li>Tokens the page printed to the console without a label.</li>
            <li>The content of files uploaded in a form.</li>
          </ul>
        </details>
      </div>
      <footer>
        {shownProblem !== null && (
          <p role="alert" className="error">
            {shownProblem}
          </p>
        )}
        {step === "confirming" ? (
          <div role="group" aria-label="Confirm real tokens">
            <p>
              Anyone with this file can use the account you tested with. Share it only with people
              you trust. Passwords stay hidden.
            </p>
            <div className="actions">
              <button
                type="button"
                className="secondary"
                autoFocus
                onClick={() => {
                  setStep("ready");
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  void exportWith("real-tokens");
                }}
              >
                Export with tokens
              </button>
            </div>
          </div>
        ) : (
          <div className="actions">
            <button
              type="button"
              disabled={step === "exporting" || !template}
              onClick={() => {
                if (withTokens) setStep("confirming");
                else void exportWith("redacted");
              }}
            >
              <Icon name="download" />
              {step === "exporting" ? "Exporting…" : "Export .zip"}
            </button>
          </div>
        )}
      </footer>
    </>
  );
}
