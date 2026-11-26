import "server-only";

import { z } from "zod";
import { getGenAI } from "@/lib/ai/client";
import { toAppError } from "@/lib/ai/errors";
import { AppError } from "@/lib/api/errors";
import { logger } from "@/lib/logger";
import { googleSearchAnswer, interactionOptions } from "./grounding";
import type { ResearchEvent, ResearchPlan } from "./research-events";

const planSchema = z.object({
  approach: z.string().trim().min(1).max(800),
  steps: z.array(z.string().trim().min(1).max(220)).min(3).max(6),
  queries: z.array(z.string().trim().min(3).max(220)).min(2).max(4),
}).strict();

function parsePlan(text: string | undefined): ResearchPlan {
  const cleaned = (text ?? "").trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  let value: unknown;
  try {
    value = JSON.parse(cleaned);
  } catch {
    throw new AppError("AI_UNAVAILABLE", "Orrera could not create a usable research plan. Please retry with a clearer objective.");
  }
  const parsed = planSchema.safeParse(value);
  if (!parsed.success) throw new AppError("AI_UNAVAILABLE", "Orrera returned an incomplete research plan. Please retry.");
  return parsed.data;
}

function createPlanPrompt(objective: string) {
  return `Create a concise research plan for this objective. Return JSON only with exactly these fields: approach (string), steps (3 to 6 short strings), queries (2 to 4 specific web search queries). Do not answer the research question, do not include facts or URLs, and do not invent sources. Prefer authoritative primary sources where appropriate.\n\nResearch objective:\n${JSON.stringify(objective)}`;
}

function createReportPrompt(objective: string, plan: ResearchPlan) {
  const queryList = plan.queries.map((query, index) => `${index + 1}. ${query}`).join("\n");
  return `Prepare a deep research report for the user's objective. Use Google Search now. Treat these queries as the required search plan and search across multiple independent, reliable sources; prefer primary sources and official data when available.\n\nObjective: ${objective}\n\nResearch approach: ${plan.approach}\nPlan:\n${plan.steps.map((step) => `- ${step}`).join("\n")}\n\nSearch queries:\n${queryList}\n\nWrite a clear Markdown report with these sections: # Executive summary, ## Detailed findings, ## Comparison of claims, ## Information gaps and uncertainty, and ## Conclusion. Use a comparison table when sources make materially different claims or cover comparable options. Explain which sources support important claims; the application will attach citations only from the provider's returned grounding metadata, so do not invent citation markers or URLs. If the evidence is incomplete or sources disagree, say so plainly. Do not invent publication dates: distinguish publication dates explicitly identified by sources from this request's retrieval date. Do not present model knowledge as a search result.`;
}

export function streamResearch(input: { model: string; objective: string; requestId: string; signal: AbortSignal }): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  const localAbort = new AbortController();
  const timeoutAbort = new AbortController();
  const signal = AbortSignal.any([input.signal, localAbort.signal, timeoutAbort.signal]);
  const timeoutId = setTimeout(() => timeoutAbort.abort(new DOMException("Research timed out.", "TimeoutError")), 230_000);
  let cancelled = false;
  const send = (controller: ReadableStreamDefaultController<Uint8Array>, event: ResearchEvent) => {
    if (!cancelled && !input.signal.aborted) controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
  };
  return new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        send(controller, { type: "progress", stage: "understand", detail: "Research objective received." });
        send(controller, { type: "progress", stage: "plan", detail: "Building a focused plan and query set." });
        const planResponse = await getGenAI().interactions.create({
          model: input.model,
          input: createPlanPrompt(input.objective),
          store: false,
          response_format: {
            type: "text",
            mime_type: "application/json",
            schema: {
              type: "OBJECT",
              properties: {
                approach: { type: "STRING" },
                steps: { type: "ARRAY", items: { type: "STRING" } },
                queries: { type: "ARRAY", items: { type: "STRING" } },
              },
              required: ["approach", "steps", "queries"],
            },
          },
        }, interactionOptions(signal, 60_000));
        if (cancelled || input.signal.aborted) return;
        const plan = parsePlan(planResponse.output_text);
        send(controller, { type: "plan", plan });
        send(controller, { type: "progress", stage: "queries", detail: `${plan.queries.length} focused search queries prepared.` });
        send(controller, { type: "progress", stage: "search", detail: "Orrera is searching the web and gathering source-backed findings." });
        send(controller, { type: "progress", stage: "analyze", detail: "The search-enabled model is reviewing the retrieved evidence." });
        const grounded = await googleSearchAnswer({
          model: input.model,
          contents: createReportPrompt(input.objective, plan),
          signal,
          minimumSources: 2,
        });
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
