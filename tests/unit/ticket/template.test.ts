import { describe, expect, it } from "vitest";
import {
  fillTemplate,
  TEMPLATE_VARIABLES,
  unknownVariables,
  type TemplateValues,
} from "@/core/ticket/template";

const noValues = Object.fromEntries(
  TEMPLATE_VARIABLES.map((name) => [name, null]),
) as TemplateValues;

const fill = (template: string, values: Partial<TemplateValues> = {}) =>
  fillTemplate(template, { ...noValues, ...values });

describe("filling a template", () => {
  it("replaces every use of a variable, with or without spaces", () => {
    expect(fill("{{title}} / {{ title }}", { title: "Boom" })).toBe("Boom / Boom\n");
  });

  it("does not replace variables or patterns inside a value", () => {
    const values = { title: "Pay", summary: "{{title}} $& $1", actual: "{{scripts}}" };
    expect(fill("{{summary}}\n\n{{actual}}", values)).toBe("{{title}} $& $1\n\n{{scripts}}\n");
  });

  it.each([null, "", "  \n"])("marks a field with %j as to complete", (summary) => {
    expect(fill("Summary: {{summary}}", { summary })).toBe("Summary: [To complete]\n");
  });

  it("keeps unknown variables and reports each one once", () => {
    const template = "{{titel}} {{ my-field }} {{titel}} {{title}} {{constructor}}";
    expect(fill(template, { title: "Boom" })).toBe(
      "{{titel}} {{ my-field }} {{titel}} Boom {{constructor}}\n",
    );
    expect(unknownVariables(template)).toEqual(["titel", "my-field", "constructor"]);
  });
});

describe("the scripts section without scripts", () => {
  it.each([
    ["**Scripts used**\n{{scripts}}"],
    ["**Scripts used**\n\n{{scripts}}"],
    ["## Scripts used\n\n{{scripts}}"],
  ])("disappears with its heading in %j", (section) => {
    expect(fill(`Intro\n\n${section}\n\nEnd`)).toBe("Intro\n\nEnd\n");
  });

  it("keeps the text around it that belongs to something else", () => {
    expect(fill("Intro.\n\n{{scripts}}\n\nEnd")).toBe("Intro.\n\nEnd\n");
    expect(fill("- Build: {{build}}\n- Scripts: {{scripts}}", { build: "1" })).toBe("- Build: 1\n");
    expect(fill("{{build}} with {{scripts}}", { build: "1" })).toBe("1 with None\n");
  });

  it("stays when there are scripts", () => {
    expect(fill("**Scripts used**\n\n{{scripts}}", { scripts: "a.js" })).toBe(
      "**Scripts used**\n\na.js\n",
    );
  });
});
