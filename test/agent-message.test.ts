import { describe, expect, test } from "bun:test";
import { buildAgentMessage } from "../src/core/agent-message";

describe("agent message", () => {
  test("is the path, the comment, then the ASCII in a fence", () => {
    expect(buildAgentMessage({ path: "/w/a b.ld.json", items: [{ comment: "make it wider", ascii: "┌─┐\n└─┘" }] })).toBe(
      "/w/a b.ld.json\n\nmake it wider\n\n```text\n┌─┐\n└─┘\n```\n",
    );
  });

  test("leaves out an empty comment", () => {
    expect(buildAgentMessage({ path: "/w/a.ld.json", items: [{ comment: "  ", ascii: "x" }] })).toBe("/w/a.ld.json\n\n```text\nx\n```\n");
  });

  test("uses a longer fence when the drawing contains backticks", () => {
    expect(buildAgentMessage({ path: "p", items: [{ comment: "", ascii: "```\nx" }] })).toBe("p\n\n````text\n```\nx\n````\n");
  });

  test("drops control characters, so nothing in a drawing can press enter or escape", () => {
    const message = buildAgentMessage({ path: "p", items: [{ comment: "a\rb\x1b[201~", ascii: "x\ry\x03\nz\x9b" }] });
    expect(message).toBe("p\n\nab[201~\n\n```text\nxy\nz\n```\n");
  });

  test("numbers several comments, each with its own ASCII", () => {
    const items = [
      { comment: "wider", ascii: "a" },
      { comment: "rename", ascii: "b" },
    ];
    expect(buildAgentMessage({ path: "p", items })).toBe(
      "p\n\n1. wider\n\n```text\na\n```\n\n2. rename\n\n```text\nb\n```\n",
    );
  });
});
