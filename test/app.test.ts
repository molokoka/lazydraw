// Drives the real App on OpenTUI's headless renderer: conflict handling and send-to-agent.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createTestRenderer, type TestRendererSetup } from "@opentui/core/testing";
import { layerToText, textToLayer } from "../src/core/text";
import { Vector } from "../src/core/vector";
import { DEFAULT_CONFIG } from "../src/storage/config";
import { DrawingStore } from "../src/storage/drawings";
import type { AgentPane, AgentTarget } from "../src/storage/herdr";
import { HistoryStore } from "../src/storage/history";
import { App, type AppOptions } from "../src/tui/app";

const CREATED = "2026-01-01T00:00:00.000Z";
const AGENT: AgentPane = { paneId: "w1:p1", label: "builder", status: "idle", cwd: "/w", workspaceId: "w1" };

let root: string;
let path: string;
let store: DrawingStore;
let t: TestRendererSetup;
let app: App;
let quits: number;
let sent: { pane: string | null; text: string; submit: boolean }[];
let target: AgentTarget;
let delivered: boolean;
let dataHome: string | undefined;

const onDisk = (p = path) => layerToText(store.loadSync(p).layer, null, true);
const onCanvas = () => layerToText(app.editor.canvas.committed, null, true);
/** Another process writes the drawing. */
const external = (text: string) => store.save(path, "x", textToLayer(text), CREATED);
/** The user adds a stroke on its own row, leaving it unsaved. */
const stroke = (text = "mine", row = 5) => app.editor.canvas.commit(textToLayer(text, new Vector(0, row)));
const history = () => {
  const h = new HistoryStore();
  return h.list("x").map((s) => layerToText(h.load(s.id, "x")!, null, true));
};
async function frame() {
  await t.renderOnce();
  return t.captureCharFrame();
}
/** Lets a lone escape through the key parser's disambiguation delay. */
async function escape() {
  t.mockInput.pressEscape();
  await Bun.sleep(60);
}
const settle = () => Bun.sleep(5);

async function start(opts: Partial<AppOptions> = {}, autosaveMs = 0) {
  const { file, layer, text } = store.loadSync(path);
  t = await createTestRenderer({ width: 120, height: 40 });
  app = new App({
    renderer: t.renderer,
    store,
    config: { ...structuredClone(DEFAULT_CONFIG), autosaveMs, confirmQuit: false },
    configPath: join(root, "config.json"),
    drawing: { path, name: file.name, layer, createdAt: file.createdAt, base: text },
    clipboard: { copy() {}, paste: () => null },
    agents: {
      target: async () => target,
      send: async (agent, text, submit) => {
        sent.push({ pane: agent?.paneId ?? null, text, submit });
        return { notice: "sent", delivered };
      },
    },
    onQuit: () => quits++,
    conflictGuardMs: 0,
    ...opts,
  });
  await frame();
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "lazydraw-app-"));
  dataHome = process.env.XDG_DATA_HOME;
  process.env.XDG_DATA_HOME = root;
  store = new DrawingStore(join(root, "drawings"));
  path = store.pathFor("x");
  external("old");
  quits = 0;
  sent = [];
  delivered = true;
  target = { kind: "agent", agent: AGENT };
});

afterEach(() => {
  app.shutdown();
  t.renderer.destroy();
  if (dataHome === undefined) delete process.env.XDG_DATA_HOME;
  else process.env.XDG_DATA_HOME = dataHome;
  rmSync(root, { recursive: true, force: true });
});

describe("live reload", () => {
  test("reloads at once with nothing pending, keeps the viewport, and can be undone", async () => {
    await start();
    app.viewport.pan(7, 3);
    const origin = app.viewport.origin;
    external("agent");
    app.checkDisk();
    await frame();
    expect(onCanvas()).toBe("agent");
    expect(app.viewport.origin).toEqual(origin);
    expect(app.isDirty).toBe(false);
    app.undo();
    expect(onCanvas()).toBe("old");
  });

  test("the watcher is what reloads it", async () => {
    await start({ watch: true });
    external("agent");
    await Bun.sleep(1200);
    expect(onCanvas()).toBe("agent");
  });

  test("ignores its own saves", async () => {
    await start();
    stroke();
    app.save();
    app.checkDisk();
    expect(app.canUndo).toBe(true);
    expect(onCanvas()).toContain("mine");
  });

  test("waits for a half-written file, then loads it", async () => {
    await start();
    writeFileSync(path, '{"version": 1, "cel');
    app.checkDisk();
    expect(onCanvas()).toBe("old");
    external("agent");
    app.checkDisk();
    expect(onCanvas()).toBe("agent");
  });

  test("reloads in a read-only view too", async () => {
    await start({ readOnly: true });
    external("agent");
    app.checkDisk();
    expect(onCanvas()).toBe("agent");
  });

  test("undo in a read-only view never writes the file", async () => {
    await start({ readOnly: true }, 10);
    external("agent");
    app.checkDisk();
    app.activate("undo", 0);
    await Bun.sleep(40);
    expect(onDisk()).toBe("agent");
    expect(app.isDirty).toBe(false);
  });

  test("a file without a name keeps the current one, so the next save is still readable", async () => {
    await start();
    writeFileSync(path, '{"version":1,"cells":[[0,0,"a"]]}');
    app.checkDisk();
    expect(app.drawingName).toBe("x");
    stroke();
    app.save();
    expect(onDisk()).toContain("mine");
  });

  test.each(["5", "null"])("a file with a cell of %s is not loaded", async (value) => {
    await start();
    writeFileSync(path, `{"version":1,"name":"x","cells":[[1,8,${value}]]}`);
    app.checkDisk();
    expect(onCanvas()).toBe("old");
    await frame();
  });

  test("a new drawing can't take the file of one that was renamed inside", async () => {
    await start();
    store.save(path, "Renamed", textToLayer("agent"), CREATED);
    app.checkDisk();
    expect(app.drawingName).toBe("Renamed");
    app.newDrawing();
    t.mockInput.pressKey("u", { ctrl: true });
    await t.mockInput.typeText("untitled");
    for (let i = 0; i < 8; i++) t.mockInput.pressBackspace();
    await t.mockInput.typeText("x");
    t.mockInput.pressEnter();
    await settle();
    expect(await frame()).toContain("a drawing with that name exists");
    expect(onDisk()).toBe("agent");
  });

  test("does not drop a stroke that is still being drawn", async () => {
    await start();
    await t.mockMouse.pressDown(20, 20);
    await t.mockMouse.moveTo(30, 25);
    external("agent");
    app.checkDisk();
    expect(app.editor.canvas.scratch.size()).toBeGreaterThan(0);
    await t.mockMouse.release(30, 25);
    app.save();
    expect(onDisk()).toBe("agent");
    expect(await frame()).toContain("keep mine");
  });
});

describe("conflicts", () => {
  test("autosave never overwrites an external change", async () => {
    await start({}, 20);
    stroke();
    external("agent");
    await Bun.sleep(60);
    expect(onDisk()).toBe("agent");
    expect(onCanvas()).toContain("mine");
    expect(await frame()).toContain("take theirs");
  });

  test("saving detects the change without the watcher, even when mtime goes backwards", async () => {
    await start();
    stroke();
    external("agent");
    const { utimesSync } = await import("node:fs");
    utimesSync(path, new Date(0), new Date(0));
    app.save();
    expect(onDisk()).toBe("agent");
  });

  test("keep mine writes mine and puts theirs in history", async () => {
    await start();
    stroke();
    external("agent");
    app.checkDisk();
    t.mockInput.pressKey("m");
    expect(onDisk()).toContain("mine");
    expect(history()).toContain("agent");
    expect(app.isDirty).toBe(false);
  });

  test("take theirs loads theirs and puts mine in history", async () => {
    await start();
    stroke();
    external("agent");
    app.checkDisk();
    t.mockInput.pressKey("t");
    expect(onCanvas()).toBe("agent");
    expect(onDisk()).toBe("agent");
    expect(history().some((text) => text.includes("mine"))).toBe(true);
    expect(app.isDirty).toBe(false);
  });

  test("another external write while the dialog is open is not lost either", async () => {
    await start();
    stroke();
    external("agent");
    app.checkDisk();
    external("newer");
    t.mockInput.pressKey("m");
    expect(onDisk()).toContain("mine");
    expect(history()).toContain("newer");
  });

  test("take theirs keeps mine while their file is unreadable", async () => {
    await start();
    stroke();
    writeFileSync(path, '{"version": 1, "cel');
    app.save();
    t.mockInput.pressKey("t");
    expect(onCanvas()).toContain("mine");
    expect(app.isDirty).toBe(true);
    expect(await frame()).toContain("Changed on disk");
  });

  /** Makes the drawing's history folder unwritable while `run` runs. */
  const withoutHistory = async (run: () => void) => {
    const dir = join(root, "lazydraw", "history", "x");
    mkdirSync(dir, { recursive: true });
    chmodSync(dir, 0o500);
    try {
      run();
    } finally {
      chmodSync(dir, 0o700);
    }
  };

  test("neither side is dropped when it can't be backed up", async () => {
    await start();
    stroke();
    external("agent");
    app.checkDisk();
    await withoutHistory(() => t.mockInput.pressKey("t"));
    expect(onCanvas()).toContain("mine");
    app.saveDrawing();
    await withoutHistory(() => t.mockInput.pressKey("m"));
    expect(onDisk()).toBe("agent");
    expect(app.isDirty).toBe(true);
  });

  test("keep mine backs up a file that isn't a readable drawing", async () => {
    await start();
    stroke();
    writeFileSync(path, "{ broken");
    app.save();
    t.mockInput.pressKey("m");
    expect(onDisk()).toContain("mine");
    const dir = join(root, "lazydraw", "history", "x");
    expect(readdirSync(dir).map((f) => readFileSync(join(dir, f), "utf8"))).toContain("{ broken");
  });

  test("pruning automatic snapshots leaves the versions set aside", async () => {
    await start();
    const h = new HistoryStore();
    h.snapshot("x", textToLayer("agent"), "theirs");
    await Bun.sleep(3);
    h.snapshot("x", textToLayer("mine 1"), "auto");
    await Bun.sleep(3);
    h.snapshot("x", textToLayer("mine 2"), "auto");
    h.prune("x", 1);
    expect(history()).toEqual(["mine 2", "agent"]);
  });

  test("a key typed as the dialog pops up does not pick a side", async () => {
    await start({ conflictGuardMs: 80 }, 10);
    stroke();
    external("agent");
    await Bun.sleep(30);
    t.mockInput.pressKey("t");
    expect(onCanvas()).toContain("mine");
    await Bun.sleep(90);
    t.mockInput.pressKey("t");
    expect(onCanvas()).toBe("agent");
  });

  test("undo all does not bring back the version just rejected", async () => {
    await start();
    new HistoryStore().snapshot("x", textToLayer("earlier"), "auto");
    (app as unknown as { lastSnapshot: number }).lastSnapshot = Date.now();
    stroke();
    external("agent");
    app.checkDisk();
    await Bun.sleep(3);
    t.mockInput.pressKey("m");
    app.runCommand("app:undoAll");
    expect(onCanvas()).toBe("earlier");
  });

  test("a new drawing asks first", async () => {
    await start();
    stroke();
    external("agent");
    app.newDrawing();
    expect(await frame()).toContain("keep mine");
    t.mockInput.pressKey("t");
    expect(await frame()).toContain("new drawing");
    expect(onDisk()).toBe("agent");
  });

  test("escape postpones the choice: no save, a status chip, and ctrl+s asks again", async () => {
    await start({}, 20);
    stroke();
    external("agent");
    app.checkDisk();
    await escape();
    stroke("more", 7);
    await Bun.sleep(60);
    const screen = await frame();
    expect(screen).not.toContain("keep mine");
    expect(screen).toContain("Changed on disk");
    expect(onDisk()).toBe("agent");
    t.mockInput.pressKey("s", { ctrl: true });
    expect(await frame()).toContain("keep mine");
  });

  test("enter does not pick a side", async () => {
    await start();
    stroke();
    external("agent");
    app.checkDisk();
    t.mockInput.pressEnter();
    expect(await frame()).toContain("keep mine");
    expect(onDisk()).toBe("agent");
  });

  test("quitting asks first, then quits once the choice is made", async () => {
    await start();
    stroke();
    external("agent");
    app.quit();
    expect(quits).toBe(0);
    t.mockInput.pressKey("m");
    expect(quits).toBe(1);
    expect(onDisk()).toContain("mine");
  });

  test("a forced shutdown leaves theirs on disk and mine in history", async () => {
    await start();
    stroke();
    external("agent");
    app.shutdown();
    app.shutdown();
    expect(onDisk()).toBe("agent");
    expect(history().filter((text) => text.includes("mine"))).toHaveLength(1);
  });

  test("opening another drawing asks first, then opens it", async () => {
    const other = store.create("other");
    await start();
    stroke();
    external("agent");
    app.openDrawing(other);
    expect(app.currentPath).toBe(path);
    t.mockInput.pressKey("t");
    expect(app.currentPath).toBe(other);
    expect(onDisk()).toBe("agent");
  });

  test("renaming does not delete an external change", async () => {
    await start();
    stroke();
    external("agent");
    app.renameDrawing();
    await t.mockInput.typeText("2");
    t.mockInput.pressEnter();
    await settle();
    expect(readdirSync(store.dir)).toEqual(["x.ld.json"]);
    expect(onDisk()).toBe("agent");
  });

  test("save as onto the same file is still guarded", async () => {
    await start();
    stroke();
    external("agent");
    app.saveAsDrawing();
    t.mockInput.pressEnter();
    await settle();
    expect(onDisk()).toBe("agent");
    expect(await frame()).toContain("keep mine");
  });

  test("a file deleted elsewhere is written again", async () => {
    await start();
    stroke();
    rmSync(path);
    app.save();
    expect(onDisk()).toContain("mine");
  });
});

/** Types a key sequence such as " as". */
const keys = async (sequence: string) => {
  for (const ch of sequence) t.mockInput.pressKey(ch);
  await settle();
};
/** Drags over canvas cells, inclusive. */
const dragCells = async (from: Vector, to: Vector) => {
  const { x, y } = app.viewport.origin;
  await t.mockMouse.pressDown(from.x - x, from.y - y);
  await t.mockMouse.moveTo(to.x - x, to.y - y);
  await t.mockMouse.release(to.x - x, to.y - y);
};

describe("leader keys", () => {
  test("space w saves, and space q quits", async () => {
    await start();
    stroke();
    await keys(" w");
    expect(onDisk()).toContain("mine");
    await keys(" q");
    expect(quits).toBe(1);
  });

  test("pausing after space lists what can follow", async () => {
    await start();
    await keys(" ");
    expect(await frame()).not.toContain("+agent");
    await Bun.sleep(450);
    expect(await frame()).toContain("+agent");
    await keys("a");
    expect(await frame()).toContain("Send to agent");
    await escape();
    expect(await frame()).not.toContain("Send to agent");
  });

  test("escape and unknown keys cancel without running anything", async () => {
    await start();
    await keys(" ");
    await escape();
    await keys("w");
    await keys(" jr");
    expect(app.tool).toBe("box");
    expect(await frame()).not.toContain("+agent");
  });

  test("space still pans while dragging, and drops the pending sequence", async () => {
    await start();
    const before = app.viewport.origin;
    await keys("   ");
    await t.mockMouse.drag(20, 20, 30, 25);
    expect(app.viewport.origin).toEqual(new Vector(before.x - 10, before.y - 5));
    await keys("r");
    expect(app.tool).toBe("box");
    expect(app.editor.canvas.canUndo).toBe(false);
  });

  test("space repeating during a pan leaves no sequence pending", async () => {
    await start();
    await keys(" ");
    await t.mockMouse.pressDown(20, 20);
    await keys("  ");
    await t.mockMouse.moveTo(30, 25);
    await keys(" ");
    await t.mockMouse.release(30, 25);
    await keys("e");
    expect(app.panel).toBeNull();
    expect(app.tool).toBe("eraser");
  });

  test("space types a space in the text tool", async () => {
    await start();
    app.setTool("text");
    await dragCells(new Vector(0, 5), new Vector(0, 5));
    await keys("a wb");
    await escape();
    expect(onCanvas()).toContain("a wb");
  });

  test("works on a Russian layout", async () => {
    await start();
    stroke();
    await keys(" ц");
    expect(onDisk()).toContain("mine");
  });

  test("y copies, d cuts, p pastes, u and U undo and redo", async () => {
    let clip = "";
    await start({ clipboard: { copy: (text) => void (clip = text), paste: () => clip } });
    await keys("v");
    app.editor.select.selectAll();
    await keys("y");
    expect(clip).toBe("old");
    await keys("d");
    expect(onCanvas()).toBe("");
    await keys("p");
    expect(onCanvas()).toBe("old");
    await keys("u");
    expect(onCanvas()).toBe("");
    await keys("U");
    expect(onCanvas()).toBe("old");
  });

  test(": opens the palette, which can send, and ? shows the keys", async () => {
    await start();
    await keys("?");
    expect(await frame()).toContain("space a S");
    await escape();
    await keys(":");
    await t.mockInput.typeText("submit");
    expect(await frame()).toContain("space a S");
    t.mockInput.pressEnter();
    await settle();
    expect(await frame()).toContain("submit drawing to builder");
  });

  test("ctrl keys keep working, even after a stray space", async () => {
    await start();
    stroke();
    await keys(" ");
    t.mockInput.pressKey("s", { ctrl: true });
    expect(onDisk()).toContain("mine");
  });
});

describe("comments", () => {
  /** Herdr taking its time to answer. */
  const slowAgents = (): AppOptions["agents"] => ({
    target: async () => (await Bun.sleep(20), target),
    send: async (agent, text, submit) => {
      await Bun.sleep(20);
      sent.push({ pane: agent?.paneId ?? null, text, submit });
      return { notice: "sent", delivered };
    },
  });
  const comment = async (from: Vector, to: Vector, text: string) => {
    await keys(" ac");
    await dragCells(from, to);
    await t.mockInput.typeText(text);
    t.mockInput.pressEnter();
    await settle();
  };

  test("space a c: drag an area, type; space a s drafts all of them and clears them", async () => {
    external("left\n\n\n\n\nright");
    await start();
    await comment(new Vector(0, 0), new Vector(5, 1), "first");
    await comment(new Vector(0, 5), new Vector(5, 5), "second");
    expect(await frame()).toContain("● 2");
    expect(sent).toEqual([]);
    expect(app.isDirty).toBe(false);
    await keys(" as");
    expect(sent).toEqual([
      {
        pane: "w1:p1",
        text: `${path}\n\n1. first\n\n\`\`\`text\nleft\n\`\`\`\n\n2. second\n\n\`\`\`text\nright\n\`\`\`\n`,
        submit: false,
      },
    ]);
    expect(await frame()).not.toContain("● 2");
  });

  test("uses the current selection when there is one", async () => {
    await start();
    app.setTool("select");
    app.editor.select.selectAll();
    await keys(" ac");
    expect(await frame()).toContain("comment 1");
    await t.mockInput.typeText("hey");
    t.mockInput.pressEnter();
    await settle();
    await keys(" as");
    expect(sent[0]?.text).toContain("hey");
  });

  test("keeps them when the message only reached the clipboard", async () => {
    delivered = false;
    await start();
    await comment(new Vector(0, 0), new Vector(3, 0), "keep me");
    await keys(" as");
    expect(sent).toHaveLength(1);
    expect(await frame()).toContain("● 1");
  });

  test("an area with nothing in it is refused", async () => {
    await start();
    await keys(" ac");
    await dragCells(new Vector(20, 8), new Vector(25, 9));
    const screen = await frame();
    expect(screen).toContain("nothing there");
    expect(screen).not.toContain("comment 1");
  });

  test("escape cancels picking an area", async () => {
    await start();
    await keys(" ac");
    await escape();
    await dragCells(new Vector(0, 8), new Vector(5, 10));
    expect(onCanvas()).toContain("┌");
  });

  test("space a S submits", async () => {
    await start();
    await comment(new Vector(0, 0), new Vector(3, 0), "go");
    await keys(" aS");
    expect(sent.map((m) => m.submit)).toEqual([true]);
    expect(await frame()).not.toContain("1 comment");
  });

  test("space a S submits to the agent picked from the list", async () => {
    target = { kind: "pick", agents: [AGENT, { ...AGENT, paneId: "w1:p2", label: "reviewer" }] };
    await start();
    await comment(new Vector(0, 0), new Vector(3, 0), "go");
    await keys(" aS");
    await keys("j");
    t.mockInput.pressEnter();
    await settle();
    expect(sent).toMatchObject([{ pane: "w1:p2", submit: true }]);
  });

  test("sending twice in a row delivers once", async () => {
    await start({ agents: slowAgents() });
    await comment(new Vector(0, 0), new Vector(3, 0), "once");
    await keys(" aS");
    await keys(" aS");
    await Bun.sleep(80);
    expect(sent).toHaveLength(1);
  });

  test("a send goes through while another comment is being typed", async () => {
    await start({ agents: slowAgents() });
    await comment(new Vector(0, 0), new Vector(3, 0), "first");
    await keys(" as");
    await keys(" ac");
    await dragCells(new Vector(0, 0), new Vector(3, 0));
    await Bun.sleep(80);
    expect(sent).toHaveLength(1);
    expect(await frame()).toContain("comment:");
  });

  test("a comment edited while it is being sent stays", async () => {
    await start({ agents: slowAgents() });
    await comment(new Vector(0, 0), new Vector(3, 0), "typo");
    await keys(" as");
    await keys(" al");
    t.mockInput.pressEnter();
    await t.mockInput.typeText(" fixed");
    t.mockInput.pressEnter();
    await Bun.sleep(80);
    expect(sent[0]?.text).toContain("typo\n");
    expect(app.comments.map((c) => c.text)).toEqual(["typo fixed"]);
  });

  test("the list survives a send that removes the chosen comment", async () => {
    await start({ agents: slowAgents() });
    await comment(new Vector(0, 0), new Vector(3, 0), "one");
    await comment(new Vector(0, 0), new Vector(3, 0), "two");
    await keys(" as");
    await comment(new Vector(0, 0), new Vector(3, 0), "three");
    await keys(" al");
    await keys("jj");
    await Bun.sleep(80);
    expect(app.comments.map((c) => c.text)).toEqual(["three"]);
    await keys("d");
    expect(app.comments).toHaveLength(0);
  });

  test("ctrl+d in the list deletes nothing", async () => {
    await start();
    await comment(new Vector(0, 0), new Vector(3, 0), "keep");
    await keys(" al");
    t.mockInput.pressKey("d", { ctrl: true });
    expect(app.comments).toHaveLength(1);
  });

  test("the drawing is saved before its path is sent", async () => {
    await start();
    stroke();
    await comment(new Vector(0, 5), new Vector(3, 5), "this");
    await keys(" as");
    expect(sent).toHaveLength(1);
    expect(onDisk()).toContain("mine");
  });

  test("a newer file on disk is shown before anything is sent", async () => {
    await start();
    await comment(new Vector(0, 0), new Vector(3, 0), "this");
    external("agent");
    await keys(" as");
    expect(sent).toHaveLength(0);
    expect(onCanvas()).toBe("agent");
    await keys(" as");
    expect(sent[0]?.text).toContain("agen");
  });

  test("a conflict is settled before sending", async () => {
    await start();
    stroke();
    await comment(new Vector(0, 5), new Vector(3, 5), "this");
    external("agent");
    await keys(" as");
    expect(sent).toHaveLength(0);
    await keys("m");
    expect(sent).toHaveLength(1);
  });

  test("the menu's quit warns about unsent comments too", async () => {
    await start();
    await comment(new Vector(0, 0), new Vector(3, 0), "note");
    app.activate("quit", 0);
    expect(quits).toBe(0);
    app.activate("quit", 0);
    expect(quits).toBe(1);
  });

  test("go away with a deleted drawing", async () => {
    store.create("other");
    await start();
    await comment(new Vector(0, 0), new Vector(3, 0), "note");
    app.config.confirmQuit = true;
    app.deleteDrawing();
    await keys("y");
    await keys(" q");
    expect(quits).toBe(1);
  });

  test("follow a renamed drawing", async () => {
    await start();
    await comment(new Vector(0, 0), new Vector(3, 0), "note");
    app.renameDrawing();
    await t.mockInput.typeText("2");
    t.mockInput.pressEnter();
    await settle();
    expect(app.drawingName).toBe("x2");
    expect(await frame()).toContain("note");
  });

  test("the list stays at the bottom with the numbers shown on the canvas, the input below it", async () => {
    external("left\n\n\n\n\nright");
    await start();
    await comment(new Vector(0, 0), new Vector(5, 1), "first");
    await comment(new Vector(0, 5), new Vector(5, 5), "second");
    const lines = (await frame()).split("\n");
    const row = (text: string) => lines.findIndex((line) => line.includes(text));
    expect(lines[row("first")]).toContain("●1");
    expect(lines[row("second")]).toContain("●2");
    expect(row("second")).toBe(37);
    expect(lines[row("left")]).toContain("●1");
    expect(lines[row("right")]).toContain("●2");
    await keys(" ac");
    await dragCells(new Vector(0, 0), new Vector(5, 1));
    const typing = (await frame()).split("\n");
    expect(typing.findIndex((line) => line.includes("comment:"))).toBe(36);
    expect(typing.findIndex((line) => line.includes("second"))).toBe(33);
  });

  test("space a l lists them: enter edits, d deletes", async () => {
    external("left\n\n\n\n\nright");
    await start();
    await comment(new Vector(0, 0), new Vector(5, 1), "first");
    await comment(new Vector(0, 5), new Vector(5, 5), "second");
    await keys(" al");
    expect(await frame()).toContain("second");
    await keys("d");
    expect(await frame()).toContain("● 1");
    t.mockInput.pressEnter();
    await t.mockInput.typeText("!");
    t.mockInput.pressEnter();
    await settle();
    await keys(" as");
    expect(sent[0]?.text).toContain("second!");
    expect(sent[0]?.text).not.toContain("first");
  });

  test("belong to their drawing, and are still there when you come back", async () => {
    const other = store.create("other");
    await start();
    await comment(new Vector(0, 0), new Vector(3, 0), "note");
    app.openDrawing(other);
    expect(await frame()).not.toContain("● 1");
    app.openDrawing(path);
    expect(await frame()).toContain("● 1");
  });

  test("quitting with unsent comments asks for a second press", async () => {
    await start();
    app.config.confirmQuit = true;
    await comment(new Vector(0, 0), new Vector(3, 0), "note");
    await keys(" q");
    expect(quits).toBe(0);
    expect(await frame()).toContain("1 unsent comment");
    await keys(" q");
    expect(quits).toBe(1);
  });
});

test("deleting the only drawing leaves an empty one, even under the same name", async () => {
  rmSync(path);
  path = store.pathFor("untitled");
  store.save(path, "untitled", textToLayer("old"), CREATED);
  await start();
  app.deleteDrawing();
  await keys("y");
  expect(app.currentPath).toBe(path);
  expect(onCanvas()).toBe("");
});

describe("send to agent", () => {
  const press = async () => {
    await keys(" as");
  };

  test("without comments, space a s asks for one and sends the whole drawing", async () => {
    await start();
    await press();
    expect(await frame()).toContain("send drawing to builder");
    await t.mockInput.typeText("wider");
    t.mockInput.pressEnter();
    await settle();
    expect(sent).toEqual([{ pane: "w1:p1", text: `${path}\n\nwider\n\n\`\`\`text\nold\n\`\`\`\n`, submit: false }]);
  });

  test("sends only the selection when there is one", async () => {
    external("left\n\n\n\n\nright");
    await start();
    app.setTool("select");
    const select = app.editor.select;
    select.start(new Vector(-1, -1));
    select.move(new Vector(6, 1), { ctrl: false, alt: false, shift: false, flip: false });
    select.end();
    await press();
    t.mockInput.pressEnter();
    await settle();
    expect(sent[0]?.text).toContain("left");
    expect(sent[0]?.text).not.toContain("right");
  });

  test("shows a picker when no target is set", async () => {
    target = { kind: "pick", agents: [AGENT, { ...AGENT, paneId: "w1:p2", label: "reviewer" }] };
    await start();
    await press();
    const screen = await frame();
    expect(screen).toContain("builder");
    expect(screen).toContain("reviewer");
    t.mockInput.pressArrow("down");
    t.mockInput.pressEnter();
    expect(await frame()).toContain("send drawing to reviewer");
    t.mockInput.pressEnter();
    await settle();
    expect(sent[0]?.pane).toBe("w1:p2");
  });

  test("still asks for a comment when only the clipboard is available", async () => {
    target = { kind: "clipboard" };
    await start();
    await press();
    t.mockInput.pressEnter();
    await settle();
    expect(sent[0]?.pane).toBeNull();
  });

  test("escape sends nothing, and an empty drawing is refused", async () => {
    await start();
    await press();
    await escape();
    app.clearDrawing();
    await press();
    expect(await frame()).toContain("nothing to send");
    expect(sent).toEqual([]);
  });
});
