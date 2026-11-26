import "server-only";

import type { Content, Part } from "@google/genai";
import { getGenAI } from "@/lib/ai/client";
import { buildProviderSystemInstruction } from "@/lib/ai/instructions";
import { serverEnv } from "@/lib/env/server";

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
 * Starts with the selected primary model (and any additional Gemini models in
 * order), then tries configured text providers. This lets callers survive a
 * single model or provider being busy or over quota.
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
    for (const model of geminiModels) {
      try {
        const stream = await getGenAI().models.generateContentStream({
          model,
          contents: toGeminiContents(input.messages),
          config: { systemInstruction: buildProviderSystemInstruction(input.systemInstruction), abortSignal: input.signal },
        });
        return await preflightStream(stream);
      } catch (error) {
        if (input.signal.aborted) throw error;
        failures.push({ provider: `Gemini (${model})`, error });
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
        const stream = await openAICompatibleStream({ ...attempt, apiKey: attempt.key, messages, signal: input.signal });
        return await preflightStream(stream);
      } catch (error) {
        if (input.signal.aborted) throw error;
        failures.push({ provider: attempt.name, error });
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
