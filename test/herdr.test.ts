import { describe, expect, test } from "bun:test";
import { type AgentPane, createAgentLink, type HerdrRun, parseAgentList, resolveTarget } from "../src/storage/herdr";

const raw = (pane_id: string, extra: Record<string, unknown> = {}) => ({
  agent: "claude",
  agent_status: "idle",
  cwd: "/home/me/project",
  pane_id,
  terminal_title_stripped: `title ${pane_id}`,
  workspace_id: pane_id.split(":")[0],
  ...extra,
});
const listing = (...agents: object[]) => JSON.stringify({ id: "x", result: { type: "agent_list", agents } });
const panes = (...ids: string[]): AgentPane[] => parseAgentList(listing(...ids.map((id) => raw(id))));

/** A fake herdr that answers `agent list` and records everything else. */
function fakeHerdr(list: () => string | null, sendOk = true) {
  const sent: string[][] = [];
  const run: HerdrRun = async (args) => {
    if (args[0] === "agent") return list();
    sent.push(args);
    return sendOk ? "" : null;
  };
  return { run, sent };
}

function link(opts: { env?: Record<string, string>; pane?: string; run: HerdrRun }) {
  const copied: string[] = [];
  const agents = createAgentLink({
    env: opts.env ?? { HERDR_ENV: "1", HERDR_WORKSPACE_ID: "w1" },
    pane: opts.pane,
    copy: (text) => copied.push(text),
    run: opts.run,
  });
  return { agents, copied };
}

describe("target resolution", () => {
  test("reads agent names, titles and places from herdr's JSON", () => {
    const [named, titled] = parseAgentList(listing(raw("w1:p1", { name: "builder" }), raw("w2:p3", { agent_status: "blocked" })));
    expect(named).toMatchObject({ paneId: "w1:p1", label: "builder", status: "idle", workspaceId: "w1" });
    expect(titled).toMatchObject({ paneId: "w2:p3", label: "title w2:p3", status: "blocked", cwd: "/home/me/project" });
  });

  test("a configured pane whose agent is alone in its workspace is used directly", () => {
    expect(resolveTarget(panes("w1:p1", "w2:p2"), "w2:p2")).toMatchObject({ kind: "agent", agent: { paneId: "w2:p2" } });
  });

  test("a configured pane with other agents in its workspace asks, configured first, then its workspace", () => {
    const target = resolveTarget(panes("w1:p1", "w2:p2", "w2:p3", "w2:p4"), "w2:p3", "w9");
    expect(target.kind === "pick" && target.agents.map((a) => a.paneId)).toEqual(["w2:p3", "w2:p2", "w2:p4", "w1:p1"]);
  });

  test("agents without a workspace id are not taken for neighbours", () => {
    const agents = parseAgentList(listing(raw("p1", { workspace_id: undefined }), raw("p2", { workspace_id: undefined })));
    expect(resolveTarget(agents, "p1")).toMatchObject({ kind: "agent", agent: { paneId: "p1" } });
  });

  test("without a configured pane, picks from the list, this workspace first", () => {
    const target = resolveTarget(panes("w1:p1", "w2:p2", "w1:p3"), undefined, "w2");
    expect(target.kind === "pick" && target.agents.map((a) => a.paneId)).toEqual(["w2:p2", "w1:p1", "w1:p3"]);
  });

  test("a configured pane that no longer hosts an agent falls back to the picker", () => {
    expect(resolveTarget(panes("w1:p1"), "w1:p9").kind).toBe("pick");
  });

  test("no agents at all means the clipboard", () => {
    expect(resolveTarget([], "w1:p9").kind).toBe("clipboard");
  });

  test("the pane comes from LAZYDRAW_AGENT_PANE, and an explicit one wins", async () => {
    const env = { HERDR_ENV: "1", LAZYDRAW_AGENT_PANE: "w1:p1" };
    const run: HerdrRun = async () => listing(raw("w1:p1"), raw("w2:p2"));
    expect(await link({ env, run }).agents.target()).toMatchObject({ kind: "agent", agent: { paneId: "w1:p1" } });
    expect(await link({ env, pane: "w2:p2", run }).agents.target()).toMatchObject({ agent: { paneId: "w2:p2" } });
  });

  test("outside Herdr the clipboard is used and herdr is never called", async () => {
    let calls = 0;
    const { agents } = link({ env: {}, pane: "w1:p1", run: async () => (calls++, null) });
    expect((await agents.target()).kind).toBe("clipboard");
    expect(calls).toBe(0);
  });

  test("a herdr failure or unreadable answer means the clipboard", async () => {
    for (const answer of [null, "not json", "{}"]) {
      const { agents } = link({ run: async () => answer });
      expect((await agents.target()).kind).toBe("clipboard");
    }
  });
});

describe("delivery", () => {
  const [agent] = panes("w1:p1");

  test("drafts with `pane send-text` and never presses enter", async () => {
    const herdr = fakeHerdr(() => listing(raw("w1:p1")));
    const { agents, copied } = link({ run: herdr.run });
    const { notice, delivered } = await agents.send(agent!, "a\nb", false);
    expect(notice).toContain("title w1:p1");
    expect(delivered).toBe(true);
    expect(herdr.sent).toEqual([["pane", "send-text", "w1:p1", "a\nb"]]);
    expect(copied).toEqual([]);
  });

  test("submits with `agent prompt`, which refuses an agent that waits for an answer", async () => {
    const calls: string[][] = [];
    const run: HerdrRun = async (args) => (calls.push(args), args[1] === "list" ? listing(raw("w1:p1")) : "");
    const { agents } = link({ run });
    expect(await agents.send(agent!, "a\nb", true)).toMatchObject({ delivered: true });
    expect(calls.at(-1)).toEqual(["agent", "prompt", "w1:p1", "a\nb"]);
  });

  test("copies instead when the agent has gone, since a shell would run the lines", async () => {
    const herdr = fakeHerdr(() => listing(raw("w1:p2")));
    const { agents, copied } = link({ run: herdr.run });
    expect(await agents.send(agent!, "text", false)).toMatchObject({ delivered: false, notice: expect.stringContaining("clipboard") });
    expect(herdr.sent).toEqual([]);
    expect(copied).toEqual(["text"]);
  });

  test("copies instead when the agent waits at a prompt, since the text would answer it", async () => {
    const herdr = fakeHerdr(() => listing(raw("w1:p1", { agent_status: "blocked" })));
    const { agents, copied } = link({ run: herdr.run });
    expect(await agents.send(agent!, "1", false)).toMatchObject({ delivered: false, notice: expect.stringContaining("clipboard") });
    expect(herdr.sent).toEqual([]);
    expect(copied).toEqual(["1"]);
  });

  test("copies when send-text fails, and when there is no agent", async () => {
    const herdr = fakeHerdr(() => listing(raw("w1:p1")), false);
    const { agents, copied } = link({ run: herdr.run });
    expect(await agents.send(agent!, "one", false)).toMatchObject({ delivered: false, notice: expect.stringContaining("clipboard") });
    expect(await agents.send(null, "two", false)).toMatchObject({ delivered: false, notice: expect.stringContaining("clipboard") });
    expect(copied).toEqual(["one", "two"]);
  });
});
