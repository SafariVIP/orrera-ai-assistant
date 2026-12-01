import "server-only";

import type { Content, Part } from "@google/genai";
import { getGenAI } from "@/lib/ai/client";
import { buildProviderSystemInstruction } from "@/lib/ai/instructions";
import { serverEnv } from "@/lib/env/server";
import { logger } from "@/lib/logger";

export type ProviderMessage = { role: "user" | "model"; content: string; fileParts?: Part[] };
export type ProviderChunk = { text?: string; usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number } };
type OpenAIMessage = { role: "system" | "user" | "assistant"; content: string };
type FallbackName = "Groq" | "OpenRouter" | "OpenCode";

function toGeminiContents(messages: ProviderMessage[]): Content[] {
  return messages.map((message) => ({
    role: message.role,
    parts: [...(message.content ? [{ text: message.content }] : []), ...(message.fileParts ?? [])],
  }));
}

function toTextMessages(messages: ProviderMessage[], systemInstruction?: string): OpenAIMessage[] {
  const result: OpenAIMessage[] = [];
  const system = buildProviderSystemInstruction(systemInstruction);
  if (system) result.push({ role: "system", content: system });
  for (const message of messages) {
    if (message.fileParts?.length) continue;
    if (message.content) result.push({ role: message.role === "model" ? "assistant" : "user", content: message.content });
  }
  return result;
}

function statusError(status: number, detail?: string): Error & { status: number } {
  const error = new Error(detail || `Provider returned HTTP ${status}.`) as Error & { status: number };
  error.status = status;
  return error;
}

async function* readOpenAIStream(response: Response): AsyncIterable<ProviderChunk> {
  if (!response.body) throw statusError(502, "Provider returned no response stream.");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let pending = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      pending += decoder.decode(value, { stream: !done });
      const lines = pending.split(/\r?\n/);
      pending = lines.pop() ?? "";
      for (const line of lines) {
        if (!line.startsWith("data:")) continue;
        const payload = line.slice(5).trim();
        if (!payload || payload === "[DONE]") continue;
        let parsed: { choices?: Array<{ delta?: { content?: string | Array<{ text?: string }> } }>; usage?: { prompt_tokens?: number; completion_tokens?: number }; error?: { message?: string } };
        try { parsed = JSON.parse(payload) as typeof parsed; } catch { continue; }
        if (parsed.error) throw statusError(502, parsed.error.message);
        const content = parsed.choices?.[0]?.delta?.content;
        const text = typeof content === "string" ? content : Array.isArray(content) ? content.map((part) => part.text ?? "").join("") : "";
        const usage = parsed.usage;
        yield {
          ...(text ? { text } : {}),
          ...(usage ? { usageMetadata: { promptTokenCount: usage.prompt_tokens, candidatesTokenCount: usage.completion_tokens } } : {}),
        };
      }
      if (done) break;
    }
  } finally {
    reader.releaseLock();
  }
}

async function openAICompatibleStream(input: {
  endpoint: string;
  apiKey: string;
  model: string;
  messages: OpenAIMessage[];
  signal: AbortSignal;
}): Promise<AsyncIterable<ProviderChunk>> {
  const response = await fetch(input.endpoint, {
    method: "POST",
    headers: { authorization: `Bearer ${input.apiKey}`, "content-type": "application/json" },
    body: JSON.stringify({ model: input.model, messages: input.messages, stream: true }),
    signal: input.signal,
  });
  if (!response.ok) {
    const details = await response.text().catch(() => "");
    throw statusError(response.status, details.slice(0, 500));
  }
  return readOpenAIStream(response);
}

async function preflightStream(stream: AsyncIterable<ProviderChunk>): Promise<AsyncIterable<ProviderChunk>> {
  const iterator = stream[Symbol.asyncIterator]();
  const buffered: ProviderChunk[] = [];
  for (let index = 0; index < 20; index++) {
    const next = await iterator.next();
    if (next.done) break;
    buffered.push(next.value);
    if (typeof next.value.text === "string" && next.value.text.length > 0) break;
  }
  return {
    async *[Symbol.asyncIterator]() {
      yield* buffered;
      while (true) {
        const next = await iterator.next();
        if (next.done) return;
        yield next.value;
      }
    },
  };
}

/** Collects a provider stream into plain text for non-streaming callers such as Deep Research. */
export async function collectProviderText(stream: AsyncIterable<ProviderChunk>): Promise<string> {
  let text = "";
  for await (const chunk of stream) {
    if (typeof chunk.text === "string") text += chunk.text;
  }
  return text;
}

/**
 * How long one provider attempt may take to produce its first text before the
 * next model/provider is tried. Without this a stalled call used to consume the
 * whole 50 s stream budget and the user saw nothing.
 */
export const FIRST_TOKEN_TIMEOUT_MS = 8_000;
/** Pause before the single retry of a transient (5xx) Gemini failure. */
const TRANSIENT_RETRY_BASE_MS = 350;
/** Messages at or under this length (and without files) skip hidden "thinking". */
const SHORT_PROMPT_CHARS = 280;

function errorStatus(error: unknown): number | undefined {
  if (typeof error !== "object" || error === null) return undefined;
  const status = (error as { status?: unknown }).status;
  return typeof status === "number" ? status : undefined;
}

/** 500/502/503/504 are usually momentary overload; 429 is quota, so it moves on instead of retrying. */
function isTransient(error: unknown): boolean {
  const status = errorStatus(error);
  return status === 500 || status === 502 || status === 503 || status === 504;
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve();
    const timer = setTimeout(done, ms);
    function done() {
      clearTimeout(timer);
      signal.removeEventListener("abort", done);
      resolve();
    }
    signal.addEventListener("abort", done, { once: true });
  });
}

/**
 * Thinking budget for a Gemini call. Flash-class models reason silently before
 * the first word by default, which makes a plain "hello" take seconds. Short,
 * file-free prompts turn thinking off; GEMINI_THINKING_BUDGET overrides it
 * (-1 = model default, 0 = off, N = token budget).
 */
function thinkingBudgetFor(messages: ProviderMessage[], override?: number): number | undefined {
  if (override !== undefined) return override === -1 ? undefined : override;
  if (messages.some((message) => message.fileParts?.length)) return undefined;
  const last = [...messages].reverse().find((message) => message.role === "user");
  const total = messages.reduce((sum, message) => sum + message.content.length, 0);
  return last && last.content.length <= SHORT_PROMPT_CHARS && total <= SHORT_PROMPT_CHARS * 6 ? 0 : undefined;
}

/** Records a failed attempt and logs which provider failed and why (status only, never provider text). */
function recordFailure(failures: Array<{ provider: string; error: unknown }>, provider: string, error: unknown) {
  failures.push({ provider, error });
  logger.warn("ai_provider_attempt_failed", {
    provider,
    status: errorStatus(error) ?? null,
    errorName: error instanceof Error ? error.name : "unknown",
  });
}

/**
 * Runs one provider attempt with its own first-token deadline. The attempt's
 * signal stays linked to the request signal for the life of the stream.
 */
async function runAttempt(
  parent: AbortSignal,
  start: (signal: AbortSignal) => Promise<AsyncIterable<ProviderChunk>>,
): Promise<AsyncIterable<ProviderChunk>> {
  const local = new AbortController();
  const onParentAbort = () => local.abort(parent.reason);
  parent.addEventListener("abort", onParentAbort, { once: true });
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    local.abort();
  }, FIRST_TOKEN_TIMEOUT_MS);
  try {
    return await preflightStream(await start(local.signal));
  } catch (error) {
    parent.removeEventListener("abort", onParentAbort);
    if (timedOut && !parent.aborted) throw statusError(408, "The provider did not respond in time.");
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Starts with the selected primary model (and any additional Gemini models in
 * order), then tries configured text providers. This lets callers survive a
 * single model or provider being busy, slow or over quota.
 */
export async function generateWithProviderFallback(input: {
  model: string;
  models?: readonly string[];
  messages: ProviderMessage[];
  systemInstruction?: string;
  signal: AbortSignal;
}): Promise<AsyncIterable<ProviderChunk>> {
  const env = serverEnv();
  const failures: Array<{ provider: string; error: unknown }> = [];
  const supportsTextFallback = input.messages.every((message) => !message.fileParts?.length);
  const geminiModels = [...new Set(input.models?.length ? input.models : [input.model])];

  if (env.GEMINI_API_KEY) {
    const contents = toGeminiContents(input.messages);
    const systemInstruction = buildProviderSystemInstruction(input.systemInstruction);
    for (const model of geminiModels) {
      let thinkingBudget = thinkingBudgetFor(input.messages, env.GEMINI_THINKING_BUDGET);
      let retriedTransient = false;
      for (;;) {
        try {
          return await runAttempt(input.signal, (signal) => getGenAI().models.generateContentStream({
            model,
            contents,
            config: {
              systemInstruction,
              abortSignal: signal,
              ...(thinkingBudget !== undefined ? { thinkingConfig: { thinkingBudget } } : {}),
            },
          }));
        } catch (error) {
          if (input.signal.aborted) throw error;
          // Some models reject a thinking budget; repeat once without it.
          if (errorStatus(error) === 400 && thinkingBudget !== undefined) {
            thinkingBudget = undefined;
            continue;
          }
          if (isTransient(error) && !retriedTransient) {
            retriedTransient = true;
            await sleep(TRANSIENT_RETRY_BASE_MS + Math.random() * 450, input.signal);
            if (input.signal.aborted) throw error;
            continue;
          }
          recordFailure(failures, `Gemini (${model})`, error);
          break;
        }
      }
    }
  }

  if (supportsTextFallback) {
    const messages = toTextMessages(input.messages, input.systemInstruction);
    const attempts: Array<{ name: FallbackName; key?: string; model: string; endpoint: string }> = [
      { name: "Groq", key: env.GROQ_API_KEY, model: env.GROQ_CHAT_MODEL, endpoint: "https://api.groq.com/openai/v1/chat/completions" },
      { name: "OpenRouter", key: env.OPENROUTER_API_KEY, model: env.OPENROUTER_CHAT_MODEL, endpoint: "https://openrouter.ai/api/v1/chat/completions" },
      { name: "OpenCode", key: env.OPENCODE_API_KEY, model: env.OPENCODE_CHAT_MODEL, endpoint: "https://opencode.ai/inference/openai/v1/chat/completions" },
    ];
    for (const attempt of attempts) {
      if (!attempt.key) continue;
      try {
        return await runAttempt(input.signal, (signal) => openAICompatibleStream({ ...attempt, apiKey: attempt.key as string, messages, signal }));
      } catch (error) {
        if (input.signal.aborted) throw error;
        recordFailure(failures, attempt.name, error);
      }
    }
  }

  for (const failure of failures) {
    const record = typeof failure.error === "object" && failure.error !== null ? failure.error as { status?: number } : undefined;
    if (record?.status !== undefined && record.status < 500 && record.status !== 408 && record.status !== 429) continue;
    throw failure.error;
  }
  if (failures.length) throw failures.at(-1)?.error;
  throw new Error("No AI provider is configured for this request.");
}
