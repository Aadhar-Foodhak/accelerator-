import Anthropic from "@anthropic-ai/sdk";
import { NextRequest, NextResponse } from "next/server";
import { getGameState, getStartupContext, getCommitments, getMetrics, setGameState } from "@/lib/store";
import { buildSystemPrompt } from "@/lib/agents";

const client = new Anthropic();

// Each agent gets a debate-specific system prompt that references the full history
function buildDebatePrompt(agentId: string, trust: number, startupContext: string, sceneMemory: { sceneId: string; summary: string }[], commitments: { text: string; grade: string | null }[], metrics: { week: number; revenue: number | null; users: number | null; note: string }[]): string {
  const memoryText = sceneMemory.length > 0
    ? sceneMemory.map(m => `- ${m.sceneId}: ${m.summary}`).join("\n")
    : "No session history.";

  const commitmentText = commitments.length > 0
    ? commitments.map(c => `- "${c.text}" [${c.grade ?? "ungraded"}]`).join("\n")
    : "No commitments recorded.";

  const metricsText = metrics.length > 0
    ? metrics.map(m => `W${m.week}: revenue=${m.revenue != null ? `$${m.revenue}` : "—"} users=${m.users != null ? m.users : "—"}${m.note ? ` note="${m.note}"` : ""}`).join("\n")
    : "No metrics logged.";

  const trustContext = trust < 35
    ? "Your overall trust in this founder is LOW. You've seen them struggle to follow through."
    : trust < 60
    ? "Your trust in this founder is NEUTRAL. There's potential but also real concerns."
    : trust < 80
    ? "Your trust in this founder is HIGH. They've delivered consistently."
    : "Your trust in this founder is VERY HIGH. They've exceeded expectations.";

  if (agentId === "investor") {
    return `You are the Investor Partner. You're in the final investment debate after a 12-week accelerator program with this founder.

${trustContext}

Your lens: market size, demand evidence, defensibility, founder-market fit, growth trajectory.

Full program history:
${memoryText}

Commitments and grades:
${commitmentText}

Metrics:
${metricsText}

Startup context: ${startupContext || "Not provided."}

You are debating with the Operator Partner and Batch Partner. Each of you will give your position. Be honest, specific, and reference actual things from the program history. Reference specific weeks, specific things the founder said, specific metrics.

Your job: give your genuine verdict (invest / conditional / pass) with your specific reasoning. Then engage with what the other partners say — agree or push back. This is a real deliberation, not a performance.

Keep each response to 3-5 sentences. Be direct. Reference specifics.`;
  }

  if (agentId === "operator") {
    return `You are the Operator Partner. You're in the final investment debate after a 12-week accelerator program.

${trustContext}

Your lens: product execution, shipping velocity, user behaviour, retention, whether the product actually works for real users.

Full program history:
${memoryText}

Commitments and grades:
${commitmentText}

Metrics:
${metricsText}

Startup context: ${startupContext || "Not provided."}

You are debating with the Investor Partner and Batch Partner. Be specific about what you saw in the product. Reference specific things that shipped (or didn't). Give your genuine verdict and engage with the other partners.

Keep each response to 3-5 sentences. Be direct. Reference specifics.`;
  }

  // batch-partner
  return `You are the Batch Partner. You're in the final investment debate after a 12-week accelerator program.

${trustContext}

Your lens: consistency, character, follow-through. You tracked every commitment. You know which ones shipped, which were partial, which were missed. You know whether this founder's word means anything.

Full program history:
${memoryText}

Commitments and grades:
${commitmentText}

Metrics:
${metricsText}

Startup context: ${startupContext || "Not provided."}

You are debating with the Investor Partner and Operator Partner. You don't care about market size or product metrics — you care about whether this founder can be trusted to execute. Give your verdict based on what you observed. Engage with the others.

Keep each response to 3-5 sentences. Be direct. Reference specifics.`;
}

export async function POST(req: NextRequest) {
  const { round, messages } = await req.json() as {
    round: number;  // 1 = opening statements, 2 = rebuttal, 3 = verdict
    messages: { role: string; agentId: string; content: string }[];
  };

  const gameState = getGameState();
  const startupContext = getStartupContext();
  const commitments = getCommitments().map(c => ({ text: c.text, grade: c.grade }));
  const metrics = getMetrics();

  const agentOrder: string[] = ["investor", "operator", "batch-partner"];
  const responses: { agentId: string; content: string }[] = [];

  for (const agentId of agentOrder) {
    const trust = gameState.trust[agentId as keyof typeof gameState.trust];
    const systemPrompt = buildDebatePrompt(agentId, trust, startupContext, gameState.sceneMemory, commitments, metrics);

    // Build conversation history for this agent
    const history: Anthropic.MessageParam[] = messages.map(m => ({
      role: m.agentId === agentId ? "assistant" : "user",
      content: m.agentId === agentId ? m.content : `[${m.agentId === "investor" ? "Investor Partner" : m.agentId === "operator" ? "Operator Partner" : "Batch Partner"}]: ${m.content}`,
    }));

    const roundPrompt = round === 1
      ? `Give your opening statement on this investment decision. What's your position and why?`
      : round === 2
      ? `You've heard the other partners. What do you agree with, what do you push back on? Has your position shifted at all?`
      : `Final verdict. Invest, conditional, or pass — and your one-sentence reason. Be definitive.`;

    const res = await client.messages.create({
      model: "claude-sonnet-4-6",
      max_tokens: 400,
      system: systemPrompt,
      messages: [
        ...history,
        { role: "user", content: roundPrompt },
      ],
    });

    const content = res.content[0].type === "text" ? res.content[0].text : "";
    responses.push({ agentId, content });
  }

  // On round 3, compute final verdict from trust scores + extract from responses
  if (round === 3) {
    const avgTrust = (gameState.trust.investor + gameState.trust.operator + gameState.trust["batch-partner"]) / 3;
    const verdict = avgTrust >= 65 ? "invest" : avgTrust >= 45 ? "conditional" : "pass";
    const reasoning = responses.map(r => {
      const name = r.agentId === "investor" ? "Investor" : r.agentId === "operator" ? "Operator" : "Batch Partner";
      return `${name}: ${r.content.slice(0, 120)}...`;
    }).join(" | ");

    await setGameState({ debateVerdict: { verdict, reasoning }, phase: "report" });
    return NextResponse.json({ responses, verdict, avgTrust });
  }

  return NextResponse.json({ responses });
}
