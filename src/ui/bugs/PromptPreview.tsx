import { useEffect, useState } from "react";
import type { SessionExporter } from "@/application/export-session";
import { approximateTokens } from "@/core/ticket/prompt";
import { Icon } from "../components/Icon";
import { Notice } from "../components/Notice";
import { ScreenBar } from "../components/ScreenBar";
import { TemplateChoice } from "../components/TemplateChoice";
import type { EditableSettings } from "../settings/use-settings";
import { useTemplateChoice } from "../settings/use-template-choice";
import type { NumberedBug } from "./bug-actions";

interface PromptPreviewProps extends NumberedBug {
  exporter: Pick<SessionExporter, "bugPrompt">;
  editable: EditableSettings;
  copyText: (text: string) => Promise<void>;
  onBack: () => void;
}

interface PreparedPrompt {
  templateId: string;
  text?: string;
  problem?: string;
}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

export function PromptPreview({
  bug: { id: bugId, sessionId, title },
  number,
  exporter,
  editable,
  copyText,
  onBack,
}: PromptPreviewProps) {
  const { templates, template, choose } = useTemplateChoice(editable.settings);
  const [prepared, setPrepared] = useState<PreparedPrompt | null>(null);
  const [copied, setCopied] = useState(false);
  const [copyProblem, setCopyProblem] = useState<string | null>(null);
  const templateId = template?.id;

  useEffect(() => {
    if (templateId === undefined) return;
    let shown = true;
    exporter.bugPrompt({ sessionId, bugId, templateId }).then(
      (text) => {
        if (shown) setPrepared({ templateId, text });
      },
      (error: unknown) => {
        const problem = `The prompt could not be prepared: ${messageOf(error)}`;
        if (shown) setPrepared({ templateId, problem });
      },
    );
    return () => {
      shown = false;
    };
  }, [exporter, sessionId, bugId, templateId]);

  const current = prepared?.templateId === templateId ? prepared : null;
  const text = current?.text;
  const shownProblem = copyProblem ?? current?.problem ?? editable.problem;

  async function copy(): Promise<void> {
    if (text === undefined || templateId === undefined) return;
    setCopyProblem(null);
    try {
      await copyText(text);
    } catch (error) {
      setCopied(false);
      setCopyProblem(`The prompt could not be copied: ${messageOf(error)}`);
      return;
    }
    setCopied(true);
    await editable.save({ lastTemplateId: templateId });
  }

  return (
    <>
      <ScreenBar title="AI prompt" onBack={onBack} />
      <div className="content">
        <p className="hint">
          Bug {number}: {title}
        </p>
        {template && (
          <TemplateChoice
            templates={templates}
            template={template}
            onChoose={(chosenId) => {
              setCopied(false);
              setCopyProblem(null);
              choose(chosenId);
            }}
          />
        )}
        <Notice>
          Read it before pasting it into an AI. Passwords and known tokens are hidden, but names,
          emails and other personal data are not.
        </Notice>
        <textarea
          className="prompt-text"
          aria-label="Prompt"
          readOnly
          value={text ?? ""}
          placeholder={current ? "" : "Preparing the prompt…"}
        />
      </div>
      <footer>
        {shownProblem !== null && (
          <p role="alert" className="error">
            {shownProblem}
          </p>
        )}
        <p className="hint">
          {text !== undefined && `About ${approximateTokens(text).toLocaleString("en")} tokens. `}
          <span role="status">{copied && "Copied."}</span>
        </p>
        <div className="actions">
          <button
            type="button"
            disabled={text === undefined}
            onClick={() => {
              void copy();
            }}
          >
            <Icon name="copy" />
            Copy prompt
          </button>
        </div>
      </footer>
    </>
  );
}
