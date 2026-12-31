// Hands text to a coding agent in another Herdr pane, or to the clipboard when that isn't possible.
// This is the only module that knows about Herdr.

export interface AgentPane {
  paneId: string;
  label: string;
  status: string;
  cwd: string;
  workspaceId: string;
}

export type AgentTarget =
  | { kind: "agent"; agent: AgentPane }
  | { kind: "pick"; agents: AgentPane[] }
  | { kind: "clipboard" };

export interface Delivery {
  /** True when it reached the agent, false when it was only copied. */
  delivered: boolean;
  notice: string;
}

export interface AgentLink {
  target(): Promise<AgentTarget>;
  /**
   * Puts `text` in the agent's input, and submits it if asked to. Copies it if that isn't possible.
   */
  send(agent: AgentPane | null, text: string, submit: boolean): Promise<Delivery>;
}

/** Runs `herdr <args>`; resolves to its stdout, or null when it fails. */
export type HerdrRun = (args: string[]) => Promise<string | null>;

export interface AgentLinkOptions {
  env: Record<string, string | undefined>;
  /** The pane to send to. Defaults to LAZYDRAW_AGENT_PANE, which a launcher can set. */
  pane?: string;
  copy(text: string): void;
  run?: HerdrRun;
}

const TIMEOUT_MS = 3000;

function herdrRunner(bin: string): HerdrRun {
  return async (args) => {
    try {
      const child = Bun.spawn([bin, ...args], { stdin: "ignore", stdout: "pipe", stderr: "ignore", timeout: TIMEOUT_MS });
      const stdout = await new Response(child.stdout).text();
      return (await child.exited) === 0 ? stdout : null;
    } catch {
      return null;
    }
  };
}

export function parseAgentList(json: string): AgentPane[] {
  const agents = JSON.parse(json)?.result?.agents;
  if (!Array.isArray(agents)) throw new Error("not an agent list");
  return agents.map((a) => ({
    paneId: String(a.pane_id),
    label: String(a.name || a.terminal_title_stripped || a.agent || a.pane_id),
    status: String(a.agent_status ?? "unknown"),
    cwd: String(a.cwd ?? ""),
    workspaceId: String(a.workspace_id ?? ""),
  }));
}

/**
 * The configured pane's agent when it is the only one in its workspace. With neighbours there, a
 * choice that starts with it; a worktree is one workspace, so those are the agents on the same work.
 * Without a configured agent, a choice with this workspace's agents first.
 */
export function resolveTarget(agents: AgentPane[], pane?: string, workspaceId?: string): AgentTarget {
  const configured = pane ? agents.find((a) => a.paneId === pane) : undefined;
  if (configured) {
    const beside = (a: AgentPane) => a !== configured && a.workspaceId !== "" && a.workspaceId === configured.workspaceId;
    const neighbours = agents.filter(beside);
    if (neighbours.length === 0) return { kind: "agent", agent: configured };
    return { kind: "pick", agents: [configured, ...neighbours, ...agents.filter((a) => a !== configured && !beside(a))] };
  }
  if (agents.length === 0) return { kind: "clipboard" };
  const here = agents.filter((a) => a.workspaceId === workspaceId);
  const elsewhere = agents.filter((a) => a.workspaceId !== workspaceId);
  return { kind: "pick", agents: [...here, ...elsewhere] };
}

export function createAgentLink({ env, pane, copy, run }: AgentLinkOptions): AgentLink {
  const inHerdr = env.HERDR_ENV === "1";
  const herdr = run ?? herdrRunner(env.HERDR_BIN_PATH || "herdr");

  const listAgents = async (): Promise<AgentPane[] | null> => {
    if (!inHerdr) return null;
    const stdout = await herdr(["agent", "list"]);
    if (stdout === null) return null;
    try {
      return parseAgentList(stdout);
    } catch {
      return null;
    }
  };

  const copyInstead = (text: string, reason: string): Delivery => {
    copy(text);
    return { delivered: false, notice: `copied to clipboard · ${reason}` };
  };

  return {
    async target() {
      return resolveTarget((await listAgents()) ?? [], pane || env.LAZYDRAW_AGENT_PANE, env.HERDR_WORKSPACE_ID);
    },

    async send(agent, text, submit) {
      if (!inHerdr) return copyInstead(text, "not inside Herdr");
      if (!agent) return copyInstead(text, "no agent to send to");
      // Look again: while the comment was typed the agent may have exited, leaving a shell that
      // would run these lines, or stopped at a question that this text would answer.
      const agents = await listAgents();
      if (!agents) return copyInstead(text, "herdr didn't answer");
      const current = agents.find((a) => a.paneId === agent.paneId);
      if (!current) return copyInstead(text, `${agent.label} is gone`);
      if (current.status === "blocked") return copyInstead(text, `${agent.label} is waiting for an answer`);
      const sent = await herdr(submit ? ["agent", "prompt", agent.paneId, text] : ["pane", "send-text", agent.paneId, text]);
      if (sent === null) return copyInstead(text, "herdr couldn't send");
      if (submit) return { delivered: true, notice: `submitted to ${agent.label}` };
      return { delivered: true, notice: `draft sent to ${agent.label} · submit it there` };
    },
  };
}
