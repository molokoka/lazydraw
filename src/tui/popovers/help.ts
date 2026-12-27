// `help` popover: active-tool help and the shortcut table.
import type { ToolId } from "../../core/editor";
import type { Host } from "../host";
import type { Painter } from "../painter";
import { toolColor } from "../toolbar";
import { placePopover, rule } from "./common";

export const TOOL_HELP: Record<ToolId, string> = {
  box: "drag corner to corner",
  select: "drag to move boxes, words and selections; drag a line to resize, a line end to reshape",
  arrow: "drag start to end. press f to flip the elbow",
  line: "drag start to end. press f to flip the elbow",
  text: "click and type. enter: new line, esc: finish, arrows move",
  eraser: "drag to erase · [ ] brush size",
  pencil: "drag to draw freehand · [ ] brush size",
};

const SHORTCUTS: [string, string][] = [
  ["space", "start a shortcut; pause to see what can follow"],
  ["space a c", "comment on the selection, or drag over an area"],
  ["space a l", "edit or delete comments"],
  ["space a s  space a S", "send them to an agent as a draft / and submit"],
  ["space w  space q", "save now / quit"],
  ["space e  space x  space u", "files / export / version history"],
  ["r v a l t e P", "tools: box select arrow line text eraser pencil (or 1-7)"],
  ["u  U", "undo / redo"],
  ["y d p", "copy / cut / paste selection"],
  ["del  arrows", "erase / nudge selection"],
  ["f", "flip elbow while dragging a line or arrow"],
  ["scroll  space+drag", "pan"],
  [":  ?  esc", "all commands / this help / close, cancel, deselect"],
];

export function renderHelp(p: Painter, host: Host, anchorX: number, top: number): void {
  const { pal } = p;
  const w = Math.min(p.width, 76);
  const h = 2 + 1 + 1 + SHORTCUTS.length + 1;
  const r = placePopover(p, anchorX, top, w, h);
  p.panel(r);
  const tool = host.editor.tool;
  let y = r.y + 1;
  const x = p.text(r.x + 2, y, `${tool}: `, toolColor(pal, tool), pal.tbBg, 1);
  p.text(x, y++, TOOL_HELP[tool], pal.text, pal.tbBg, 0, r.x + r.w - 2);
  rule(p, r, y++);
  const keyW = Math.max(...SHORTCUTS.map(([k]) => k.length)) + 2;
  for (const [k, d] of SHORTCUTS) {
    p.text(r.x + 2, y, k, pal.accent);
    p.text(r.x + 2 + keyW, y++, d, pal.text, pal.tbBg, 0, r.x + r.w - 2);
  }
}
