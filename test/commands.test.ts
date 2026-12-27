import { describe, expect, test } from "bun:test";
import type { KeyEvent } from "@opentui/core";
import { bindingAlternatives, bindingLabel, COMMANDS, commandMatches, leaderStep } from "../src/tui/commands";

const key = (partial: Partial<KeyEvent> & { name: string }): KeyEvent =>
  ({
    sequence: "",
    raw: "",
    eventType: "press",
    source: "raw",
    number: false,
    ctrl: false,
    meta: false,
    shift: false,
    option: false,
    super: false,
    ...partial,
  } as unknown as KeyEvent);

describe("command keybindings", () => {
  test("undo matches ctrl+z, cmd+z, super+z, and u", () => {
    expect(commandMatches(key({ name: "z", ctrl: true }), "app:undo")).toBe(true);
    expect(commandMatches(key({ name: "z", meta: true }), "app:undo")).toBe(true);
    expect(commandMatches(key({ name: "z", super: true }), "app:undo")).toBe(true);
    expect(commandMatches(key({ name: "u" }), "app:undo")).toBe(true);
  });

  test("redo matches ctrl+y, ctrl+shift+z, cmd+shift+z, and ctrl+r", () => {
    expect(commandMatches(key({ name: "y", ctrl: true }), "app:redo")).toBe(true);
    expect(commandMatches(key({ name: "z", ctrl: true, shift: true }), "app:redo")).toBe(true);
    expect(commandMatches(key({ name: "z", meta: true, shift: true }), "app:redo")).toBe(true);
    expect(commandMatches(key({ name: "r", ctrl: true }), "app:redo")).toBe(true);
  });

  test("popular app shortcuts match primary keys", () => {
    // Select all
    expect(commandMatches(key({ name: "a", ctrl: true }), "app:selectAll")).toBe(true);
    expect(commandMatches(key({ name: "a", meta: true }), "app:selectAll")).toBe(true);

    // Duplicate
    expect(commandMatches(key({ name: "d", ctrl: true }), "app:duplicate")).toBe(true);
    expect(commandMatches(key({ name: "d", meta: true }), "app:duplicate")).toBe(true);

    // Save
    expect(commandMatches(key({ name: "s", ctrl: true }), "app:save")).toBe(true);
    expect(commandMatches(key({ name: "s", meta: true }), "app:save")).toBe(true);

    // Command palette
    expect(commandMatches(key({ name: "k", ctrl: true }), "app:palette")).toBe(true);

    // Quick switch
    expect(commandMatches(key({ name: "p", ctrl: true }), "app:quickSwitch")).toBe(true);
  });
});

describe("leader sequences", () => {
  const sequences = COMMANDS.flatMap((c) =>
    bindingAlternatives(c.binding ?? "").filter((b) => b.startsWith("<leader>")).map((b) => b.slice("<leader>".length)),
  );

  test("no default sequence repeats or hides another", () => {
    for (const [i, a] of sequences.entries()) {
      for (const [j, b] of sequences.entries()) if (i !== j) expect(b.startsWith(a)).toBe(false);
    }
  });

  test("steps through a group to a command", () => {
    const step = leaderStep("a");
    expect(step.command).toBeUndefined();
    expect(step.next.map((n) => n.key)).toEqual(["c", "l", "s", "S"]);
    expect(leaderStep("as").command?.id).toBe("app:sendToAgent");
    expect(leaderStep("aS").command?.id).toBe("app:submitToAgent");
    expect(leaderStep("ac").command?.id).toBe("app:comment");
    expect(leaderStep("zzz")).toEqual({ command: undefined, next: [] });
  });

  test("the first step lists groups once, with a name", () => {
    const next = leaderStep("").next;
    expect(next.filter((n) => n.key === "a")).toEqual([{ key: "a", label: "+agent" }]);
    expect(next.find((n) => n.key === "w")?.label).toBe("Save now");
  });

  test("a comma can follow the leader, and keymap overrides apply", () => {
    expect(bindingAlternatives("<leader>,,primary+,")).toEqual(["<leader>,", "primary+,"]);
    expect(leaderStep(",").command?.id).toBe("app:settings");
    expect(leaderStep("k", { "app:save": "<leader>k" }).command?.id).toBe("app:save");
    expect(leaderStep("w", { "app:save": "<leader>k" }).command).toBeUndefined();
  });

  test("shows sequences the way they are typed", () => {
    expect(bindingLabel("<leader>ac")).toBe("space a c");
    expect(bindingLabel("primary+s")).toBe("primary+s");
  });

  test("single nvim keys", () => {
    expect(commandMatches(key({ name: "y" }), "app:copy")).toBe(true);
    expect(commandMatches(key({ name: "d" }), "app:cut")).toBe(true);
    expect(commandMatches(key({ name: "p" }), "app:paste")).toBe(true);
    expect(commandMatches(key({ name: "u", shift: true }), "app:redo")).toBe(true);
    expect(commandMatches(key({ name: "u", shift: true }), "app:undo")).toBe(false);
    expect(commandMatches(key({ name: ":" }), "app:palette")).toBe(true);
  });
});
