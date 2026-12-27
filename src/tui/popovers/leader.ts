// The keys that can follow a pending `space`, shown in the bottom right corner like nvim's which-key.
import type { LeaderKey } from "../commands";
import type { Painter } from "../painter";

export function renderLeader(p: Painter, typed: string, next: readonly LeaderKey[]): void {
  const { pal } = p;
  const labelW = Math.max(...next.map((n) => n.label.length));
  const rows = Math.max(1, Math.min(next.length, p.height - 8));
  const columns = Math.ceil(next.length / rows);
  const columnW = labelW + 6;
  const w = Math.min(p.width, columns * columnW + 3);
  const r = { x: p.width - w, y: Math.max(0, p.height - rows - 3), w, h: rows + 2 };
  p.panel(r, pal.accent);
  p.text(r.x + 2, r.y, ` ${["space", ...typed].join(" ")} `, pal.accent, pal.tbBg, 1);
  for (const [i, { key, label }] of next.entries()) {
    const x = r.x + 2 + Math.floor(i / rows) * columnW;
    const y = r.y + 1 + (i % rows);
    p.text(x, y, key, pal.accent, pal.tbBg, 1, r.x + r.w - 1);
    p.text(x + 3, y, label, label.startsWith("+") ? pal.purple : pal.text, pal.tbBg, 0, r.x + r.w - 1);
  }
}
