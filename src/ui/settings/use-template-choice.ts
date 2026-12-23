import { useState } from "react";
import type { Settings } from "@/core/model/settings";
import type { TicketTemplate } from "@/core/model/ticket-template";

export interface TemplateSelection {
  templates: TicketTemplate[];
  template: TicketTemplate | undefined;
  choose: (templateId: string) => void;
}

export function useTemplateChoice(settings: Settings | null): TemplateSelection {
  const [chosenId, choose] = useState<string | null>(null);
  const templates = settings?.ticketTemplates ?? [];
  const templateId = chosenId ?? settings?.lastTemplateId;
  const template = templates.find(({ id }) => id === templateId) ?? templates[0];
  return { templates, template, choose };
}
