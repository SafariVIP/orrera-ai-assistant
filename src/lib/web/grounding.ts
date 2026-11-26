import "server-only";

import type { Content, Interactions, Part } from "@google/genai";
import { AppError } from "@/lib/api/errors";
import { getGenAI } from "@/lib/ai/client";
import { buildProviderSystemInstruction } from "@/lib/ai/instructions";
import type { WebSource } from "./types";
import { citationText, sourcesFromCitations } from "./annotations";

export type GroundedAnswer = {
  text: string;
  sources: WebSource[];
  queries: string[];
  suggestionsHtml?: string;
};

type InteractionRequestOptions = NonNullable<Parameters<ReturnType<typeof getGenAI>["interactions"]["create"]>[1]> & {
  fetchOptions?: Pick<RequestInit, "signal">;
};

function interactionOptions(signal: AbortSignal, timeoutMs: number): InteractionRequestOptions {
  // The SDK runtime forwards fetchOptions to its HTTP request. Its current
  // Interactions type only exposes timeout_ms, so retain this typed extension.
  return { timeout_ms: timeoutMs, fetchOptions: { signal } };
}

function interactionContent(part: Part): Interactions.Content[] {
  if (typeof part.text === "string") return [{ type: "text", text: part.text }];

  const mimeType = part.inlineData?.mimeType ?? part.fileData?.mimeType;
  const data = part.inlineData?.data;
  const uri = part.fileData?.fileUri;
  if (!mimeType || (!data && !uri)) return [];
  const type = mimeType.startsWith("image/") ? "image"
    : mimeType.startsWith("audio/") ? "audio"
      : mimeType.startsWith("video/") ? "video" : "document";
  const block = {
    type,
    mime_type: mimeType,
    ...(data ? { data } : {}),
    ...(uri ? { uri } : {}),
  };
  return [block as Interactions.Content];
}

function interactionInput(contents: string | Content[]): Interactions.Step[] {
  const messages = typeof contents === "string"
    ? [{ role: "user", parts: [{ text: contents }] } as Content]
    : contents;
  return messages.map((message) => ({
    type: message.role === "model" ? "model_output" : "user_input",
    content: (message.parts ?? []).flatMap(interactionContent),
  } as Interactions.Step));
}

function finalOutput(response: Interactions.Interaction) {
  const modelOutput = [...(response.steps ?? [])].reverse().find((step) => step.type === "model_output");
  if (!modelOutput || modelOutput.type !== "model_output") {
    return { text: response.output_text?.trim() ?? "", citations: [] as Interactions.URLCitation[] };
  }

  let text = "";
  const citations: Interactions.URLCitation[] = [];
  for (const block of modelOutput.content ?? []) {
    if (block.type !== "text") continue;
    const separator = text ? "\n" : "";
    const offset = Buffer.byteLength(text + separator, "utf8");
    text += separator + block.text;
    for (const annotation of block.annotations ?? []) {
      if (annotation.type === "url_citation") {
        citations.push({
          ...annotation,
          ...(typeof annotation.start_index === "number" ? { start_index: annotation.start_index + offset } : {}),
          ...(typeof annotation.end_index === "number" ? { end_index: annotation.end_index + offset } : {}),
        });
      }
    }
  }
  return { text: text.trim() || response.output_text?.trim() || "", citations };
}

export async function googleSearchAnswer(input: {
  model: string;
  contents: string | Content[];
  systemInstruction?: string;
  signal: AbortSignal;
  minimumSources?: number;
}): Promise<GroundedAnswer> {
  const messages = interactionInput(input.contents);
  const last = messages.at(-1);
  if (last && (last.type === "user_input" || last.type === "model_output")) {
    last.content = [...(last.content ?? []), {
      type: "text",
      text: "Use Google Search for the user's question. Search for current, reliable sources and ground factual claims in the returned results. Do not write URLs, source lists, or citation markers yourself.",
    }];
  }
  const response = await getGenAI().interactions.create({
    model: input.model,
    input: messages,
    store: false,
    system_instruction: `${buildProviderSystemInstruction(input.systemInstruction, { webSearch: true })}\n\nUse Google Search for current or externally verifiable claims. Do not write URLs, source lists, or citation markers yourself; the application will add citations only from URL citations returned with this response. If sources conflict, describe the disagreement and its limits.`,
    tools: [{ type: "google_search" }],
  }, interactionOptions(input.signal, 115_000));

  const output = finalOutput(response);
  if (!output.text) throw new Error("The search response was empty.");
  const sources = sourcesFromCitations(output.citations);
  const queries = [...new Set((response.steps ?? []).flatMap((step) =>
    step.type === "google_search_call" ? step.arguments.queries ?? [] : []
  ).filter((query) => Boolean(query?.trim())))].slice(0, 10);
  if (queries.length === 0 || sources.length < (input.minimumSources ?? 1)) {
    throw new AppError("AI_UNAVAILABLE", "Google Search did not return enough source-backed results for this question. Please retry or narrow your question.");
  }
  const suggestionsHtml = (response.steps ?? [])
    .filter((step): step is Interactions.GoogleSearchResultStep => step.type === "google_search_result")
    .flatMap((step) => step.result.map((result) => result.search_suggestions).filter((html): html is string => typeof html === "string"))
    .find((html) => html.length > 0 && html.length <= 40_000);

  return {
    text: citationText(output.text, output.citations, sources),
    sources,
    queries,
    ...(suggestionsHtml ? { suggestionsHtml } : {}),
  };
}

export { interactionOptions };
