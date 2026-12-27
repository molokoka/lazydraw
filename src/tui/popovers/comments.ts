// The comments on this drawing that haven't been sent yet, docked at the bottom while there are any.
// Their numbers match the ones on the canvas. `space a l` focuses the list to edit or delete.
import type { Host } from "../host";
import { ATTR, type Painter } from "../painter";

const MAX_WIDTH = 76;
const MAX_ROWS = 6;

/** Draws the list so that it ends just above row `bottom`. */
export function renderComments(p: Painter, host: Host, bottom: number): void {
  const { pal } = p;
  const { comments, commentIndex } = host;
  const focused = host.panel === "comments";
  const rows = Math.min(comments.length, MAX_ROWS);
  // Unfocused, the newest comments show; focused, scroll just enough to keep the chosen one visible.
  const first = focused ? Math.max(0, commentIndex - rows + 1) : comments.length - rows;
  const w = Math.min(p.width, MAX_WIDTH);
  const r = { x: 0, y: Math.max(0, bottom - rows - 2), w, h: rows + 2 };
  p.panel(r, focused ? pal.accent : pal.tbBorder);
  const help = focused ? "j k choose · enter edit · d delete · esc back" : "space a: c add · l edit · s draft · S submit";
  p.text(r.x + 2, r.y, ` ${comments.length} comment${comments.length > 1 ? "s" : ""} `, pal.accent, pal.tbBg, ATTR.BOLD);
  p.text(r.x + 17, r.y, ` ${help} `, pal.muted, pal.tbBg, 0, r.x + r.w - 1);
  for (const [i, comment] of comments.slice(first, first + rows).entries()) {
    const index = first + i;
    const y = r.y + 1 + i;
    const badgeEnd = p.text(r.x + 2, y, `●${index + 1}`.padEnd(4), pal.warning);
    const room = r.x + r.w - 2 - badgeEnd;
    const text = [...comment.text];
    const label = text.length > room ? `${text.slice(0, room - 1).join("")}…` : comment.text;
    p.button(`comments:${comment.id}`, badgeEnd, y, label, () => host.editComment(index), {
      active: focused && index === commentIndex,
      activeColor: pal.text,
    });
  }
}
