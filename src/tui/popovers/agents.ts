// `agents` popover: choose which agent pane receives the drawing.
import type { Host } from "../host";
import type { Painter } from "../painter";
import { placePopover, rule } from "./common";

const WIDTH = 72;
const STATUS_WIDTH = 9;

export function renderAgents(p: Painter, host: Host, anchorX: number, top: number): void {
  const { pal } = p;
  const agents = host.agentChoices;
  const rows = Math.min(agents.length, Math.max(1, p.height - top - 8));
  const r = placePopover(p, anchorX, top, WIDTH, rows + 6);
  p.panel(r);
  let y = r.y + 1;
  p.text(r.x + 2, y++, "send to agent", pal.accent, pal.tbBg, 1);
  rule(p, r, y++);
  const first = Math.max(0, host.agentIndex - rows + 1);
  for (const [i, agent] of agents.slice(first, first + rows).entries()) {
    const index = first + i;
    const place = agent.cwd.split("/").filter(Boolean).pop() ?? "";
    const line = ` ${agent.status.padEnd(STATUS_WIDTH)} ${agent.label} · ${place} · ${agent.paneId}`;
    p.button(`agents:${agent.paneId}`, r.x + 1, y++, [...line].slice(0, r.w - 2).join(""), () => host.pickAgent(index), {
      active: index === host.agentIndex,
      activeColor: pal.text,
    });
  }
  rule(p, r, y++);
  p.text(r.x + 2, y, "j k choose · enter pick · esc cancel", pal.muted, pal.tbBg, 0, r.x + r.w - 2);
}
