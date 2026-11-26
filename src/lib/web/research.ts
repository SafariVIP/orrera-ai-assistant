import "server-only";

import { z } from "zod";
import { toAppError } from "@/lib/ai/errors";
import { resolveModelCandidates } from "@/lib/ai/models";
import { collectProviderText, generateWithProviderFallback } from "@/lib/ai/provider-fallback";
import { AppError } from "@/lib/api/errors";
import { logger } from "@/lib/logger";
import { googleSearchAnswer, type GroundedAnswer } from "./grounding";
import type { ResearchEvent, ResearchPlan } from "./research-events";

const planSchema = z.object({
  approach: z.string().trim().min(1).max(800),
  steps: z.array(z.string().trim().min(1).max(220)),
  queries: z.array(z.string().trim().min(3).max(220)),
});

function parsePlan(text: string | undefined): ResearchPlan {
  const cleaned = (text ?? "").trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  let value: unknown;
  try {
    value = JSON.parse(cleaned);
  } catch {
    // Fallback providers sometimes wrap JSON in prose; extract the first object.
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    try {
      value = start >= 0 && end > start ? JSON.parse(cleaned.slice(start, end + 1)) : undefined;
    } catch {
      value = undefined;
    }
  }
  const parsed = planSchema.safeParse(value);
  if (!parsed.success) throw new AppError("AI_UNAVAILABLE", "Orrera could not create a usable research plan. Please retry with a clearer objective.");
  const steps = parsed.data.steps.slice(0, 6);
  const queries = parsed.data.queries.slice(0, 4);
  if (steps.length < 3 || queries.length < 2) throw new AppError("AI_UNAVAILABLE", "Orrera returned an incomplete research plan. Please retry.");
  return { approach: parsed.data.approach, steps, queries };
}

function createPlanPrompt(objective: string) {
  return `Create a concise research plan for this objective. Return JSON only with exactly these fields: approach (string), steps (3 to 6 short strings), queries (2 to 4 specific web search queries). Do not answer the research question, do not include facts or URLs, and do not invent sources. Prefer authoritative primary sources where appropriate.\n\nResearch objective:\n${JSON.stringify(objective)}`;
}

function createReportPrompt(objective: string, plan: ResearchPlan) {
  const queryList = plan.queries.map((query, index) => `${index + 1}. ${query}`).join("\n");
  return `Prepare a deep research report for the user's objective. Use Google Search now. Treat these queries as the required search plan and search across multiple independent, reliable sources; prefer primary sources and official data when available.\n\nObjective: ${objective}\n\nResearch approach: ${plan.approach}\nPlan:\n${plan.steps.map((step) => `- ${step}`).join("\n")}\n\nSearch queries:\n${queryList}\n\nWrite a clear Markdown report with these sections: # Executive summary, ## Detailed findings, ## Comparison of claims, ## Information gaps and uncertainty, and ## Conclusion. Use a comparison table when sources make materially different claims or cover comparable options. Explain which sources support important claims; the application will attach citations only from the provider's returned grounding metadata, so do not invent citation markers or URLs. If the evidence is incomplete or sources disagree, say so plainly. Do not invent publication dates: distinguish publication dates explicitly identified by sources from this request's retrieval date. Do not present model knowledge as a search result.`;
}

function createFallbackReportPrompt(objective: string, plan: ResearchPlan) {
  const queryList = plan.queries.map((query, index) => `${index + 1}. ${query}`).join("\n");
  return `Live web search is temporarily unavailable, so write a best-effort research report from the model's general knowledge for the objective below. Do not claim that you searched the web, do not invent URLs, citations, or publication dates, and state clearly in the report that live sources could not be retrieved so its claims are unverified.\n\nObjective: ${objective}\n\nResearch approach: ${plan.approach}\nPlan:\n${plan.steps.map((step) => `- ${step}`).join("\n")}\n\nIntended search queries:\n${queryList}\n\nWrite a clear Markdown report with these sections: # Executive summary, ## Detailed findings, ## Comparison of claims, ## Information gaps and uncertainty, and ## Conclusion.`;
}

const RETRYABLE_STATUS = new Set([400, 404, 408, 429, 500, 502, 503, 504]);

/** True when a model failure may succeed on another model or provider. */
function isRetryable(error: unknown): boolean {
  if (error instanceof DOMException) return error.name === "TimeoutError";
  const record = typeof error === "object" && error !== null ? error as { status?: unknown; name?: unknown } : undefined;
  if (record?.name === "AbortError") return false;
  if (typeof record?.status === "number") return RETRYABLE_STATUS.has(record.status) || record.status >= 500;
  return true;
}

async function createPlan(objective: string, models: string[], signal: AbortSignal): Promise<ResearchPlan> {
  const text = await collectProviderText(await generateWithProviderFallback({
    model: models[0] ?? "",
    models,
    messages: [{ role: "user", content: createPlanPrompt(objective) }],
    signal,
  }));
  return parsePlan(text);
}

async function createReport(objective: string, plan: ResearchPlan, models: string[], signal: AbortSignal): Promise<GroundedAnswer> {
  for (let index = 0; index < models.length; index++) {
    const model = models[index];
    if (!model) break;
    try {
      return await googleSearchAnswer({
        model,
        contents: createReportPrompt(objective, plan),
        signal,
        minimumSources: 2,
      });
    } catch (error) {
      if (signal.aborted) throw error;
      if (!isRetryable(error)) throw error;
      const status = typeof error === "object" && error !== null && typeof (error as { status?: unknown }).status === "number"
        ? (error as { status: number }).status
        : null;
      logger.warn("deep_research_search_model_fallback", { model, nextModel: models[index + 1] ?? null, status });
    }
  }

  logger.warn("deep_research_grounding_unavailable_fallback", { models: models.join(",") });
  const text = await collectProviderText(await generateWithProviderFallback({
    model: models[0] ?? "",
    models,
    messages: [{ role: "user", content: createFallbackReportPrompt(objective, plan) }],
    signal,
  }));
  if (!text.trim()) throw new AppError("AI_UNAVAILABLE", "The AI service returned an empty research report. Please try again.");
  return { text: text.trim(), sources: [], queries: plan.queries };
}

export function streamResearch(input: { model: string; objective: string; requestId: string; signal: AbortSignal }): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  const localAbort = new AbortController();
  const timeoutAbort = new AbortController();
  const signal = AbortSignal.any([input.signal, localAbort.signal, timeoutAbort.signal]);
  const timeoutId = setTimeout(() => timeoutAbort.abort(new DOMException("Research timed out.", "TimeoutError")), 230_000);
  const models = resolveModelCandidates(input.model);
  let cancelled = false;
  const send = (controller: ReadableStreamDefaultController<Uint8Array>, event: ResearchEvent) => {
    if (!cancelled && !input.signal.aborted) controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
  };
  return new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        send(controller, { type: "progress", stage: "understand", detail: "Research objective received." });
        send(controller, { type: "progress", stage: "plan", detail: "Building a focused plan and query set." });
        const plan = await createPlan(input.objective, models, signal);
        if (cancelled || input.signal.aborted) return;
        send(controller, { type: "plan", plan });
        send(controller, { type: "progress", stage: "queries", detail: `${plan.queries.length} focused search queries prepared.` });
        send(controller, { type: "progress", stage: "search", detail: "Orrera is searching the web and gathering source-backed findings." });
        send(controller, { type: "progress", stage: "analyze", detail: "The search-enabled model is reviewing the retrieved evidence." });
        const grounded = await createReport(input.objective, plan, models, signal);
        if (cancelled || input.signal.aborted) return;
        if (timeoutAbort.signal.aborted) throw timeoutAbort.signal.reason;
        send(controller, { type: "progress", stage: "compare", detail: "The report compares claims where the retrieved sources differ." });
        send(controller, { type: "progress", stage: "gaps", detail: "Uncertainty and information gaps are called out in the report." });
        send(controller, { type: "progress", stage: "report", detail: "Structured report complete." });
        send(controller, {
          type: "result",
          report: grounded.text,
          sources: grounded.sources,
          queries: grounded.queries,
          retrievedAt: new Date().toISOString(),
          ...(grounded.suggestionsHtml ? { suggestionsHtml: grounded.suggestionsHtml } : {}),
        });
      } catch (error) {
        if (!cancelled && !input.signal.aborted) {
          const mapped = error instanceof DOMException && error.name === "TimeoutError"
            ? { code: "AI_TIMEOUT", message: "Research took too long. Try a narrower objective and run it again." }
            : toAppError(error);
          logger.error("deep_research_failed", { requestId: input.requestId, model: input.model, code: mapped.code });
          send(controller, { type: "error", code: mapped.code, message: mapped.message });
        }
      } finally {
        clearTimeout(timeoutId);
        if (!cancelled) controller.close();
      }
    },
    cancel(reason) {
      cancelled = true;
      clearTimeout(timeoutId);
      localAbort.abort(reason);
    },
  });
}
