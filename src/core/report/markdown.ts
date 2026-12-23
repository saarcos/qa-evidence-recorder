const longestBacktickRun = (text: string) =>
  Math.max(0, ...Array.from(text.matchAll(/`+/g), ([run]) => run.length));

export const singleLine = (text: string) => text.replace(/[\s\p{Cc}]+/gu, " ").trim();

export function codeSpan(text: string): string {
  const content = singleLine(text);
  const mark = "`".repeat(longestBacktickRun(content) + 1);
  const padding = /^`|`$/.test(content) ? " " : "";
  return `${mark}${padding}${content}${padding}${mark}`;
}

export function codeBlock(lines: readonly string[], language = "text"): string {
  const content = lines.join("\n");
  const fence = "`".repeat(Math.max(longestBacktickRun(content) + 1, 3));
  return `${fence}${language}\n${content}\n${fence}`;
}

const escapedLine = (line: string) =>
  singleLine(line)
    .replace(/[\\`*_[\]<>|~&]/g, "\\$&")
    .replace(/^[#+\-=]/, "\\$&")
    .replace(/^(\d+)([.)])/, "$1\\$2");

const escapedParagraph = (paragraph: string) => paragraph.split("\n").map(escapedLine).join("\\\n");

export const escapedText = (text: string) =>
  text
    .trim()
    .split(/\n\s*\n/)
    .map(escapedParagraph)
    .join("\n\n");
