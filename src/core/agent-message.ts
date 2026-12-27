// The plain-text message that hands a drawing (or parts of one) to a coding agent.

export interface AgentMessageItem {
  comment: string;
  ascii: string;
}

/**
 * The message is typed into a terminal, where a stray carriage return would submit it and an
 * escape could trigger keys. Only newlines survive.
 */
const printableOnly = (text: string) => text.replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/g, "");

function fenced(ascii: string): string {
  const drawing = printableOnly(ascii);
  const longestRun = Math.max(0, ...(drawing.match(/`+/g) ?? []).map((run) => run.length));
  const fence = "`".repeat(Math.max(3, longestRun + 1));
  return `${fence}text\n${drawing}\n${fence}`;
}

/**
 * File path, then each comment with its ASCII in a fence, numbered when there are several. Ends
 * in a newline so typing on lands below the last fence.
 */
export function buildAgentMessage({ path, items }: { path: string; items: readonly AgentMessageItem[] }): string {
  const parts = [printableOnly(path)];
  for (const [i, { comment, ascii }] of items.entries()) {
    const number = items.length > 1 ? `${i + 1}. ` : "";
    parts.push(`${number}${printableOnly(comment).trim()}`, fenced(ascii));
  }
  return `${parts.filter(Boolean).join("\n\n")}\n`;
}
