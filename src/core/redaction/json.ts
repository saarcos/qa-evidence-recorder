import type { KeyClassifier, Sensitivity } from "./rules";

export interface JsonLeaf {
  raw: string;
  kind: "string" | "number";
  sensitivity: Sensitivity | null;
}

interface Frame {
  start: number;
  isObject: boolean;
  own: Sensitivity | null;
  inherited: Sensitivity | null;
  key: string | null;
  expectsKey: boolean;
  describedBy: Sensitivity | null;
  valueLeaf: Edit | null;
}

interface Edit {
  start: number;
  end: number;
  leaf: JsonLeaf | null;
}

const TOKEN = /"(?:[^"\\]|\\.)*"|[{}[\]:,]|[^\s{}[\]:,"]+/g;

const NAME_KEYS = new Set(["name", "key", "field", "id"]);

function isJson(text: string): boolean {
  try {
    JSON.parse(text);
    return true;
  } catch {
    return false;
  }
}

function strongest(...options: (Sensitivity | null)[]): Sensitivity | null {
  if (options.includes("permanent")) return "permanent";
  return options.includes("recoverable") ? "recoverable" : null;
}

function collectEdits(text: string, classify: KeyClassifier): Edit[] {
  const edits: Edit[] = [];
  const stack: Frame[] = [];

  const sensitivityHere = (frame: Frame | undefined) =>
    frame ? (frame.key === null ? null : classify(frame.key)) : null;

  for (const match of text.matchAll(TOKEN)) {
    const [token] = match;
    const start = match.index;
    const end = start + token.length;
    const frame = stack.at(-1);

    if (token === "{" || token === "[") {
      const own = sensitivityHere(frame);
      stack.push({
        start,
        isObject: token === "{",
        own,
        inherited: strongest(own, frame?.inherited ?? null),
        key: null,
        expectsKey: token === "{",
        describedBy: null,
        valueLeaf: null,
      });
    } else if (token === "}" || token === "]") {
      const closed = stack.pop();
      if (closed?.valueLeaf?.leaf) {
        closed.valueLeaf.leaf.sensitivity = strongest(
          closed.valueLeaf.leaf.sensitivity,
          closed.describedBy,
        );
      }
      if (closed?.own === "permanent") edits.push({ start: closed.start, end, leaf: null });
    } else if (token === ",") {
      if (frame?.isObject) {
        frame.key = null;
        frame.expectsKey = true;
      }
    } else if (token === ":") {
      continue;
    } else if (frame?.expectsKey) {
      frame.key = JSON.parse(token) as string;
      frame.expectsKey = false;
    } else {
      const isString = token.startsWith('"');
      if (!isString && !/^-?\d/.test(token)) continue;
      const own = sensitivityHere(frame);
      const edit: Edit = {
        start,
        end,
        leaf: {
          raw: isString ? token.slice(1, -1) : token,
          kind: isString ? "string" : "number",
          sensitivity: strongest(own, isString ? (frame?.inherited ?? null) : null),
        },
      };
      edits.push(edit);
      const key = frame?.key?.toLowerCase() ?? "";
      if (frame && key === "value") frame.valueLeaf = edit;
      if (frame && isString && NAME_KEYS.has(key)) {
        frame.describedBy = strongest(frame.describedBy, classify(JSON.parse(token) as string));
      }
    }
  }
  return edits.sort((a, b) => a.start - b.start || b.end - a.end);
}

export function rewriteJson(
  text: string,
  classify: KeyClassifier,
  rewriteLeaf: (leaf: JsonLeaf) => string,
  permanentContainer: string,
): string | null {
  if (!isJson(text)) return null;
  let output = "";
  let position = 0;
  for (const { start, end, leaf } of collectEdits(text, classify)) {
    if (start < position) continue;
    output += text.slice(position, start) + (leaf ? rewriteLeaf(leaf) : permanentContainer);
    position = end;
  }
  return output + text.slice(position);
}
