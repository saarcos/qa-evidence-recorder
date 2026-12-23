import { useState, type SubmitEvent } from "react";
import {
  DEFAULT_TEMPLATE,
  MAX_TEMPLATE_LENGTH,
  MAX_TEMPLATE_NAME_LENGTH,
  type TicketTemplate,
} from "@/core/model/ticket-template";
import { TEMPLATE_VARIABLES } from "@/core/ticket/template";
import { ConfirmDelete } from "../components/ConfirmDelete";
import { IconButton } from "../components/IconButton";
import { UnknownVariables } from "../components/UnknownVariables";

interface TemplateEditorProps {
  templates: readonly TicketTemplate[];
  onChange: (templates: TicketTemplate[]) => void;
}

const newTemplate = (): TicketTemplate => ({
  id: crypto.randomUUID(),
  name: "",
  text: DEFAULT_TEMPLATE.text,
});

export function TemplateEditor({ templates, onChange }: TemplateEditorProps) {
  const [draft, setDraft] = useState<TicketTemplate | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  function edit(template: TicketTemplate | null): void {
    setDraft(template);
    setProblem(null);
  }

  function save(event: SubmitEvent): void {
    event.preventDefault();
    if (!draft) return;
    const saved = { ...draft, name: draft.name.trim() };
    if (templates.some(({ id, name }) => id !== saved.id && name === saved.name)) {
      setProblem(`There is already a template named "${saved.name}".`);
      return;
    }
    const exists = templates.some(({ id }) => id === saved.id);
    onChange(
      exists
        ? templates.map((template) => (template.id === saved.id ? saved : template))
        : [...templates, saved],
    );
    edit(null);
  }

  return (
    <section aria-labelledby="templates-title">
      <h2 id="templates-title">Ticket templates</h2>
      <p className="hint">
        Each exported bug includes a ticket.md written with one of these templates. You choose which
        one when you export.
      </p>
      {draft === null ? (
        <>
          <ul className="card rows" aria-label="Ticket templates">
            {templates.map((template) => (
              <li key={template.id}>
                <strong className="grow">{template.name}</strong>
                <IconButton
                  icon="edit"
                  label={`Edit template ${template.name}`}
                  onClick={() => {
                    edit(template);
                  }}
                />
                {templates.length > 1 && (
                  <ConfirmDelete
                    subject={`template ${template.name}`}
                    consequence="The template will be deleted."
                    busy={false}
                    onConfirm={() => {
                      onChange(templates.filter(({ id }) => id !== template.id));
                    }}
                  />
                )}
              </li>
            ))}
          </ul>
          <button
            type="button"
            className="secondary"
            onClick={() => {
              edit(newTemplate());
            }}
          >
            New template
          </button>
        </>
      ) : (
        <form className="fields" aria-label="Ticket template" onSubmit={save}>
          <label>
            Template name
            <input
              required
              value={draft.name}
              maxLength={MAX_TEMPLATE_NAME_LENGTH}
              pattern=".*\S.*"
              title="Write a name"
              placeholder="Payments team"
              onChange={(event) => {
                setDraft({ ...draft, name: event.target.value });
              }}
            />
          </label>
          <label>
            Template text (Markdown)
            <textarea
              required
              className="template-text"
              rows={14}
              value={draft.text}
              maxLength={MAX_TEMPLATE_LENGTH}
              spellCheck={false}
              onChange={(event) => {
                setDraft({ ...draft, text: event.target.value });
              }}
            />
          </label>
          <UnknownVariables template={draft.text} />
          <details>
            <summary>Available variables</summary>
            <p className="variables">
              {TEMPLATE_VARIABLES.map((name) => (
                <code key={name}>{`{{${name}}}`}</code>
              ))}
            </p>
          </details>
          {problem !== null && (
            <p role="alert" className="error">
              {problem}
            </p>
          )}
          <div className="actions">
            <button
              type="button"
              className="secondary"
              onClick={() => {
                edit(null);
              }}
            >
              Cancel
            </button>
            <button type="submit" disabled={draft.text.trim() === ""}>
              Save template
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
