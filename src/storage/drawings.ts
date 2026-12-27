// Drawing files: ${XDG_DATA_HOME:-~/.local/share}/lazydraw/drawings/<slug>.ld.json
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";
import { Layer } from "../core/layer";
import { Vector } from "../core/vector";

export const FILE_EXT = ".ld.json";

export function dataDir(): string {
  return join(process.env.XDG_DATA_HOME || join(homedir(), ".local", "share"), "lazydraw");
}

export function drawingsDir(): string {
  return join(dataDir(), "drawings");
}

export interface DrawingFile {
  version: 1;
  name: string;
  createdAt: string;
  updatedAt: string;
  cells: [number, number, string][];
}

export interface DrawingInfo {
  name: string;
  path: string;
  /** Number of non-empty cells. */
  size: number;
  updatedAt: string;
}

const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

/**
 * File-safe name that preserves international letters (Cyrillic, CJK, accents…).
 * Keeps the slug human-readable and stable across Linux, macOS and Windows.
 */
export function slugify(name: string): string {
  let slug = [...name.normalize("NFC").trim().toLowerCase()]
    .join("")
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "");
  slug = [...slug].slice(0, 80).join("").replace(/-+$/g, "");
  if (!slug) return "untitled";
  return RESERVED.test(slug) ? `_${slug}` : slug;
}

export function pathForName(name: string, dir = drawingsDir()): string {
  return join(dir, `${slugify(name)}${FILE_EXT}`);
}

/** Cells sorted row-major so saves are deterministic. */
export function serialize(name: string, layer: Layer, createdAt: string, updatedAt: string): string {
  const cells = layer
    .entries()
    .filter(([, v]) => v !== "" && v !== " ")
    .sort(([a], [b]) => a.y - b.y || a.x - b.x)
    .map(([p, v]) => [p.x, p.y, v] as [number, number, string]);
  const lines = cells.map((c) => `    ${JSON.stringify(c)}`);
  return [
    "{",
    `  "version": 1,`,
    `  "name": ${JSON.stringify(name)},`,
    `  "createdAt": ${JSON.stringify(createdAt)},`,
    `  "updatedAt": ${JSON.stringify(updatedAt)},`,
    cells.length ? `  "cells": [\n${lines.join(",\n")}\n  ]` : `  "cells": []`,
    "}",
    "",
  ].join("\n");
}

/** `fallback` fills in what another program left out; without it the next save would be unreadable. */
export function deserialize(text: string, fallback = { name: "untitled", createdAt: new Date().toISOString() }): { file: DrawingFile; layer: Layer } {
  const file = JSON.parse(text) as DrawingFile;
  if (typeof file.name !== "string") file.name = fallback.name;
  if (typeof file.createdAt !== "string") file.createdAt = fallback.createdAt;
  if (file.version !== 1 || !Array.isArray(file.cells)) throw new Error("Unsupported drawing file");
  const layer = new Layer();
  for (const [x, y, v] of file.cells) {
    if (!Number.isInteger(x) || !Number.isInteger(y) || typeof v !== "string") throw new Error("Invalid cell in drawing file");
    layer.set(new Vector(x, y), v);
  }
  return { file, layer };
}

export class DrawingStore {
  constructor(readonly dir = drawingsDir()) {}

  private ensureDir() {
    mkdirSync(this.dir, { recursive: true });
  }

  list(sort: "recent" | "name" = "name"): DrawingInfo[] {
    let names: string[];
    try {
      names = readdirSync(this.dir).filter((n) => n.endsWith(FILE_EXT));
    } catch {
      return [];
    }
    const out: DrawingInfo[] = [];
    for (const n of names) {
      const path = join(this.dir, n);
      try {
        const { file } = this.loadSync(path);
        out.push({ name: file.name, path, size: file.cells.length, updatedAt: file.updatedAt });
      } catch {
        // Skip unreadable files rather than failing the whole list.
      }
    }
    return out.sort((a, b) =>
      sort === "recent"
        ? (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0) || a.name.localeCompare(b.name)
        : a.name.localeCompare(b.name),
    );
  }

  exists(name: string): boolean {
    const slug = slugify(name);
    // The name inside a file can differ from its file name, and either one is taken.
    return existsSync(this.pathFor(name)) || this.list().some((d) => slugify(d.name) === slug);
  }

  /** "untitled", "untitled 2", ... — first name not taken. */
  uniqueName(base = "untitled"): string {
    if (!this.exists(base)) return base;
    for (let i = 2; ; i++) if (!this.exists(`${base} ${i}`)) return `${base} ${i}`;
  }

  pathFor(name: string): string {
    return pathForName(name, this.dir);
  }

  loadSync(path: string): { file: DrawingFile; layer: Layer; text: string } {
    const text = readFileSync(path, "utf8");
    const name = basename(path).replace(FILE_EXT, "");
    return { ...deserialize(text, { name, createdAt: new Date().toISOString() }), text };
  }

  /** The file's exact text, or null when there is no file. */
  read(path: string): string | null {
    try {
      return readFileSync(path, "utf8");
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw e;
    }
  }

  /**
   * Whether another process wrote the file since `base`, the text last loaded or saved. Compares
   * content rather than mtime, which can repeat or go backwards. A missing file has nothing to lose.
   */
  changedSince(path: string, base: string): boolean {
    const text = this.read(path);
    return text !== null && text !== base;
  }

  /** Atomic write: temp file + rename. Returns the text written. */
  save(path: string, name: string, layer: Layer, createdAt: string): string {
    return this.write(path, name, layer, createdAt, null)!;
  }

  /** Like `save`, but writes nothing and returns null if the file changed since `base`. */
  saveOver(base: string, path: string, name: string, layer: Layer, createdAt: string): string | null {
    return this.write(path, name, layer, createdAt, base);
  }

  private write(path: string, name: string, layer: Layer, createdAt: string, base: string | null): string | null {
    const text = serialize(name, layer, createdAt, new Date().toISOString());
    mkdirSync(dirname(path), { recursive: true });
    const tmp = join(dirname(path), `.${basename(path)}.tmp`);
    writeFileSync(tmp, text);
    // Checked last, right before the rename, to leave as little room for a race as possible.
    if (base !== null && this.changedSince(path, base)) {
      rmSync(tmp, { force: true });
      return null;
    }
    renameSync(tmp, path);
    return text;
  }

  /** A renamed drawing stays in the folder it was opened from. */
  renameTarget(oldPath: string, newName: string): string {
    return pathForName(newName, dirname(oldPath));
  }

  renameConflicts(oldPath: string, newName: string): boolean {
    const target = this.renameTarget(oldPath, newName);
    return target !== oldPath && existsSync(target);
  }

  rename(oldPath: string, newName: string, layer: Layer, createdAt: string): string {
    const newPath = this.renameTarget(oldPath, newName);
    this.save(newPath, newName, layer, createdAt);
    if (newPath !== oldPath) rmSync(oldPath, { force: true });
    return newPath;
  }

  delete(path: string): void {
    rmSync(path, { force: true });
  }

  /** Changes whenever the file is written or replaced; a cheap check before reading it. */
  stamp(path: string): string {
    try {
      const { mtimeMs, size, ino } = statSync(path);
      return `${mtimeMs}:${size}:${ino}`;
    } catch {
      return "missing";
    }
  }

  create(name: string): string {
    this.ensureDir();
    const path = this.pathFor(name);
    this.save(path, name, new Layer(), new Date().toISOString());
    return path;
  }
}
