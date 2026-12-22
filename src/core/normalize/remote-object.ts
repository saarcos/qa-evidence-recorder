import type Protocol from "devtools-protocol";

type RemoteObject = Protocol.Runtime.RemoteObject;
type ObjectPreview = Protocol.Runtime.ObjectPreview;
type PropertyPreview = Protocol.Runtime.PropertyPreview;

const IDENTIFIER = /^[\p{L}_$][\p{L}\p{N}_$]*$/u;
const ARRAY_LIKE = new Set(["array", "typedarray"]);

const firstLine = (text: string) => text.split("\n", 1)[0] ?? "";

const functionName = (description = "") =>
  `ƒ ${/^(?:async\s+)?(?:function\*?|class)\s+([\w$]+)/.exec(description)?.[1] ?? "anonymous"}`;

const keyText = (name: string) => (IDENTIFIER.test(name) ? name : JSON.stringify(name));

function propertyValue({ type, subtype, value, valuePreview }: PropertyPreview): string {
  if (valuePreview) return previewText(valuePreview);
  if (type === "string") return JSON.stringify(value ?? "");
  if (type === "function") return "ƒ";
  if (type === "accessor") return "(...)";
  if (type === "object" && subtype === undefined && value === "Object") return "{…}";
  return value ?? type;
}

function previewText(preview: ObjectPreview): string {
  const { type, subtype, description = "", properties, entries, overflow } = preview;
  if (type === "string") return JSON.stringify(description);
  if (type !== "object" || subtype === "null") return description || type;
  const more = overflow ? ["…"] : [];
  if (entries) {
    const items = entries.map(({ key, value }) =>
      key ? `${previewText(key)} => ${previewText(value)}` : previewText(value),
    );
    return `${description} {${[...items, ...more].join(", ")}}`;
  }
  if (subtype && ARRAY_LIKE.has(subtype)) {
    const items = properties.map((property) =>
      /^\d+$/.test(property.name)
        ? propertyValue(property)
        : `${keyText(property.name)}: ${propertyValue(property)}`,
    );
    return `[${[...items, ...more].join(", ")}]`;
  }
  if (subtype && subtype !== "proxy") return firstLine(description);
  const fields = properties.map(
    (property) => `${keyText(property.name)}: ${propertyValue(property)}`,
  );
  const className = description === "Object" ? "" : `${description} `;
  return `${className}{${[...fields, ...more].join(", ")}}`;
}

export function remoteObjectText(object: RemoteObject): string {
  const { type, subtype, unserializableValue, description, preview } = object;
  const value: unknown = object.value;
  if (type === "string") return String(value);
  if (type === "undefined") return "undefined";
  if (subtype === "null") return "null";
  if (type === "function") return functionName(description);
  if (subtype === "error") return description ?? "Error";
  if (preview) return previewText(preview);
  return unserializableValue ?? description ?? JSON.stringify(value);
}
