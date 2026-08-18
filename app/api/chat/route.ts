import Anthropic from "@anthropic-ai/sdk";
import { NextRequest } from "next/server";
import { AgentId, buildSystemPrompt, SESSION_TRIGGER } from "@/lib/agents";
import {
  getStartupContext,
  getCommitments,
  getHistory,
  appendMessage,
  getMetrics,
  getGameState,
  getWeekNotes,
} from "@/lib/store";

const client = new Anthropic();

export async function POST(req: NextRequest) {
  const { agentId, message, sceneContext } = (await req.json()) as {
    agentId: AgentId;
    message: string;
    sceneContext?: string;   // extra scene-specific instructions injected into system prompt
  };

  const isSessionStart = message === SESSION_TRIGGER;

  const startupContext = getStartupContext();
  const commitments = getCommitments()
    .filter((c) => !c.done)
    .map((c) => c.text);
  const metrics = getMetrics();
  const gameState = getGameState();

  // Build scene memory context for agents
  const memoryContext = gameState.sceneMemory.length > 0
    ? "\n\nScene memory (what has happened so far in the program):\n" +
      gameState.sceneMemory.map(m => `- ${m.sceneId}: ${m.summary}`).join("\n")
    : "";

  const trustLevel = gameState.trust[agentId];
  const trustNote = trustLevel < 30
    ? "\n\nTrust level: LOW. The founder has missed commitments. Be noticeably cooler and more skeptical."
    : trustLevel > 75
    ? "\n\nTrust level: HIGH. The founder has delivered consistently. Acknowledge it briefly, then push harder."
    : "";

  // Inject what the founder told *other* partners this same week
  const currentWeek = gameState.currentAct;
  const weekNotes = getWeekNotes(currentWeek).filter(n => n.agentId !== agentId);
  const peerContext = weekNotes.length > 0
    ? "\n\nWhat the founder told other partners THIS WEEK (before this session):\n" +
      weekNotes.map(n => {
        const name = n.agentId === "investor" ? "Investor Partner" : n.agentId === "operator" ? "Operator Partner" : "Batch Partner";
        return `- ${name} session: "${n.recap}"${n.commitment ? ` | Committed to: "${n.commitment}"` : ""}`;
      }).join("\n") +
      "\n\nUse this to avoid repeating ground already covered. Reference it naturally — e.g. 'I heard you told the Operator you were shipping the prototype this week. Did that happen?'"
    : "";

  // Accountability consequence: if commitments are missed, inject tone shift
  const gradedCommitments = getCommitments().filter(c => c.grade);
  const missedCount = gradedCommitments.filter(c => c.grade === "missed").length;
  const accountabilityNote = missedCount >= 2
    ? `\n\nACCOUNTABILITY FLAG: This founder has missed ${missedCount} commitments. You have seen the pattern. React accordingly — not with anger, but with a noticeable shift in what you're willing to take on faith. Name specifics. Do not just accept their explanations.`
    : missedCount === 1
    ? `\n\nACCOUNTABILITY NOTE: One commitment missed so far. Worth noting without dwelling on it.`
    : "";

  let systemPrompt = buildSystemPrompt(agentId, startupContext, commitments, metrics);
  if (sceneContext) systemPrompt += `\n\nSCENE CONTEXT:\n${sceneContext}`;
  if (memoryContext) systemPrompt += memoryContext;
  if (peerContext) systemPrompt += peerContext;
  if (trustNote) systemPrompt += trustNote;
  if (accountabilityNote) systemPrompt += accountabilityNote;

  const history = getHistory(agentId);
  const messages: Anthropic.MessageParam[] = [
    ...history.map((m) => ({ role: m.role, content: m.content })),
    { role: "user", content: message },
  ];

  // Don't persist the session trigger as a visible user message
  if (!isSessionStart) {
    appendMessage(agentId, {
      role: "user",
      content: message,
      timestamp: new Date().toISOString(),
    });
  }

  const stream = await client.messages.stream({
    model: "claude-sonnet-4-6",
    max_tokens: 1024,
    system: systemPrompt,
    messages,
  });

  const encoder = new TextEncoder();
  let fullResponse = "";

  const readable = new ReadableStream({
    async start(controller) {
      for await (const chunk of stream) {
        if (
          chunk.type === "content_block_delta" &&
          chunk.delta.type === "text_delta"
        ) {
          const text = chunk.delta.text;
          fullResponse += text;
          controller.enqueue(encoder.encode(`data: ${JSON.stringify({ text })}\n\n`));
        }
      }
      appendMessage(agentId, {
        role: "assistant",
        content: fullResponse,
        timestamp: new Date().toISOString(),
      });
      controller.enqueue(encoder.encode("data: [DONE]\n\n"));
      controller.close();
    },
  });

  return new Response(readable, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    },
  });
}
