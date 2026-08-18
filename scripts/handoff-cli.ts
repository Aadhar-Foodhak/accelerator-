#!/usr/bin/env node
// Wizard-of-Oz-to-automated handoff prototype (Approach C / Phase 1).
// Two agents with freeform, data-driven roles hand off to each other on a
// real task, live, in a terminal -- no web UI, no deployment, no auth
// surface. Streams via client.messages.stream()-equivalent to stdout.
//
// Usage:
//   npx tsx scripts/handoff-cli.ts "<task>" "<roleA name>" "<roleA description>" "<roleB name>" "<roleB description>"
//
// Press "i" at any time while an agent is responding to interrupt it and
// type a redirect. Press Ctrl+C to exit.

import fs from "fs";
import path from "path";
import readline from "readline";
import { pathToFileURL } from "url";
import Anthropic from "@anthropic-ai/sdk";
import { createRole, buildSystemPrompt, type AgentRole } from "../lib/cli-agent-roles";

export const MAX_TURNS = 6;
export const MAX_RETRIES = 1;

export interface Turn {
  role: "user" | "assistant";
  content: string;
}

export interface StreamResult {
  text: string;
  interrupted: boolean;
}

interface TextDeltaEvent {
  type: "content_block_delta";
  delta: { type: "text_delta"; text: string };
}

function isTextDeltaEvent(event: unknown): event is TextDeltaEvent {
  const e = event as { type?: unknown; delta?: { type?: unknown } };
  return e?.type === "content_block_delta" && e?.delta?.type === "text_delta";
}

interface ApiError {
  status?: number;
  message?: string;
}

function toApiError(err: unknown): ApiError {
  if (typeof err === "object" && err !== null) {
    const e = err as { status?: unknown; message?: unknown };
    return {
      status: typeof e.status === "number" ? e.status : undefined,
      message: typeof e.message === "string" ? e.message : String(err),
    };
  }
  return { message: String(err) };
}

function loadEnvFile(cwd: string) {
  const envPath = path.join(cwd, ".env.local");
  if (!fs.existsSync(envPath)) return;
  const text = fs.readFileSync(envPath, "utf-8");
  for (const line of text.split("\n")) {
    const match = line.match(/^([A-Z_][A-Z0-9_]*)=(.*)$/);
    if (match && !process.env[match[1]]) {
      process.env[match[1]] = match[2].trim().replace(/^["']|["']$/g, "");
    }
  }
}

// Watches stdin for a single interrupt keypress without blocking concurrent
// stdout writes. Raw mode changes how stdin bytes are read/echoed; it does
// not block stdout, so streaming text and keypress detection run
// concurrently. Echo is disabled so the interrupt key doesn't visually
// interleave with the streamed output (verified empirically: the Anthropic
// SDK silently swallows AbortError -- see abortableSleep/streamTurn below --
// so detecting the interrupt has to happen via this out-of-band listener,
// not via catching an exception from the stream itself).
function watchForInterrupt(onInterrupt: () => void): () => void {
  if (!process.stdin.isTTY) return () => {};
  process.stdin.setRawMode(true);
  process.stdin.resume();
  process.stdin.setEncoding("utf8");
  const handler = (key: string) => {
    if (key === "i" || key === "I") {
      onInterrupt();
    }
    if (key === "") {
      process.stdout.write("\n");
      process.exit(0);
    }
  };
  process.stdin.on("data", handler);
  return () => {
    process.stdin.removeListener("data", handler);
    if (process.stdin.isTTY) process.stdin.setRawMode(false);
    process.stdin.pause();
  };
}

// A sleep that can be cancelled by the same AbortSignal driving the API
// call, so an interrupt fired during a retry backoff cancels the wait too,
// not just a future request. Without this, hitting "i" during the pause
// after a 429 would do nothing until the next API call started.
export function abortableSleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException("Aborted", "AbortError"));
      return;
    }
    const timer = setTimeout(resolve, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException("Aborted", "AbortError"));
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

export function isRetryableStatus(status: number | undefined): boolean {
  return status === 429 || status === 529;
}

export function shouldStopAtTurnCap(turnCount: number, maxTurns: number = MAX_TURNS): boolean {
  return turnCount >= maxTurns;
}

export async function streamTurn(
  client: Anthropic,
  role: AgentRole,
  history: Turn[],
  controller: AbortController
): Promise<StreamResult> {
  // Explicit flag, not exception handling: the Anthropic SDK is known to
  // (and was verified locally to) silently swallow AbortError -- an
  // aborted stream's for-await loop completes normally instead of
  // throwing, so this flag is the only reliable signal that an interrupt
  // happened.
  let interrupted = false;
  const stopWatching = watchForInterrupt(() => {
    interrupted = true;
    controller.abort();
  });

  let fullText = "";
  try {
    const stream = await client.messages.create(
      {
        model: "claude-sonnet-4-6",
        max_tokens: 500,
        system: buildSystemPrompt(role),
        messages: history.map((t) => ({ role: t.role, content: t.content })),
        stream: true,
      },
      { signal: controller.signal }
    );

    process.stdout.write(`\n[${role.name}] `);
    for await (const event of stream as AsyncIterable<unknown>) {
      if (isTextDeltaEvent(event)) {
        process.stdout.write(event.delta.text);
        fullText += event.delta.text;
      }
    }
    process.stdout.write("\n");
  } finally {
    stopWatching();
  }

  return { text: fullText, interrupted };
}

export async function callWithRetry(
  client: Anthropic,
  role: AgentRole,
  history: Turn[],
  controller: AbortController,
  maxRetries: number = MAX_RETRIES
): Promise<StreamResult> {
  let attempt = 0;
  while (true) {
    try {
      return await streamTurn(client, role, history, controller);
    } catch (err) {
      const { status, message } = toApiError(err);
      if (isRetryableStatus(status) && attempt < maxRetries) {
        attempt++;
        console.log(`\n[retrying ${role.name} after ${status} error, attempt ${attempt}/${maxRetries}]`);
        try {
          await abortableSleep(1000 * attempt, controller.signal);
        } catch {
          console.log("\n[interrupted during retry backoff]");
          return { text: "", interrupted: true };
        }
        continue;
      }
      console.log(`\n[ERROR] ${role.name} failed: ${message}`);
      throw err;
    }
  }
}

function promptForRedirect(): Promise<string> {
  return new Promise((resolve) => {
    if (process.stdin.isTTY) process.stdin.setRawMode(false);
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question("\n[interrupted] Type your redirect: ", (answer) => {
      rl.close();
      resolve(answer);
    });
  });
}

export async function runHandoff(
  client: Anthropic,
  roleA: AgentRole,
  roleB: AgentRole,
  task: string,
  opts: { maxTurns?: number; promptRedirect?: () => Promise<string> } = {}
): Promise<void> {
  const maxTurns = opts.maxTurns ?? MAX_TURNS;
  const getRedirect = opts.promptRedirect ?? promptForRedirect;

  const historyA: Turn[] = [{ role: "user", content: task }];
  const historyB: Turn[] = [];

  console.log(`\n=== Handoff: ${roleA.name} <-> ${roleB.name} ===`);
  console.log(`Task: ${task}`);
  console.log(`(Press "i" to interrupt the current agent and redirect it. Turn cap: ${maxTurns})`);

  let turnCount = 0;
  let current: "A" | "B" = "A";

  while (turnCount < maxTurns) {
    turnCount++;
    const role = current === "A" ? roleA : roleB;
    const history = current === "A" ? historyA : historyB;

    if (current === "B" && historyB.length === 0) {
      historyB.push({
        role: "user",
        content: `Original task: ${task}\n\n${roleA.name} says: ${historyA[historyA.length - 1].content}`,
      });
    }

    const controller = new AbortController();
    let result = await callWithRetry(client, role, history, controller);

    if (result.interrupted) {
      const redirect = await getRedirect();
      // Splice: keep partial output as visible history (not discarded),
      // then append the founder's redirect as the next turn before
      // reissuing -- matches the "explicit acknowledgment" behavior
      // decided in the design doc.
      history.push({ role: "assistant", content: result.text || "(interrupted before producing output)" });
      history.push({ role: "user", content: `[Founder interrupted and redirected]: ${redirect}` });
      console.log(`[${role.name} acknowledging redirect...]`);
      const controller2 = new AbortController();
      result = await callWithRetry(client, role, history, controller2);
    }

    history.push({ role: "assistant", content: result.text });

    if (shouldStopAtTurnCap(turnCount, maxTurns)) {
      console.log(`\n[handoff paused: turn limit (${maxTurns}) reached]`);
      break;
    }

    // Relay this turn's output to the other agent so the next turn responds
    // to it -- this is what makes it a handoff, not two parallel monologues.
    const otherHistory = current === "A" ? historyB : historyA;
    const speakerName = role.name;
    otherHistory.push({ role: "user", content: `${speakerName} says: ${result.text}` });

    current = current === "A" ? "B" : "A";
  }

  console.log("\n=== Handoff complete ===");
}

async function main() {
  loadEnvFile(process.cwd());
  const [, , taskArg, roleAName, roleADesc, roleBName, roleBDesc] = process.argv;
  if (!taskArg || !roleAName || !roleADesc || !roleBName || !roleBDesc) {
    console.error(
      'Usage: npx tsx scripts/handoff-cli.ts "<task>" "<roleA name>" "<roleA description>" "<roleB name>" "<roleB description>"'
    );
    process.exit(1);
  }
  const roleA = createRole(roleAName, roleADesc);
  const roleB = createRole(roleBName, roleBDesc);
  const client = new Anthropic();
  await runHandoff(client, roleA, roleB, taskArg);
  process.exit(0);
}

const isMainModule = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMainModule) {
  main().catch((e) => {
    console.error("FATAL:", e);
    process.exit(1);
  });
}
