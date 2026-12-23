export const TEMPLATE_VARIABLES = [
  "title",
  "summary",
  "severity",
  "actual",
  "expected",
  "environment",
  "build",
  "url",
  "steps",
  "acceptance_criteria",
  "evidence",
  "console_errors",
  "failed_requests",
  "scripts",
] as const;

export type TemplateVariable = (typeof TEMPLATE_VARIABLES)[number];

export type TemplateValues = Record<TemplateVariable, string | null>;

const EMPTY_FIELD = "[To complete]";
const OPTIONAL: readonly TemplateVariable[] = ["scripts"];

const PLACEHOLDER = /\{\{([^{}]*)\}\}/g;
const BLANK_LINES = /\n(?:[ \t]*\n)+/;
const LONE_HEADING = /^(?:#{1,6} .*|\*\*[^\n]+\*\*:?)$/;

const isVariable = (name: string): name is TemplateVariable =>
  TEMPLATE_VARIABLES.some((variable) => variable === name);

const namesIn = (text: string) =>
  Array.from(text.matchAll(PLACEHOLDER), ([, name = ""]) => name.trim());

export const unknownVariables = (template: string): string[] => [
  ...new Set(namesIn(template).filter((name) => !isVariable(name))),
];

function withoutEmptySections(template: string, isOmitted: (name: string) => boolean): string {
  const kept: string[] = [];
  for (const block of template.split(BLANK_LINES)) {
    const names = namesIn(block);
    if (!names.some(isOmitted)) {
      kept.push(block);
    } else if (names.every(isOmitted)) {
      if (LONE_HEADING.test(kept.at(-1)?.trim() ?? "")) kept.pop();
    } else {
      const lines = block.split("\n").filter((line) => {
        const inLine = namesIn(line);
        return inLine.length === 0 || !inLine.every(isOmitted);
      });
      kept.push(lines.join("\n"));
    }
  }
  return kept.join("\n\n");
}

export function fillTemplate(template: string, values: TemplateValues): string {
  const isOmitted = (name: string) =>
    isVariable(name) && OPTIONAL.includes(name) && values[name] === null;
  const filled = withoutEmptySections(template, isOmitted).replace(
    PLACEHOLDER,
    (placeholder, inner: string) => {
      const name = inner.trim();
      if (!isVariable(name)) return placeholder;
      const value = values[name]?.trim() ?? "";
      if (value !== "") return value;
      return isOmitted(name) ? "None" : EMPTY_FIELD;
    },
  );
  return `${filled.trim()}\n`;
}
