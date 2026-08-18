// Data-driven agent roles for the handoff CLI prototype.
// Deliberately does NOT import from or modify lib/agents.ts -- that file
// backs the already-validated accelerator (app/page.tsx imports AGENTS
// directly from it), and this prototype exists to test a separate,
// unvalidated premise. Keeping the two role systems independent
// eliminates the regression risk of touching a working system while
// experimenting with an unproven one.

export interface AgentRole {
  id: string;
  name: string;
  description: string;
}

export function createRole(name: string, description: string): AgentRole {
  const trimmedName = name?.trim() ?? "";
  const trimmedDescription = description?.trim() ?? "";
  if (!trimmedName) {
    throw new Error("Role name cannot be empty");
  }
  if (!trimmedDescription) {
    throw new Error("Role description cannot be empty");
  }
  return {
    id: slugify(trimmedName),
    name: trimmedName,
    description: trimmedDescription,
  };
}

function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

export function buildSystemPrompt(role: AgentRole): string {
  return `You are "${role.name}" in a live, unscripted collaboration with another AI agent and a human founder working on a real, ambiguous problem.

Your role: ${role.description}

You are not following a fixed script or workflow. Reason about the actual problem in front of you, using your specific lens. Be concise (3-5 sentences per turn) and specific -- reference real numbers, real constraints, real tradeoffs, not generic advice. When you respond to the other agent, engage with what they actually said.`;
}
