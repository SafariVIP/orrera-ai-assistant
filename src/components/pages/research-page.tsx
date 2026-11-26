"use client";

import { useRef, useState, type FormEvent } from "react";
import { Bookmark, BookmarkCheck, Check, CircleAlert, Download, LoaderCircle, Search, Telescope, X } from "@/components/icons";
import { PageShell } from "@/components/pages/page-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useShellData } from "@/components/shell/shell-context";
import { useChatStore } from "@/lib/chat/use-chat-store";
import { chatStore } from "@/lib/chat/store";
import { newId } from "@/lib/chat/ids";
import { modelPref } from "@/lib/prefs";
import { usePref } from "@/lib/use-pref";
import { readSseEvents } from "@/lib/chat/sse";
import { MarkdownContent } from "@/components/chat/markdown";
import { WebSources } from "@/components/chat/web-sources";
import { RESEARCH_STAGES, type ResearchEvent, type ResearchPlan, type ResearchStage } from "@/lib/web/research-events";
import type { WebSource } from "@/lib/web/types";
import { cn } from "@/lib/utils";

function parseResearchEvent(value: unknown): ResearchEvent | null {
  if (typeof value !== "object" || value === null) return null;
  const event = value as Record<string, unknown>;
  if (event.type === "progress" && typeof event.stage === "string" && typeof event.detail === "string") {
    if (!RESEARCH_STAGES.some((stage) => stage.id === event.stage)) return null;
    return { type: "progress", stage: event.stage as ResearchStage, detail: event.detail };
  }
  if (event.type === "plan" && typeof event.plan === "object" && event.plan !== null) {
    const plan = event.plan as Record<string, unknown>;
    if (typeof plan.approach !== "string" || !Array.isArray(plan.steps) || !Array.isArray(plan.queries)) return null;
    return { type: "plan", plan: {
      approach: plan.approach,
      steps: plan.steps.filter((item): item is string => typeof item === "string").slice(0, 6),
      queries: plan.queries.filter((item): item is string => typeof item === "string").slice(0, 4),
    } };
  }
  if (event.type === "result" && typeof event.report === "string" && typeof event.retrievedAt === "string") {
    return {
      type: "result",
      report: event.report,
      sources: Array.isArray(event.sources) ? event.sources.filter((item): item is WebSource => typeof item === "object" && item !== null && typeof (item as WebSource).url === "string" && typeof (item as WebSource).title === "string") : [],
      queries: Array.isArray(event.queries) ? event.queries.filter((item): item is string => typeof item === "string").slice(0, 10) : [],
      retrievedAt: event.retrievedAt,
      ...(typeof event.suggestionsHtml === "string" ? { suggestionsHtml: event.suggestionsHtml.slice(0, 40_000) } : {}),
    };
  }
  if (event.type === "error" && typeof event.message === "string") return { type: "error", code: typeof event.code === "string" ? event.code : "INTERNAL", message: event.message };
  return null;
}

function ResearchProgress({ active, details, completed }: { active: ResearchStage | null; details: Partial<Record<ResearchStage, string>>; completed: ResearchStage[] }) {
  return (
    <ol className="grid gap-2 sm:grid-cols-2">
      {RESEARCH_STAGES.map((stage, index) => {
        const done = completed.includes(stage.id);
        const current = active === stage.id;
        return (
          <li key={stage.id} className={cn("flex min-w-0 items-start gap-3 rounded-xl border px-3 py-2.5", current ? "border-jade-fill/40 bg-jade-fill/5" : "border-border/70 bg-background/50")}>
            <span className={cn("mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full border", done ? "border-jade-fill/30 bg-jade-fill/15 text-jade" : current ? "border-jade-fill/30 text-jade" : "text-muted-foreground")}>
              {done ? <Check className="size-3.5" /> : current ? <LoaderCircle className="size-3.5 animate-spin" /> : <span className="text-[10px] tabular-nums">{index + 1}</span>}
            </span>
            <span className="min-w-0">
              <span className={cn("block text-xs font-medium", current ? "text-foreground" : done ? "text-foreground/80" : "text-muted-foreground")}>{stage.label}</span>
              {current && details[stage.id] ? <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">{details[stage.id]}</span> : null}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

export function DeepResearchPage() {
  const { models, status } = useShellData();
  const selectedModel = usePref(modelPref);
  const saved = useChatStore((state) => state.saved);
  const [objective, setObjective] = useState("");
  const [submittedObjective, setSubmittedObjective] = useState("");
  const [activeStage, setActiveStage] = useState<ResearchStage | null>(null);
  const [completed, setCompleted] = useState<ResearchStage[]>([]);
  const [details, setDetails] = useState<Partial<Record<ResearchStage, string>>>({});
  const [plan, setPlan] = useState<ResearchPlan | null>(null);
  const [report, setReport] = useState("");
  const [sources, setSources] = useState<WebSource[]>([]);
  const [queries, setQueries] = useState<string[]>([]);
  const [suggestions, setSuggestions] = useState<string | undefined>();
  const [retrievedAt, setRetrievedAt] = useState<string | undefined>();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [reportKey, setReportKey] = useState("");
  const controllerRef = useRef<AbortController | null>(null);
  const selected = models.find((model) => model.id === selectedModel) ?? models[0];
  const researchAvailable = status.gemini && (!status.preview || status.localChat);
  const isSaved = saved.some((item) => item.key === reportKey);

  const runResearch = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const question = objective.trim();
    if (question.length < 12 || busy) return;
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    setBusy(true);
    setError(null);
    setReport("");
    setSources([]);
    setQueries([]);
    setSuggestions(undefined);
    setRetrievedAt(undefined);
    setPlan(null);
    setSubmittedObjective(question);
    setReportKey(`research:${newId()}`);
    setCompleted([]);
    setDetails({});
    setActiveStage("understand");
    try {
      const response = await fetch("/api/research", {
        method: "POST",
        headers: { "content-type": "application/json", accept: "text/event-stream" },
        body: JSON.stringify({ objective: question, ...(selected?.id ? { model: selected.id } : {}) }),
        signal: controller.signal,
      });
      if (!response.ok) {
        const data = await response.json().catch(() => null) as { error?: { message?: string } } | null;
        throw new Error(data?.error?.message ?? "Deep Research couldn't start. Please try again.");
      }
      if (!response.body) throw new Error("The server returned an empty research response.");
      let receivedFinalEvent = false;
      for await (const raw of readSseEvents(response.body)) {
        const next = parseResearchEvent(raw);
        if (!next) continue;
        if (next.type === "progress") {
          setActiveStage(next.stage);
          setDetails((current) => ({ ...current, [next.stage]: next.detail }));
          setCompleted((current) => {
            const index = RESEARCH_STAGES.findIndex((stage) => stage.id === next.stage);
            return RESEARCH_STAGES.slice(0, index).map((stage) => stage.id).filter((id) => !current.includes(id)).concat(current);
          });
        } else if (next.type === "plan") {
          setPlan(next.plan);
        } else if (next.type === "result") {
          receivedFinalEvent = true;
          setReport(next.report);
          setSources(next.sources);
          setQueries(next.queries);
          setRetrievedAt(next.retrievedAt);
          setSuggestions(next.suggestionsHtml);
          setActiveStage(null);
          setCompleted(RESEARCH_STAGES.map((stage) => stage.id));
        } else if (next.type === "error") {
          receivedFinalEvent = true;
          setError(next.message);
          setActiveStage(null);
        }
      }
      if (!receivedFinalEvent && !controller.signal.aborted) throw new Error("The research stream ended before a report arrived. Please retry.");
    } catch (cause) {
      if (!(cause instanceof Error && cause.name === "AbortError")) setError(cause instanceof Error ? cause.message : "Deep Research was interrupted.");
      setActiveStage(null);
    } finally {
      if (controllerRef.current === controller) controllerRef.current = null;
      setBusy(false);
    }
  };

  const stopResearch = () => controllerRef.current?.abort();
  const reportContent = report && sources.length
    ? `${report}\n\n## Sources\n${sources.map((source) => `[${source.id}] ${source.title} — ${source.url}`).join("\n\n")}\n\nRetrieved ${retrievedAt ?? "during this session"}.`
    : report;
  const toggleSave = () => {
    if (!report || !reportKey) return;
    chatStore.toggleSaved({ key: reportKey, kind: "response", title: `Research: ${submittedObjective.slice(0, 100)}`, content: reportContent });
  };

  return (
    <PageShell
      title="Deep Research"
      description="Plan a question, search live sources, compare evidence, and build a cited report."
      actions={<Badge variant="jade"><Telescope className="size-3.5" /> Live web research</Badge>}
    >
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]">
        <section className="space-y-4 rounded-3xl border bg-card/75 p-4 shadow-sm sm:p-6" aria-labelledby="research-question-title">
          <div>
            <h2 id="research-question-title" className="font-display text-2xl tracking-tight">What should we investigate?</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">Use a focused objective. Orrera will prepare a plan, search the web, and return a structured report with citations from the results it receives.</p>
          </div>
          <form onSubmit={(event) => void runResearch(event)} className="space-y-3">
            <label className="sr-only" htmlFor="research-objective">Research objective</label>
            <textarea
              id="research-objective"
              value={objective}
              onChange={(event) => setObjective(event.target.value)}
              maxLength={2_000}
              minLength={12}
              rows={5}
              disabled={busy}
              placeholder="For example: Compare current residential solar incentives in Pakistan, including eligibility, application steps, and changes announced in the last year."
              className="w-full resize-y rounded-2xl border bg-background/80 px-4 py-3 text-sm leading-6 outline-none placeholder:text-muted-foreground/70 focus-visible:ring-[3px] focus-visible:ring-ring/35 disabled:opacity-60"
            />
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-muted-foreground">Model: {selected?.label ?? "Orrera Cascade v1"}</span>
              <span className="flex-1" />
              {busy ? (
                <Button type="button" variant="outline" onClick={stopResearch}><X /> Stop research</Button>
              ) : (
                <Button type="submit" disabled={!researchAvailable || objective.trim().length < 12}>
                  <Search /> Start research
                </Button>
              )}
            </div>
          </form>
          {!researchAvailable ? <p role="status" className="rounded-xl border border-amber/30 bg-amber/5 px-3 py-2.5 text-xs text-muted-foreground">{status.preview && !status.localChat ? "Deep Research is unavailable in UI preview. Configure web research for the local session or use the signed-in app." : "Orrera Deep Research is not configured for web search."}</p> : null}
          {error ? <p role="alert" className="flex items-start gap-2 rounded-xl border border-destructive/25 bg-destructive/5 px-3 py-2.5 text-sm text-destructive"><CircleAlert className="mt-0.5 size-4 shrink-0" />{error}</p> : null}
          {busy || completed.length ? (
            <ResearchProgress active={activeStage} details={details} completed={completed} />
          ) : null}
          {plan ? (
            <div className="space-y-3 rounded-2xl border bg-background/70 p-4">
              <h3 className="text-sm font-semibold">Research plan</h3>
              <p className="text-sm leading-relaxed text-muted-foreground">{plan.approach}</p>
              <ol className="space-y-1.5 pl-5 text-sm text-muted-foreground [list-style:decimal]">
                {plan.steps.map((step, index) => <li key={`${index}-${step}`}>{step}</li>)}
              </ol>
              <div className="flex flex-wrap gap-1.5">
                {plan.queries.map((query, index) => <Badge key={`${index}-${query}`} variant="outline">{query}</Badge>)}
              </div>
            </div>
          ) : null}
        </section>

        <section className="min-w-0 space-y-4" aria-label="Research report">
          {report ? (
            <>
              <div className="flex flex-wrap items-center gap-2 no-print">
                <Badge variant="jade">AI-generated research report</Badge>
                <span className="text-xs text-muted-foreground">Grounded in the sources below</span>
                <span className="flex-1" />
                <Button variant="outline" size="sm" onClick={toggleSave}>{isSaved ? <BookmarkCheck /> : <Bookmark />}{isSaved ? "Saved to Library" : "Save report"}</Button>
                <Button variant="outline" size="sm" onClick={() => window.print()}><Download /> Export PDF</Button>
              </div>
              <article data-research-print className="min-w-0 rounded-3xl border bg-card/75 p-4 shadow-sm sm:p-6">
                <header className="mb-5 border-b pb-4">
                  <p className="text-xs font-medium uppercase tracking-wider text-jade">Deep Research Report</p>
                  <h2 className="mt-2 font-display text-2xl leading-tight tracking-tight">{submittedObjective}</h2>
                  <p className="mt-2 text-xs text-muted-foreground">Research retrieved {retrievedAt && Number.isFinite(Date.parse(retrievedAt)) ? new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(retrievedAt)) : "just now"}. Retrieved dates are separate from publication dates stated by source pages.</p>
                </header>
                <MarkdownContent text={report} messageId={reportKey} />
                {sources.length ? (
                  <WebSources sources={sources} retrievedAt={retrievedAt} queries={queries} suggestions={suggestions} />
                ) : (
                  <p className="mt-4 rounded-xl border border-amber/30 bg-amber/5 px-3 py-2.5 text-sm text-muted-foreground">Orrera Search returned no source links for this report. Treat the explanation as unverified; no citations were added.</p>
                )}
              </article>
            </>
          ) : (
            <div className="flex min-h-[440px] flex-col justify-center rounded-3xl border border-dashed bg-card/35 p-6 text-center sm:p-10">
              <span className="mx-auto flex size-14 items-center justify-center rounded-2xl border bg-card text-jade shadow-sm"><Telescope className="size-6" /></span>
              <h2 className="mt-4 font-display text-2xl tracking-tight">A report with its evidence</h2>
              <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-muted-foreground">Your plan, search activity, cited findings, source links, and uncertainty notes will appear here.</p>
              {busy ? <p className="mt-5 inline-flex items-center justify-center gap-2 text-sm text-muted-foreground"><LoaderCircle className="size-4 animate-spin" />Research is running</p> : null}
            </div>
          )}
        </section>
      </div>
    </PageShell>
  );
}
