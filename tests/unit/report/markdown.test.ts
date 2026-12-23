import { describe, expect, it } from "vitest";
import { codeBlock, codeSpan, escapedText } from "@/core/report/markdown";

describe("text inside Markdown", () => {
  it("cannot close a code block", () => {
    expect(codeBlock(["before", "```", "# after"])).toBe("````text\nbefore\n```\n# after\n````");
  });

  it("cannot leave a code span", () => {
    expect(codeSpan("a `b`\n# c")).toBe("``a `b` # c``");
    expect(codeSpan("`a`")).toBe("`` `a` ``");
  });

  it.each([
    ["![x](https://a.test/x.png)", "!\\[x\\](https://a.test/x.png)"],
    ["<img src=x>", "\\<img src=x\\>"],
    ["# Title", "\\# Title"],
    ["1. First", "1\\. First"],
    ["- item", "\\- item"],
    ["*bold* user_id", "\\*bold\\* user\\_id"],
  ])("shows %s as it was written", (text, expected) => {
    expect(escapedText(text)).toBe(expected);
  });

  it("keeps lines and paragraphs", () => {
    expect(escapedText("one\r\ntwo\n\n\nthree\n")).toBe("one\\\ntwo\n\nthree");
  });
});
