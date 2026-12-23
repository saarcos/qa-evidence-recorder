import type { TicketTemplate } from "@/core/model/ticket-template";
import { UnknownVariables } from "./UnknownVariables";

interface TemplateChoiceProps {
  templates: TicketTemplate[];
  template: TicketTemplate;
  disabled?: boolean;
  onChoose: (templateId: string) => void;
}

export function TemplateChoice({
  templates,
  template,
  disabled = false,
  onChoose,
}: TemplateChoiceProps) {
  return (
    <section className="fields" aria-label="Ticket template">
      <label>
        Ticket template
        <select
          value={template.id}
          disabled={disabled}
          onChange={(event) => {
            onChoose(event.target.value);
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
  );
}
