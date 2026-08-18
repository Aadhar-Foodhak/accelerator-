import { describe, it, expect, vi } from "vitest";
import type Anthropic from "@anthropic-ai/sdk";
import {
  isRetryableStatus,
  shouldStopAtTurnCap,
  abortableSleep,
  callWithRetry,
  streamTurn,
  MAX_TURNS,
} from "./handoff-cli";
import { createRole } from "../lib/cli-agent-roles";

function withStatus(message: string, status: number): Error {
  const err = new Error(message) as Error & { status: number };
  err.status = status;
  return err;
}

describe("isRetryableStatus", () => {
  it("treats 429 (rate limit) as retryable", () => {
    expect(isRetryableStatus(429)).toBe(true);
  });
  it("treats 529 (overloaded) as retryable", () => {
    expect(isRetryableStatus(529)).toBe(true);
  });
  it("treats 500 as not retryable", () => {
    expect(isRetryableStatus(500)).toBe(false);
  });
  it("treats undefined as not retryable", () => {
    expect(isRetryableStatus(undefined)).toBe(false);
  });
});

describe("shouldStopAtTurnCap", () => {
  it("does not stop before the cap", () => {
    expect(shouldStopAtTurnCap(1, 6)).toBe(false);
    expect(shouldStopAtTurnCap(5, 6)).toBe(false);
  });
  it("stops at exactly the cap", () => {
    expect(shouldStopAtTurnCap(6, 6)).toBe(true);
  });
  it("stops past the cap", () => {
    expect(shouldStopAtTurnCap(7, 6)).toBe(true);
  });
  it("defaults to the module MAX_TURNS constant", () => {
    expect(shouldStopAtTurnCap(MAX_TURNS)).toBe(true);
    expect(shouldStopAtTurnCap(MAX_TURNS - 1)).toBe(false);
  });
});

describe("abortableSleep", () => {
  it("resolves normally if never aborted", async () => {
    const controller = new AbortController();
    await expect(abortableSleep(10, controller.signal)).resolves.toBeUndefined();
  });

  it("rejects immediately if the signal is already aborted", async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(abortableSleep(1000, controller.signal)).rejects.toThrow();
  });

  it("rejects if aborted during the wait (e.g. interrupt during retry backoff)", async () => {
    const controller = new AbortController();
    const sleepPromise = abortableSleep(1000, controller.signal);
    setTimeout(() => controller.abort(), 10);
    await expect(sleepPromise).rejects.toThrow();
  });
});

// Builds a fake Anthropic-SDK-shaped async-iterable stream from plain text.
function fakeStream(text: string) {
  return {
    [Symbol.asyncIterator]: async function* () {
      for (const char of text) {
        yield { type: "content_block_delta", delta: { type: "text_delta", text: char } };
      }
    },
  };
}

function fakeClient(createImpl: (...args: unknown[]) => unknown): Anthropic {
  return { messages: { create: vi.fn(createImpl) } } as unknown as Anthropic;
}

describe("streamTurn", () => {
  it("streams the full text and reports not interrupted on normal completion", async () => {
    const client = fakeClient(async () => fakeStream("hello"));
    const role = createRole("Strategy", "positioning");
    const controller = new AbortController();
    const result = await streamTurn(client, role, [{ role: "user", content: "hi" }], controller);
    expect(result.text).toBe("hello");
    expect(result.interrupted).toBe(false);
  });
});

describe("callWithRetry", () => {
  it("returns the result immediately on success, no retry", async () => {
    const client = fakeClient(async () => fakeStream("ok"));
    const role = createRole("Cost", "budget");
    const controller = new AbortController();
    const result = await callWithRetry(client, role, [{ role: "user", content: "task" }], controller);
    expect(result.text).toBe("ok");
    expect(client.messages.create).toHaveBeenCalledTimes(1);
  });

  it("retries once on a 429 then succeeds", async () => {
    let call = 0;
    const client = fakeClient(async () => {
      call++;
      if (call === 1) {
        throw withStatus("rate limited", 429);
      }
      return fakeStream("recovered");
    });
    const role = createRole("Cost", "budget");
    const controller = new AbortController();
    const result = await callWithRetry(client, role, [{ role: "user", content: "task" }], controller, 1);
    expect(result.text).toBe("recovered");
    expect(client.messages.create).toHaveBeenCalledTimes(2);
  });

  it("does not retry a non-retryable error (e.g. 500) and throws immediately", async () => {
    const client = fakeClient(async () => {
      throw withStatus("server error", 500);
    });
    const role = createRole("Cost", "budget");
    const controller = new AbortController();
    await expect(
      callWithRetry(client, role, [{ role: "user", content: "task" }], controller, 1)
    ).rejects.toThrow("server error");
    expect(client.messages.create).toHaveBeenCalledTimes(1);
  });

  it("throws after exhausting retries on repeated 429s", async () => {
    const client = fakeClient(async () => {
      throw withStatus("still rate limited", 429);
    });
    const role = createRole("Cost", "budget");
    const controller = new AbortController();
    await expect(
      callWithRetry(client, role, [{ role: "user", content: "task" }], controller, 1)
    ).rejects.toThrow("still rate limited");
    // 1 initial attempt + 1 retry = 2 calls
    expect(client.messages.create).toHaveBeenCalledTimes(2);
  });
});
