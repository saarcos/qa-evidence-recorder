import { unknownVariables } from "@/core/ticket/template";
import { Notice } from "./Notice";

export function UnknownVariables({ template }: { template: string }) {
  const unknown = unknownVariables(template);
  if (unknown.length === 0) return null;
  return (
    <Notice>
      This template uses names the extension does not know:{" "}
      {unknown.map((name) => `{{${name}}}`).join(", ")}. They stay as written in the ticket.
    </Notice>
  );
}
