// Comments on areas of a drawing, waiting to be sent to an agent. Kept in memory only.
import type { Box } from "./box";

export interface AreaComment {
  id: number;
  path: string;
  box: Box;
  text: string;
}

export class Comments {
  private items: AreaComment[] = [];
  private nextId = 1;

  on(path: string): AreaComment[] {
    return this.items.filter((c) => c.path === path);
  }

  get size(): number {
    return this.items.length;
  }

  add(path: string, box: Box, text: string): void {
    this.items.push({ id: this.nextId++, path, box, text });
  }

  edit(id: number, text: string): void {
    this.items = this.items.map((c) => (c.id === id ? { ...c, text } : c));
  }

  /** Leaves a comment whose text changed since it was handed out. */
  remove(comments: readonly AreaComment[]): void {
    this.items = this.items.filter((c) => !comments.some((gone) => gone.id === c.id && gone.text === c.text));
  }

  move(from: string, to: string): void {
    this.items = this.items.map((c) => (c.path === from ? { ...c, path: to } : c));
  }
}
