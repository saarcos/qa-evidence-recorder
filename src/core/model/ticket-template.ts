export interface TicketTemplate {
  id: string;
  name: string;
  text: string;
}

export const MAX_TEMPLATE_NAME_LENGTH = 60;
export const MAX_TEMPLATE_LENGTH = 20_000;

export const DEFAULT_TEMPLATE: TicketTemplate = {
  id: "default",
  name: "Default",
  text: `**Title:** {{title}}

**Summary:** {{summary}}

**Description**

Actual: {{actual}}

Expected: {{expected}}

Environment: {{environment}} | Build: {{build}}

URL: {{url}}

**Repro steps**

{{steps}}

**Acceptance criteria**

{{acceptance_criteria}}

**Evidence**

{{evidence}}

**Scripts used**

{{scripts}}
`,
};
