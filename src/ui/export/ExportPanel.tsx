import { useEffect, useState } from "react";
import type { HarContent, SessionExporter, TokenAvailability } from "@/application/export-session";
import { tokenNotice } from "./notices";

interface ExportPanelProps {
  sessionId: string;
  screenshots: number;
  untitledBugs: number;
  exporter: SessionExporter;
  download: (fileName: string, content: Uint8Array<ArrayBuffer>) => void;
}

type Step = "ready" | "confirming" | "exporting";

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

export function ExportPanel({
  sessionId,
  screenshots,
  untitledBugs,
  exporter,
  download,
}: ExportPanelProps) {
  const [tokens, setTokens] = useState<TokenAvailability | null>(null);
  const [withTokens, setWithTokens] = useState(false);
  const [step, setStep] = useState<Step>("ready");
  const [problem, setProblem] = useState<string | null>(null);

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
    setStep("exporting");
    setProblem(null);
    try {
      const { fileName, content } = await exporter.exportSession({ sessionId, har });
      download(fileName, content);
    } catch (error) {
      setProblem(`The export failed: ${messageOf(error)}`);
    } finally {
      setWithTokens(false);
      setStep("ready");
    }
  }

  const canRestore = tokens !== null && tokens.missing < tokens.used;

  return (
    <section className="export" aria-labelledby="export-title">
      <h2 id="export-title">Export evidence</h2>
      <p>A .zip with the session, bugs, screenshots, console and network log (HAR).</p>
      {untitledBugs > 0 && (
        <p role="note" className="warning">
          {untitledBugs === 1
            ? "1 bug has no title."
            : `${String(untitledBugs)} bugs have no title.`}{" "}
          Add a title or delete the bug before exporting. <a href="#bugs-title">Go to bugs</a>
        </p>
      )}
      {screenshots > 0 && (
        <p role="note" className="warning">
          Screenshots are exported exactly as the page looked. Passwords, tokens and personal data
          visible in them are not hidden, so check each image before sharing it.
        </p>
      )}
      <label className="choice">
        <input
          type="checkbox"
          checked={withTokens}
          disabled={!canRestore || step !== "ready"}
          aria-describedby="token-notice"
          onChange={(event) => {
            setWithTokens(event.target.checked);
          }}
        />
        Include real tokens in the HAR
      </label>
      <p id="token-notice" className="hint">
        {tokenNotice(tokens)}
      </p>
      {problem !== null && (
        <p role="alert" className="error">
          {problem}
        </p>
      )}
      {step === "confirming" ? (
        <div role="group" aria-label="Confirm real tokens" className="warning">
          <p>
            Anyone with this file can use the account you tested with. Share it only with people you
            trust. Passwords stay hidden.
          </p>
          <div className="actions">
            <button
              type="button"
              className="secondary"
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
            disabled={step === "exporting" || untitledBugs > 0}
            onClick={() => {
              if (withTokens) setStep("confirming");
              else void exportWith("redacted");
            }}
          >
            {step === "exporting" ? "Exporting…" : "Export"}
          </button>
        </div>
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
    </section>
  );
}
