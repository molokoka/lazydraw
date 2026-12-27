// What popovers and dialogs need from the app.
import type { AreaComment } from "../core/comments";
import type { Editor } from "../core/editor";
import type { ExportConfig } from "../core/export";
import type { Config, FileSort, GridStyle, ThemeChoice } from "../storage/config";
import type { DrawingInfo } from "../storage/drawings";
import type { AgentPane } from "../storage/herdr";
import type { Snapshot } from "../storage/history";
import type { CommandDef } from "./commands";
import type { ItemId, PanelId } from "./toolbar";

export interface InputDialog {
  kind: "input";
  title: string;
  label: string;
  value: string;
  cursor: number;
  error: string | null;
  /** Returns an error message to keep the dialog open, or null to close it. */
  submit(value: string): string | null | Promise<string | null>;
  /** Sits at the bottom of the screen instead of the center, leaving the drawing in view. */
  docked?: boolean;
  /** Runs when the dialog is dismissed without submitting. */
  cancelled?(): void;
}

export interface ConfirmDialog {
  kind: "confirm";
  title: string;
  message: string;
  yes: string;
  confirm(): void;
}

export interface Choice {
  /** Keys that pick it: the letter in its label, plus the same physical key on a Russian layout. */
  keys: string;
  label: string;
  run(): void;
}

/** A decision with no default: enter does nothing, escape postpones it. */
export interface ChoiceDialog {
  kind: "choice";
  title: string;
  lines: string[];
  choices: Choice[];
  later(): void;
  /** Keys before this moment were meant for the drawing, not for a dialog that just popped up. */
  readyAt: number;
}

export type Dialog = InputDialog | ConfirmDialog | ChoiceDialog;

export interface Host {
  readonly editor: Editor;
  readonly config: Config;
  readonly drawingName: string;
  readonly drawings: DrawingInfo[];
  readonly currentPath: string;
  readonly drawingsDir: string;
  readonly readOnly: boolean;
  panel: PanelId | null;

  // files
  readonly filesScroll: number;
  readonly fileQuery: string;
  readonly fileSort: FileSort;
  readonly isDirty: boolean;
  saveDrawing(): void;
  saveAsDrawing(): void;
  openDrawing(path: string): void;
  newDrawing(): void;
  renameDrawing(): void;
  forkDrawing(): void;
  deleteDrawing(): void;
  clearDrawing(): void;
  importText(): void;
  browseImportText(): void;
  importMedia(): void;
  browseImportMedia(): void;
  scrollFiles(delta: number): void;
  setFileQuery(query: string): void;
  toggleFileSort(): void;

  // history
  readonly historyEntries: Snapshot[];
  readonly historyIndex: number;
  openHistory(): void;
  moveHistory(delta: number): void;
  restoreHistory(id: string): void;

  // send to agent
  readonly agentChoices: readonly AgentPane[];
  readonly agentIndex: number;
  pickAgent(index: number): void;
  readonly comments: readonly AreaComment[];
  readonly commentIndex: number;
  editComment(index: number): void;

  // export
  setExport(patch: Partial<ExportConfig>): void;
  exportPreview(): string;
  copyExport(): void;
  copyMarkdown(): void;
  saveExport(): void;
  saveExportPicker(): void;

  // settings
  updateConfig(patch: Partial<Config>): void;
  setGrid(g: GridStyle): void;
  setTheme(t: ThemeChoice): void;
  setCopyOnSelect(on: boolean): void;
  setBrushSize(size: number): void;
  setSettingsPage(page: number): void;
  readonly settingsPage: number;
  showAllThemes?: boolean;
  cycleBoxShape?(delta?: number): void;
  cycleLineStyle?(delta?: number): void;
  cycleFontStyle?(delta?: number): void;
  recenter(): void;
  copyPath(): void;
  showPaths(): void;

  // palette
  readonly commands: readonly CommandDef[];
  readonly paletteQuery: string;
  readonly paletteIndex: number;
  setPaletteQuery(query: string): void;
  movePalette(delta: number): void;
  runCommand(id: string): void;

  closePanel(): void;
  activate(id: ItemId, anchorX: number): void;
  openDialog(d: Dialog): void;
  closeDialog(): void;
  toast(message: string): void;
  requestRender(): void;
}
