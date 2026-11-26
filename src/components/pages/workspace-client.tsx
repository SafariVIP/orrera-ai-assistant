"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowRight, Bookmark, CircleAlert, Code, Copy, Download, FileSpreadsheet, FileText, LoaderCircle, PenLine, Play, Plus, RotateCcw, Sparkles, Upload, X } from "@/components/icons";
import { MarkdownContent } from "@/components/chat/markdown";
import { PageShell } from "@/components/pages/page-shell";
import { useShellData } from "@/components/shell/shell-context";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { chatStore } from "@/lib/chat/store";
import { newId } from "@/lib/chat/ids";
import { modelPref } from "@/lib/prefs";
import { usePref } from "@/lib/use-pref";
import { calculateExpression, graphExpression } from "@/lib/workspaces/math";
import { normalizeSheet, parseCsv, removeDuplicateRows, removeEmptyRows, summarizeDataset, toCsv, trimDataset, type Dataset } from "@/lib/workspaces/data";
import type { WorkspaceId } from "@/lib/workspaces/gemini";
import { cn } from "@/lib/utils";

const Monaco = dynamic(() => import("@monaco-editor/react"), { ssr: false, loading: () => <div className="flex h-[430px] items-center justify-center text-sm text-muted-foreground"><LoaderCircle className="mr-2 size-4 animate-spin" />Loading editor…</div> });
const DatasetChart = dynamic(() => import("./workspace-charts").then((module) => module.DatasetChart), { ssr: false, loading: () => <div className="flex h-full items-center justify-center text-xs text-muted-foreground">Loading chart…</div> });
const FunctionChart = dynamic(() => import("./workspace-charts").then((module) => module.FunctionChart), { ssr: false, loading: () => <div className="flex h-full items-center justify-center text-xs text-muted-foreground">Loading chart…</div> });

const DETAILS: Record<WorkspaceId, { title: string; description: string; icon: typeof Code; intro: string }> = {
  code: { title: "Coding studio", description: "Work across files, ask Orrera Cascade v1 for focused help, and preview web code in an isolated frame.", icon: Code, intro: "Tell Orrera what to build, or ask it to explain, debug, refactor, or review the selected file." },
  data: { title: "Data analysis", description: "Your file is parsed in this browser. Choose when to share a bounded preview and summary with Orrera.", icon: FileSpreadsheet, intro: "Upload a CSV or Excel workbook to inspect and chart it. Only summary and sample rows are sent when you request Orrera analysis." },
  writing: { title: "Writing desk", description: "Draft, transform, and edit your document in a focused workspace.", icon: PenLine, intro: "Choose a writing task, describe the reader and goal, then edit the resulting draft below." },
  learning: { title: "Learning studio", description: "Learn in small steps, check your understanding, and track practice as you go.", icon: Sparkles, intro: "Choose a level and topic. Orrera tutors step by step, or creates a scored multiple-choice check." },
  math: { title: "Mathematics lab", description: "Pair Orrera’s worked reasoning with a locally evaluated calculator and graph.", icon: Sparkles, intro: "Ask Orrera to teach a solution. Use the calculator and graph to check expressions locally in your browser." },
  creative: { title: "Creative studio", description: "Make room for useful alternatives, story worlds, outlines, and fresh directions.", icon: Sparkles, intro: "Start with a rough idea or use a prompt card; edit and save anything worth keeping." },
};

type Turn = { role: "user" | "model"; content: string };
type Quiz = { question: string; options: string[]; answerIndex: number; explanation: string };
type CodeFile = { name: string; content: string };
const START_FILES: CodeFile[] = [
  { name: "index.html", content: "<main class=\"card\">\n  <p class=\"eyebrow\">A small experiment</p>\n  <h1>Hello, world.</h1>\n  <p>Edit these files, then press Run preview.</p>\n  <button id=\"count\">Clicked 0 times</button>\n</main>" },
  { name: "styles.css", content: "body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #f2f4f0; color: #17231e; font: 16px system-ui, sans-serif; }\n.card { max-width: 34rem; padding: 2rem; border: 1px solid #dbe4dd; border-radius: 1.5rem; background: white; box-shadow: 0 18px 50px #17231e14; }\n.eyebrow { color: #378867; font-size: .75rem; letter-spacing: .12em; text-transform: uppercase; }\nbutton { border: 0; border-radius: .7rem; padding: .7rem 1rem; background: #176b4d; color: white; cursor: pointer; }" },
  { name: "main.js", content: "let clicks = 0;\ndocument.querySelector('#count').addEventListener('click', () => {\n  clicks += 1;\n  document.querySelector('#count').textContent = `Clicked ${clicks} times`;\n});" },
];
function Panel({ title, detail, actions, children, className }: { title: string; detail?: string; actions?: ReactNode; children: ReactNode; className?: string }) {
  return <section className={cn("overflow-hidden rounded-2xl border bg-card/70", className)}><header className="flex flex-wrap items-start justify-between gap-3 border-b px-4 py-3"><div><h2 className="text-sm font-medium">{title}</h2>{detail ? <p className="mt-0.5 text-xs text-muted-foreground">{detail}</p> : null}</div>{actions}</header>{children}</section>;
}

function download(name: string, content: string, type = "text/plain;charset=utf-8") {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const anchor = document.createElement("a"); anchor.href = url; anchor.download = name; anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function previewDocument(html: string, css: string, js: string, nonce: string) {
  const safe = (value: string) => JSON.stringify(value).replaceAll("<", "\\u003c");
  const nonceAttribute = nonce ? ` nonce="${nonce}"` : "";
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; style-src-attr 'unsafe-inline'; img-src data: blob:; font-src data:; connect-src 'none'; media-src data:; form-action 'none'; base-uri 'none'; object-src 'none'"><meta name="viewport" content="width=device-width,initial-scale=1"><style${nonceAttribute}>body{font:16px system-ui,sans-serif}</style></head><body><div id="mount"></div><script${nonceAttribute}>
    const report=(message)=>parent.postMessage({type:'workspace-preview-error',message:String(message).slice(0,1000)},'*');
    window.onerror=(message)=>{report(message);return true}; window.onunhandledrejection=(event)=>report(event.reason?.message||event.reason);
    const nonce=${safe(nonce)}; const source=${safe(html)}; const css=${safe(css)}; const js=${safe(js)};
    const parsed=new DOMParser().parseFromString(source,'text/html');
    const mount=document.getElementById('mount'); mount.innerHTML=parsed.body.innerHTML;
    const styles=document.createElement('style'); styles.nonce=nonce; styles.textContent=css; document.head.appendChild(styles);
    for(const original of [...mount.querySelectorAll('script')]){const script=document.createElement('script');for(const attr of [...original.attributes]) script.setAttribute(attr.name,attr.value);script.nonce=nonce;script.textContent=original.textContent;original.replaceWith(script)}
    if(js.trim()){const script=document.createElement('script');script.nonce=nonce;script.textContent=js;document.body.appendChild(script)}
  </script></body></html>`;
}

function currentBrowserNonce() {
  if (typeof document === "undefined") return "";
  return document.querySelector<HTMLScriptElement>("script[nonce]")?.nonce ?? "";
}

export function WorkspaceClient({ workspace }: { workspace: WorkspaceId }) {
  const { models, status, user } = useShellData();
  const details = DETAILS[workspace];
  const Icon = details.icon;
  const selectedModel = usePref(modelPref);
  const selected = models.find((item) => item.id === selectedModel) ?? models[0];
  const [history, setHistory] = useState<Turn[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [answer, setAnswer] = useState("");
  const [input, setInput] = useState("");
  const [taskLabel, setTaskLabel] = useState("");
  const [quiz, setQuiz] = useState<Quiz | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const storageKey = `orrery:workspace:${user.id ?? "guest"}:${workspace}:v1`;

  useEffect(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed: unknown = JSON.parse(raw);
        if (typeof parsed === "object" && parsed !== null && Array.isArray((parsed as { history?: unknown }).history)) {
          const safe = (parsed as { history: unknown[] }).history.flatMap((item): Turn[] => {
            if (typeof item !== "object" || item === null) return [];
            const turn = item as Record<string, unknown>;
            return (turn.role === "user" || turn.role === "model") && typeof turn.content === "string" ? [{ role: turn.role, content: turn.content.slice(0, 8_000) }] : [];
          }).slice(-10);
          // Hydrate after the server render so localStorage cannot cause a hydration mismatch.
          // eslint-disable-next-line react-hooks/set-state-in-effect
          setHistory(safe);
        }
      }
    } catch { /* Local workspace history is optional. */ }
    setLoaded(true);
  }, [storageKey]);
  useEffect(() => { if (loaded) { try { localStorage.setItem(storageKey, JSON.stringify({ history: history.slice(-10).map((turn) => ({ ...turn, content: turn.content.slice(0, 8_000) })) })); } catch { /* Keep using the current in-memory session if storage is full. */ } } }, [history, loaded, storageKey]);

  const invoke = async (nextTask: string, prompt: string, context?: string) => {
    const question = prompt.trim();
    if (!question || busy) return null;
    if (!status.ai || (status.preview && !status.localChat)) { setError("Orrera is unavailable in this preview. Configure an AI provider key or sign in to the connected account."); return null; }
    setBusy(true); setError(""); setAnswer(""); setQuiz(null); setPicked(null); setTaskLabel(nextTask);
    try {
      const response = await fetch("/api/workspaces", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ workspace, task: nextTask, prompt: question, ...(context ? { context } : {}), history: history.slice(-6).map((turn) => ({ ...turn, content: turn.content.slice(0, 4_000) })), ...(selected?.id ? { model: selected.id } : {}) }),
      });
      const payload: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        const message = typeof payload === "object" && payload !== null && "error" in payload && typeof payload.error === "object" && payload.error !== null && "message" in payload.error ? String(payload.error.message) : `Orrera request failed (${response.status}).`;
        throw new Error(message);
      }
      const text = typeof payload === "object" && payload !== null && "answer" in payload && typeof payload.answer === "string" ? payload.answer : "";
      if (!text) throw new Error("Orrera returned an empty response. Please try again.");
      setAnswer(text);
      setHistory((previous) => [...previous, { role: "user" as const, content: question }, { role: "model" as const, content: text }].slice(-20));
      if (workspace === "learning" && nextTask === "quiz") {
        try {
          const parsed = JSON.parse(text) as Quiz;
          if (typeof parsed.question === "string" && Array.isArray(parsed.options) && parsed.options.length === 4 && parsed.options.every((option) => typeof option === "string") && Number.isInteger(parsed.answerIndex) && parsed.answerIndex >= 0 && parsed.answerIndex < 4 && typeof parsed.explanation === "string") setQuiz(parsed);
        } catch { /* The full model response still remains visible below. */ }
      }
      return text;
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Orrera could not complete this request. Try again.");
      return null;
    } finally { setBusy(false); }
  };

  const saveAnswer = (content = answer, title = `${details.title} · ${taskLabel || "work"}`, kind: "response" | "code" = "response", language?: string) => {
    if (!content.trim()) return;
    const key = `${workspace}:${taskLabel}:${newId()}`;
    chatStore.toggleSaved({ key, kind, title: title.slice(0, 120), content, ...(language ? { language } : {}) });
    toast("Saved to Library", "success");
  };

  const unavailable = !status.ai || (status.preview && !status.localChat);
  const header = <PageShell title={details.title} description={details.description} actions={<Link href="/workspaces" className="inline-flex h-9 items-center gap-2 rounded-lg border bg-card px-3 text-sm text-muted-foreground hover:text-foreground"><ArrowRight className="size-4 rotate-180" />All workspaces</Link>}>
    <div className="mb-5 flex flex-wrap items-center gap-2"><Badge variant="outline"><Icon className="mr-1.5 size-3.5" />Orrera workspace</Badge><span className="text-xs text-muted-foreground">{details.intro}</span></div>
    {unavailable ? <div role="status" className="mb-5 rounded-2xl border border-amber-500/30 bg-amber-500/5 p-4 text-sm"><strong>Orrera isn’t available in this preview.</strong><p className="mt-1 text-muted-foreground">Configure an AI provider key in <code>.env.local</code> and run with local chat enabled, or sign in to the configured account.</p></div> : null}
    {workspace === "code" ? <CodeWorkspace storageKey={`${storageKey}:files`} busy={busy} answer={answer} error={error} input={input} setInput={setInput} invoke={invoke} saveAnswer={saveAnswer} /> : null}
    {workspace === "data" ? <DataWorkspace busy={busy} answer={answer} error={error} invoke={invoke} saveAnswer={saveAnswer} /> : null}
    {workspace === "writing" ? <WritingWorkspace busy={busy} answer={answer} error={error} input={input} setInput={setInput} invoke={invoke} saveAnswer={saveAnswer} /> : null}
    {workspace === "learning" ? <LearningWorkspace busy={busy} answer={answer} error={error} input={input} setInput={setInput} invoke={invoke} saveAnswer={saveAnswer} quiz={quiz} picked={picked} setPicked={setPicked} storageKey={storageKey} taskLabel={taskLabel} /> : null}
    {workspace === "math" ? <MathWorkspace busy={busy} answer={answer} error={error} input={input} setInput={setInput} invoke={invoke} saveAnswer={saveAnswer} /> : null}
    {workspace === "creative" ? <CreativeWorkspace busy={busy} answer={answer} error={error} input={input} setInput={setInput} invoke={invoke} saveAnswer={saveAnswer} /> : null}
    <p className="mt-5 flex items-center gap-1.5 text-[11px] text-muted-foreground"><Sparkles className="size-3 text-jade" />Generated by Orrera Cascade v1 · no web sources are attached in this workspace. Use <Link className="underline underline-offset-2 hover:text-foreground" href="/research">Deep Research</Link> for current sourced research.</p>
  </PageShell>;
  return header;
}

function Result({ answer, error, busy, save, edited, onEdit }: { answer: string; error: string; busy: boolean; save?: () => void; edited?: string; onEdit?: (text: string) => void }) {
  return <div className="space-y-3">
    {error ? <div role="alert" className="flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive"><CircleAlert className="mt-0.5 size-4 shrink-0" /><span>{error}</span></div> : null}
    {busy ? <div className="flex items-center gap-2 rounded-xl border bg-background/60 p-4 text-sm text-muted-foreground"><LoaderCircle className="size-4 animate-spin" />Orrera is working…</div> : null}
    {answer ? <Panel title="Orrera response" detail="AI-generated explanation or draft. Review it before using." actions={save ? <Button variant="ghost" size="sm" onClick={save}><Bookmark className="size-3.5" />Save</Button> : null}>
      {edited !== undefined && onEdit ? <textarea aria-label="Editable AI document" value={edited} onChange={(event) => onEdit(event.target.value)} className="min-h-56 w-full resize-y bg-transparent p-4 font-mono text-sm leading-relaxed outline-none" /> : <div className="max-h-[34rem] overflow-y-auto p-4"><MarkdownContent text={answer} messageId="workspace-answer" /></div>}
    </Panel> : null}
  </div>;
}

function CodeWorkspace({ storageKey, busy, answer, error, input, setInput, invoke, saveAnswer }: { storageKey: string; busy: boolean; answer: string; error: string; input: string; setInput: (value: string) => void; invoke: (task: string, prompt: string, context?: string) => Promise<string | null>; saveAnswer: (content?: string, title?: string, kind?: "response" | "code", language?: string) => void }) {
  const [files, setFiles] = useState(START_FILES);
  const [filesReady, setFilesReady] = useState(false);
  const [selectedName, setSelectedName] = useState("main.js");
  const [previewOn, setPreviewOn] = useState(false);
  const [previewError, setPreviewError] = useState("");
  const [lastAction, setLastAction] = useState("");
  const fileStorageKey = storageKey;
  const iframe = useRef<HTMLIFrameElement>(null);
  const selected = files.find((file) => file.name === selectedName) ?? files[0]!;
  const updateFile = (content: string) => setFiles((all) => all.map((file) => file.name === selected.name ? { ...file, content } : file));
  const ctx = `Selected file: ${selected.name}\n\n${selected.content}`;
  const ask = async (kind: string) => { setLastAction(kind); return invoke(kind, input.trim() || (kind === "generate" ? `Improve the selected file: ${selected.name}. Make a useful, complete implementation.` : `${kind[0]?.toUpperCase()}${kind.slice(1)} the selected file ${selected.name}. Identify concrete changes and reasoning.`), ctx); };
  const contentFor = (name: string) => files.find((file) => file.name.toLowerCase() === name)?.content ?? "";
  const source = previewDocument(contentFor("index.html"), contentFor("styles.css"), contentFor("main.js"), currentBrowserNonce());
  useEffect(() => {
    try {
      const stored = localStorage.getItem(fileStorageKey);
      const parsed: unknown = stored ? JSON.parse(stored) : null;
      if (Array.isArray(parsed)) {
        const safe = parsed.flatMap((file): CodeFile[] => typeof file === "object" && file !== null && typeof file.name === "string" && /^[\w.-]+$/.test(file.name) && typeof file.content === "string" ? [{ name: file.name, content: file.content.slice(0, 200_000) }] : []).slice(0, 20);
        if (safe.length) {
          // Hydrate after the server render so localStorage cannot cause a hydration mismatch.
          // eslint-disable-next-line react-hooks/set-state-in-effect
          setFiles(safe);
          setSelectedName(safe.some((file) => file.name === "main.js") ? "main.js" : safe[0]!.name);
        }
      }
    } catch { /* The starter project remains available. */ }
    setFilesReady(true);
  }, [fileStorageKey]);
  useEffect(() => { if (filesReady) { try { localStorage.setItem(fileStorageKey, JSON.stringify(files.map((file) => ({ ...file, content: file.content.slice(0, 200_000) })))); } catch { /* Download remains available if browser storage is full. */ } } }, [files, filesReady, fileStorageKey]);
  useEffect(() => {
    const listener = (event: MessageEvent) => {
      if (event.source !== iframe.current?.contentWindow || event.data?.type !== "workspace-preview-error") return;
      setPreviewError(String(event.data.message));
    };
    window.addEventListener("message", listener); return () => window.removeEventListener("message", listener);
  }, []);
  const addFile = () => {
    const name = window.prompt("File name and extension", "utils.js")?.trim();
    if (!name) return;
    if (!/^[\w.-]+$/.test(name) || files.some((file) => file.name === name) || files.length >= 20) { toast("Use a unique file name (up to 20 files).", "error"); return; }
    setFiles((all) => [...all, { name, content: "" }]); setSelectedName(name);
  };
  const language = (name: string) => name.endsWith(".html") ? "html" : name.endsWith(".css") ? "css" : name.endsWith(".ts") || name.endsWith(".tsx") ? "typescript" : name.endsWith(".json") ? "json" : name.endsWith(".md") ? "markdown" : "javascript";
  return <div className="space-y-4">
    <Panel title="Project files" detail="Files stay in this browser until you download or save them." actions={<div className="flex gap-1"><Button size="sm" variant="outline" onClick={addFile}><Plus className="size-3.5" />New file</Button><Button size="sm" variant={previewOn ? "secondary" : "brand"} onClick={() => { setPreviewError(""); setPreviewOn((value) => !value); }}><Play className="size-3.5" />{previewOn ? "Hide preview" : "Run preview"}</Button></div>}>
      <div className="flex gap-1 overflow-x-auto border-b px-3 pt-2">{files.map((file) => <button key={file.name} onClick={() => setSelectedName(file.name)} className={cn("flex shrink-0 items-center gap-1.5 rounded-t-lg px-3 py-2 text-xs", selected.name === file.name ? "border border-b-0 bg-background font-medium" : "text-muted-foreground hover:bg-accent/50")}>{file.name}{files.length > 1 ? <X className="ml-1 size-3 opacity-50 hover:opacity-100" onClick={(event) => { event.stopPropagation(); const rest = files.filter((item) => item.name !== file.name); setFiles(rest); if (selectedName === file.name) setSelectedName(rest[0]!.name); }} /> : null}</button>)}</div>
      <div className="grid min-w-0 xl:grid-cols-[minmax(0,1.55fr)_minmax(18rem,.8fr)]">
        <div className="min-w-0 border-b xl:border-b-0 xl:border-r">
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs text-muted-foreground"><span>{selected.name} · {language(selected.name)}</span><div className="flex gap-1"><Button size="sm" variant="ghost" onClick={() => void navigator.clipboard.writeText(selected.content).then(() => toast("Copied file", "success"))}><Copy className="size-3.5" />Copy</Button><Button size="sm" variant="ghost" onClick={() => download(selected.name, selected.content)}><Download className="size-3.5" />Download</Button></div></div>
          <Monaco height="440px" language={language(selected.name)} value={selected.content} onChange={(value) => updateFile(value ?? "")} theme="vs-dark" options={{ minimap: { enabled: false }, fontSize: 13, wordWrap: "on", scrollBeyondLastLine: false, automaticLayout: true, padding: { top: 14 }, tabSize: 2 }} />
        </div>
        <div className="space-y-3 p-3 sm:p-4">
          <label className="block text-xs font-medium text-muted-foreground" htmlFor="code-request">Describe the change</label>
          <textarea id="code-request" value={input} onChange={(event) => setInput(event.target.value)} placeholder="e.g. Add keyboard support and an empty state…" className="min-h-24 w-full resize-y rounded-xl border bg-background/70 p-3 text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30" />
          <div className="grid grid-cols-2 gap-2">{[["generate", "Generate"], ["debug", "Debug"], ["explain", "Explain"], ["refactor", "Refactor"], ["review", "Review"]].map(([id, label]) => <Button key={id} variant={id === "generate" ? "brand" : "outline"} size="sm" disabled={busy} onClick={() => void ask(id!)}>{label}</Button>)}</div>
          <Result answer={answer} error={error} busy={busy} />
          {answer && ["generate", "debug", "refactor"].includes(lastAction) ? <Button size="sm" variant="outline" onClick={() => { const cleaned = answer.replace(/^```[\w-]*\s*/i, "").replace(/\s*```$/, ""); updateFile(cleaned); toast(`Applied to ${selected.name}`, "success"); }}>Apply response to {selected.name}</Button> : null}
          {answer ? <Button size="sm" variant="ghost" onClick={() => saveAnswer(selected.content, selected.name, "code", language(selected.name))}><Bookmark className="size-3.5" />Save file to Library</Button> : null}
        </div>
      </div>
    </Panel>
    {previewOn ? <Panel title="Sandboxed live preview" detail="Runs in a restricted iframe. Network requests, forms, storage, and same-origin access are disabled."><div className="p-3">{previewError ? <div role="alert" className="mb-3 rounded-lg border border-destructive/30 bg-destructive/5 p-2 text-xs text-destructive">Preview error: {previewError}</div> : null}<iframe ref={iframe} title="Sandboxed code preview" sandbox="allow-scripts" srcDoc={source} className="h-[460px] w-full rounded-xl border bg-white" /></div></Panel> : null}
  </div>;
}

function DataWorkspace({ busy, answer, error, invoke, saveAnswer }: { busy: boolean; answer: string; error: string; invoke: (task: string, prompt: string, context?: string) => Promise<string | null>; saveAnswer: (content?: string, title?: string) => void }) {
  const [dataset, setDataset] = useState<Dataset | null>(null);
  const [fileName, setFileName] = useState("");
  const [loading, setLoading] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [xColumn, setXColumn] = useState(0);
  const [yColumn, setYColumn] = useState(1);
  const [chartType, setChartType] = useState<"bar" | "line" | "pie">("bar");
  const [report, setReport] = useState("");
  const summary = useMemo(() => dataset ? summarizeDataset(dataset) : [], [dataset]);
  const numericColumns = summary.filter((item) => item.numeric);
  const chartRows = useMemo(() => (dataset?.rows ?? []).slice(0, 200).map((row) => ({ name: row[xColumn] || `Row ${xColumn + 1}`, value: Number(row[yColumn]) })).filter((row) => Number.isFinite(row.value)), [dataset, xColumn, yColumn]);
  const context = useMemo(() => {
    if (!dataset) return "";
    const statistics = summary.map(({ name, ...values }) => ({ name: name.slice(0, 120), ...values }));
    const sample = dataset.rows.slice(0, 3).map((row) => row.slice(0, 20).map((value) => value.slice(0, 100)));
    return `File: ${fileName}\nRows: ${dataset.rows.length}; columns: ${dataset.headers.length}\nComputed column statistics:\n${JSON.stringify(statistics)}\nFirst 3 rows and up to 20 columns (may not represent the full dataset):\n${JSON.stringify(sample)}`.slice(0, 28_000);
  }, [dataset, fileName, summary]);
  const upload = async (file?: File) => {
    if (!file) return;
    setUploadError(""); setLoading(true);
    try {
      if (file.size > 10 * 1024 * 1024) throw new Error("Choose a file smaller than 10 MB.");
      let parsed: Dataset;
      if (file.name.toLowerCase().endsWith(".csv")) parsed = parseCsv(await file.text());
      else if (file.name.toLowerCase().endsWith(".xlsx")) { const { readSheet } = await import("read-excel-file/browser"); parsed = normalizeSheet(await readSheet(file)); }
      else throw new Error("Choose a .csv or .xlsx file.");
      const nextSummary = summarizeDataset(parsed);
      setDataset(parsed); setFileName(file.name); setReport(""); setXColumn(0); setYColumn(Math.max(0, nextSummary.findIndex((column) => column.numeric)));
    } catch (caught) { setUploadError(caught instanceof Error ? caught.message : "The file could not be read."); }
    finally { setLoading(false); }
  };
  const transform = (label: string, fn: (data: Dataset) => Dataset) => {
    if (dataset) { const next = fn(dataset); setDataset(next); setReport(""); toast(`${label} · ${dataset.rows.length - next.rows.length || "headers updated"}`, "success"); }
  };
  const analyze = async () => {
    if (!dataset) return;
    const result = await invoke("analyze data", "Describe the dataset, call out trends and data-quality concerns using only the supplied computed statistics and sample. Separate observed facts from hypotheses. Suggest two useful follow-up analyses.", context);
    if (result) setReport(`# Analysis: ${fileName}\n\n## Computed summary\n\n${summary.map((item) => `- **${item.name}**: ${item.numeric ? `mean ${item.mean?.toFixed(2)}, median ${item.median}, min ${item.min}, max ${item.max}` : "categorical"}; ${item.missing} missing`).join("\n")}\n\n## Orrera analysis\n\n${result}`);
  };
  return <div className="space-y-4">
    <Panel title="Load a dataset" detail="CSV and .xlsx files are parsed locally. Data is sent only when you request Orrera analysis." actions={dataset ? <Button size="sm" variant="outline" onClick={() => download(`${fileName.replace(/\.[^.]+$/, "")}-cleaned.csv`, toCsv(dataset), "text/csv;charset=utf-8")}><Download className="size-3.5" />Export CSV</Button> : null}>
      <div className="flex flex-wrap items-center gap-3 p-4"><label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl border bg-background px-4 text-sm font-medium hover:bg-accent"><Upload className="size-4" />{loading ? "Reading file…" : "Upload CSV or Excel"}<input type="file" accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="sr-only" disabled={loading} onChange={(event) => { void upload(event.target.files?.[0]); event.currentTarget.value = ""; }} /></label>{fileName ? <span className="inline-flex items-center gap-1.5 text-sm text-muted-foreground"><FileSpreadsheet className="size-4" />{fileName} · {dataset?.rows.length} rows</span> : <span className="text-xs text-muted-foreground">Maximum 10 MB · 10,000 rows · 100 columns</span>}</div>
      {uploadError ? <p role="alert" className="border-t px-4 py-3 text-sm text-destructive">{uploadError}</p> : null}
    </Panel>
    {dataset ? <>
      <Panel title="Quality and cleaning" detail={`${dataset.rows.length.toLocaleString()} data rows · ${dataset.headers.length} columns`} actions={<div className="flex flex-wrap gap-1"><Button size="sm" variant="outline" onClick={() => transform("Trim complete", trimDataset)}><RotateCcw className="size-3.5" />Trim whitespace</Button><Button size="sm" variant="outline" onClick={() => transform("Duplicates removed", removeDuplicateRows)}>Remove duplicates</Button><Button size="sm" variant="outline" onClick={() => transform("Empty rows removed", removeEmptyRows)}>Remove empty rows</Button><Button size="sm" variant="brand" disabled={busy} onClick={() => void analyze()}><Sparkles className="size-3.5" />Ask Orrera</Button></div>}>
        <div className="grid gap-2 p-3 sm:grid-cols-2 xl:grid-cols-4">{summary.map((item) => <div key={item.name} className="rounded-xl border bg-background/50 p-3"><p className="truncate text-xs font-medium">{item.name}</p><p className="mt-1 text-[11px] text-muted-foreground">{item.numeric ? `mean ${item.mean?.toFixed(2)} · median ${item.median}` : "categorical"}</p><p className="mt-1 text-[11px] text-muted-foreground">{item.missing} missing · {item.count} numeric values</p></div>)}</div>
      </Panel>
      <Panel title="Visualize" detail="Charts use the first 200 rows currently loaded." actions={<div className="flex flex-wrap gap-2">{chartType !== "pie" ? <label className="flex items-center gap-1 text-xs">Label<select value={xColumn} onChange={(event) => setXColumn(Number(event.target.value))} className="h-8 max-w-32 rounded-lg border bg-background px-2">{dataset.headers.map((name, index) => <option key={index} value={index}>{name}</option>)}</select></label> : null}<label className="flex items-center gap-1 text-xs">Value<select value={yColumn} onChange={(event) => setYColumn(Number(event.target.value))} className="h-8 max-w-32 rounded-lg border bg-background px-2">{numericColumns.map((column) => <option key={column.column} value={column.column}>{column.name}</option>)}</select></label><select aria-label="Chart type" value={chartType} onChange={(event) => setChartType(event.target.value as typeof chartType)} className="h-8 rounded-lg border bg-background px-2 text-xs"><option value="bar">Bar</option><option value="line">Line</option><option value="pie">Pie</option></select></div>}>
        {numericColumns.length === 0 ? <p className="p-5 text-sm text-muted-foreground">No numeric column is available to chart. Keep a numeric column in the imported file.</p> : <div className="h-[290px] p-3"><DatasetChart rows={chartRows} chartType={chartType} /></div>}
      </Panel>
      <Panel title="Data preview" detail="First 100 rows shown"><div className="table-wrap max-h-[340px] overflow-auto"><table><thead><tr>{dataset.headers.map((header, index) => <th key={`${header}-${index}`}>{header}</th>)}</tr></thead><tbody>{dataset.rows.slice(0, 100).map((row, index) => <tr key={index}>{dataset.headers.map((_header, cell) => <td key={cell} className="max-w-64 truncate">{row[cell]}</td>)}</tr>)}</tbody></table></div></Panel>
      {error || answer ? <Result answer={answer} error={error} busy={busy} save={() => saveAnswer(report || answer, `${fileName} analysis`)} /> : null}
      {report ? <div className="flex gap-2"><Button size="sm" variant="outline" onClick={() => download(`${fileName.replace(/\.[^.]+$/, "")}-report.md`, report, "text/markdown;charset=utf-8")}><Download className="size-3.5" />Download report</Button><Button size="sm" variant="outline" onClick={() => window.print()}><FileText className="size-3.5" />Print / Save PDF</Button><Button size="sm" variant="ghost" onClick={() => saveAnswer(report, `${fileName} analysis`)}><Bookmark className="size-3.5" />Save report</Button></div> : null}
    </> : <div className="rounded-2xl border border-dashed px-6 py-12 text-center"><FileSpreadsheet className="mx-auto size-8 text-muted-foreground" /><h2 className="mt-3 font-medium">Start with your own data</h2><p className="mt-1 text-sm text-muted-foreground">Upload a small CSV or Excel file. The preview and calculations stay in this browser.</p></div>}
  </div>;
}

function WritingWorkspace({ busy, answer, error, input, setInput, invoke, saveAnswer }: { busy: boolean; answer: string; error: string; input: string; setInput: (value: string) => void; invoke: (task: string, prompt: string, context?: string) => Promise<string | null>; saveAnswer: (content?: string, title?: string) => void }) {
  const [kind, setKind] = useState("Article"); const [tone, setTone] = useState("Clear and warm"); const [draft, setDraft] = useState("");
  const actions = ["Write", "Summarize", "Rewrite", "Grammar", "Translate", "Outline", "Adjust tone"];
  const run = async (action: string) => { const text = input.trim() || draft.trim(); if (!text) return; const prompt = `${action} request. Document type: ${kind}. Desired tone: ${tone}. Audience/purpose: ${input.trim() || "Use the source text below."}`; const result = await invoke(action.toLowerCase(), prompt, draft ? `Current document:\n${draft}` : undefined); if (result) setDraft(result); };
  return <div className="space-y-4">
    <Panel title="Document settings" detail="Your source and output remain editable here." actions={<><select aria-label="Document type" value={kind} onChange={(event) => setKind(event.target.value)} className="h-9 rounded-lg border bg-background px-2 text-sm">{["Essay", "Article", "Email", "Report", "Story", "Other"].map((item) => <option key={item}>{item}</option>)}</select><select aria-label="Writing tone" value={tone} onChange={(event) => setTone(event.target.value)} className="h-9 rounded-lg border bg-background px-2 text-sm">{["Clear and warm", "Formal", "Concise", "Persuasive", "Academic", "Conversational"].map((item) => <option key={item}>{item}</option>)}</select></>}>
      <div className="grid gap-3 p-3 lg:grid-cols-2"><label className="text-xs font-medium text-muted-foreground">Goal, audience, or instructions<textarea value={input} onChange={(event) => setInput(event.target.value)} placeholder="Write a concise project update for a client…" className="mt-1.5 min-h-36 w-full resize-y rounded-xl border bg-background/60 p-3 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/30" /></label><label className="text-xs font-medium text-muted-foreground">Source text or current draft<textarea value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="Paste a draft here to rewrite, summarize, correct, or translate…" className="mt-1.5 min-h-36 w-full resize-y rounded-xl border bg-background/60 p-3 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/30" /></label></div>
      <div className="flex flex-wrap gap-2 border-t p-3">{actions.map((action) => <Button key={action} size="sm" variant={action === "Write" ? "brand" : "outline"} disabled={busy || !(input.trim() || draft.trim())} onClick={() => void run(action)}>{action}</Button>)}</div>
    </Panel>
    {answer ? <Result answer={answer} error={error} busy={busy} edited={draft} onEdit={setDraft} save={() => saveAnswer(draft, `${kind} draft`)} /> : error || busy ? <Result answer="" error={error} busy={busy} /> : null}
    {draft ? <div className="flex gap-2"><Button size="sm" variant="outline" onClick={() => void navigator.clipboard.writeText(draft).then(() => toast("Copied document", "success"))}><Copy className="size-3.5" />Copy</Button><Button size="sm" variant="outline" onClick={() => download(`${kind.toLowerCase()}-draft.md`, draft, "text/markdown;charset=utf-8")}><Download className="size-3.5" />Download</Button></div> : null}
  </div>;
}

function LearningWorkspace({ busy, answer, error, input, setInput, invoke, saveAnswer, quiz, picked, setPicked, storageKey, taskLabel }: { busy: boolean; answer: string; error: string; input: string; setInput: (value: string) => void; invoke: (task: string, prompt: string, context?: string) => Promise<string | null>; saveAnswer: (content?: string, title?: string) => void; quiz: Quiz | null; picked: number | null; setPicked: (picked: number | null) => void; storageKey: string; taskLabel: string }) {
  const [level, setLevel] = useState("Beginner"); const [progress, setProgress] = useState({ answered: 0, correct: 0 });
  const [studentAnswer, setStudentAnswer] = useState("");
  useEffect(() => { try { const value = localStorage.getItem(`${storageKey}:progress`); if (value) {
    // Hydrate after the server render so localStorage cannot cause a hydration mismatch.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setProgress(JSON.parse(value));
  } } catch { /* optional */ } }, [storageKey]);
  const record = (correct: boolean) => setProgress((previous) => { const next = { answered: previous.answered + 1, correct: previous.correct + (correct ? 1 : 0) }; localStorage.setItem(`${storageKey}:progress`, JSON.stringify(next)); return next; });
  const topic = input.trim(); const context = `Current level: ${level}. Topic: ${topic || "the topic from the last turn"}.`;
  return <div className="grid gap-4 xl:grid-cols-[minmax(17rem,.72fr)_minmax(0,1.5fr)]">
    <Panel title="Study plan" detail="Progress saved on this device"><div className="space-y-4 p-4"><label className="block text-xs font-medium">Difficulty<select value={level} onChange={(event) => setLevel(event.target.value)} className="mt-1.5 h-10 w-full rounded-xl border bg-background px-3 text-sm">{["Beginner", "Intermediate", "Advanced"].map((item) => <option key={item}>{item}</option>)}</select></label><label className="block text-xs font-medium">What are you learning?<textarea value={input} onChange={(event) => setInput(event.target.value)} placeholder="e.g. Photosynthesis or adding fractions" className="mt-1.5 min-h-24 w-full resize-y rounded-xl border bg-background p-3 text-sm" /></label><Button className="w-full" variant="brand" disabled={busy || !topic} onClick={() => void invoke("tutor", `Teach me ${topic} step by step. Start with the prerequisites, explain one concept, show a worked example, then ask me one question. Do not skip reasoning.`, context)}>Learn this topic <ArrowRight className="size-4" /></Button><div className="rounded-xl border bg-background/60 p-4"><div className="flex items-baseline justify-between"><span className="text-sm font-medium">Practice progress</span><span className="text-xs text-muted-foreground">{progress.answered} answered</span></div><div className="mt-2 h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-brand transition-all" style={{ width: `${progress.answered ? (progress.correct / progress.answered) * 100 : 0}%` }} /></div><p className="mt-2 text-xs text-muted-foreground">{progress.correct} correct · {progress.answered - progress.correct} to revisit</p></div><Button size="sm" variant="outline" onClick={() => saveAnswer(answer, "Learning notes")} disabled={!answer}><Bookmark className="size-3.5" />Save notes</Button></div></Panel>
    <div className="space-y-4"><Panel title="Practice" detail="Generate one question, pick an option, then review the explanation"><div className="flex flex-wrap gap-2 p-4"><Button variant="outline" size="sm" disabled={busy || !topic} onClick={() => void invoke("practice", `Create one practice question about ${topic}. Give a hint separately, then ask the student to answer without revealing the solution.`, context)}>Practice question</Button><Button variant="brand" size="sm" disabled={busy || !topic} onClick={() => void invoke("quiz", `Create one four-option multiple-choice quiz question about ${topic} at ${level} level. Return a concise explanation. Keep the answer hidden in the response; the app renders options and checks selection.`, context)}>Take a quiz</Button></div>
      {quiz ? <div className="space-y-3 border-t p-4"><h3 className="font-medium">{quiz.question}</h3><div className="grid gap-2">{quiz.options.map((option, index) => <button key={option} disabled={picked !== null} onClick={() => { setPicked(index); record(index === quiz.answerIndex); }} className={cn("rounded-xl border p-3 text-left text-sm transition hover:bg-accent disabled:cursor-default", picked === index && (index === quiz.answerIndex ? "border-emerald-500 bg-emerald-500/10" : "border-destructive bg-destructive/5"), picked !== null && index === quiz.answerIndex && "border-emerald-500 bg-emerald-500/10")}>{String.fromCharCode(65 + index)}. {option}</button>)}</div>{picked !== null ? <p role="status" className="rounded-lg bg-accent/60 p-3 text-sm"><strong>{picked === quiz.answerIndex ? "Correct." : "Not quite."}</strong> {quiz.explanation}</p> : null}</div> : null}
      {taskLabel === "practice" && answer ? <div className="space-y-2 border-t p-4"><label htmlFor="student-answer" className="block text-xs font-medium">Your answer</label><textarea id="student-answer" value={studentAnswer} onChange={(event) => setStudentAnswer(event.target.value)} placeholder="Try the question before asking for feedback…" className="min-h-20 w-full rounded-xl border bg-background p-3 text-sm"/><Button size="sm" variant="outline" disabled={busy || !studentAnswer.trim()} onClick={() => void invoke("check practice answer", `Evaluate my answer to the last practice question. Be clear about what is correct, fix any error, and give one next step. My answer: ${studentAnswer}`, `${context}\n\nPrevious tutor question and answer: ${answer}`)}>Check my answer</Button></div> : null}
    </Panel><Result answer={answer && !quiz ? answer : ""} error={error} busy={busy} save={() => saveAnswer(answer, "Learning notes")} /></div>
  </div>;
}

function MathWorkspace({ busy, answer, error, input, setInput, invoke, saveAnswer }: { busy: boolean; answer: string; error: string; input: string; setInput: (value: string) => void; invoke: (task: string, prompt: string, context?: string) => Promise<string | null>; saveAnswer: (content?: string, title?: string) => void }) {
  const [expression, setExpression] = useState("(3 + 5)^2 / 4"); const [functionExpression, setFunctionExpression] = useState("x^2 - 4");
  const [calculation, setCalculation] = useState<{ value: number | null; error: string } | null>(null);
  const points = useMemo(() => { try { return graphExpression(functionExpression); } catch { return []; } }, [functionExpression]);
  const table = [-2, -1, 0, 1, 2].flatMap((x) => { try { return [{ x, y: calculateExpression(functionExpression, { x }) }]; } catch { return []; } });
  return <div className="space-y-4">
    <Panel title="Step-by-step solver" detail="Ask Orrera for a derivation, proof, or explanation; review each step."><div className="p-4"><textarea aria-label="Math problem" value={input} onChange={(event) => setInput(event.target.value)} placeholder="Solve 2x + 5 = 13 and explain each step…" className="min-h-28 w-full resize-y rounded-xl border bg-background/60 p-3 text-sm" /><div className="mt-3 flex flex-wrap gap-2"><Button variant="brand" disabled={busy || !input.trim()} onClick={() => void invoke("solve with steps", `Solve this carefully. Show the equation, justify each transformation, and verify the final answer: ${input}`)}><Sparkles className="size-3.5" />Solve step by step</Button><Button size="sm" variant="outline" disabled={!answer} onClick={() => saveAnswer(answer, "Math solution")}><Bookmark className="size-3.5" />Save solution</Button></div></div></Panel>
    <div className="grid gap-4 lg:grid-cols-2"><Panel title="Local calculator" detail="Safe arithmetic and common math functions, evaluated in this browser."><div className="space-y-3 p-4"><div className="flex gap-2"><input aria-label="Arithmetic expression" value={expression} onChange={(event) => setExpression(event.target.value)} className="min-w-0 flex-1 rounded-xl border bg-background px-3 py-2 font-mono text-sm" /><Button onClick={() => { try { setCalculation({ value: calculateExpression(expression), error: "" }); } catch (caught) { setCalculation({ value: null, error: caught instanceof Error ? caught.message : "Invalid expression." }); } }}>Calculate</Button></div>{calculation ? <div role={calculation.error ? "alert" : "status"} className={cn("rounded-xl border p-3 text-sm", calculation.error ? "border-destructive/30 text-destructive" : "text-foreground")}>{calculation.error || <><span className="text-xs text-muted-foreground">Calculated locally</span><strong className="ml-2 font-mono">{calculation.value}</strong></>}</div> : <p className="text-xs text-muted-foreground">Allowed: + − × ÷ ^ %, parentheses, x, π, e, sqrt, trig, log, min, max.</p>}<p className="text-[11px] text-muted-foreground">Assignments, properties, arbitrary functions, and units are rejected.</p></div></Panel>
      <Panel title="Function graph and table" detail="Enter a safe function of x; points are calculated locally."><div className="space-y-2 p-3"><input aria-label="Function of x" value={functionExpression} onChange={(event) => setFunctionExpression(event.target.value)} className="w-full rounded-lg border bg-background px-3 py-2 font-mono text-sm" /><div className="h-56"><FunctionChart points={points} /></div><div className="flex flex-wrap gap-2">{table.map(({ x, y }) => <span key={x} className="rounded-lg border bg-background px-2 py-1 font-mono text-[11px]">x={x}: {Number(y.toFixed(3))}</span>)}</div></div></Panel></div>
    <Result answer={answer} error={error} busy={busy} />
  </div>;
}

function CreativeWorkspace({ busy, answer, error, input, setInput, invoke, saveAnswer }: { busy: boolean; answer: string; error: string; input: string; setInput: (value: string) => void; invoke: (task: string, prompt: string, context?: string) => Promise<string | null>; saveAnswer: (content?: string, title?: string) => void }) {
  const actions = ["Brainstorm ideas", "Story premise", "Build characters", "Create outline", "Refine this idea", "Write a scene"];
  const [draft, setDraft] = useState("");
  const run = async (action: string) => { const seed = input.trim() || draft.trim(); const result = await invoke(action.toLowerCase(), seed ? `${action}: ${seed}. Give original, distinct options and preserve the intent.` : `${action}: create a surprising starting set across a few genres.`, draft ? `Current editable idea or draft:\n${draft}` : undefined); if (result) setDraft(result); };
  const runPrompt = async (prompt: string) => { setInput(prompt); const result = await invoke("refine idea", prompt, draft ? `Current editable idea or draft:\n${draft}` : undefined); if (result) setDraft(result); };
  return <div className="space-y-4"><Panel title="Spark board" detail="Add a seed, constraint, audience, mood, or half-formed thought."><div className="p-4"><textarea aria-label="Creative idea" value={input} onChange={(event) => setInput(event.target.value)} placeholder="A botanist discovers that a rare flower blooms only near abandoned radio towers…" className="min-h-36 w-full resize-y rounded-xl border bg-background/60 p-3 text-sm"/><div className="mt-3 flex flex-wrap gap-2">{actions.map((action, index) => <Button key={action} variant={index === 0 ? "brand" : "outline"} size="sm" disabled={busy} onClick={() => run(action)}>{action}</Button>)}</div></div></Panel>
    {answer ? <Result answer={answer} error={error} busy={busy} edited={draft || answer} onEdit={setDraft} save={() => saveAnswer(draft || answer, "Creative notes")} /> : <Result answer="" error={error} busy={busy} />}
    <div className="grid gap-3 sm:grid-cols-3">{[{ title: "Make it specific", prompt: "Give me three unexpected directions, not generic suggestions." }, { title: "Add a constraint", prompt: "Explore this idea as a 100-word story with a hopeful ending." }, { title: "Find the core", prompt: "Help me identify the emotional center and strongest image in this idea." }].map(({ title, prompt }) => <button key={title} disabled={busy} onClick={() => void runPrompt(`${input.trim()}\n\n${prompt}`.trim())} className="rounded-xl border bg-card/60 p-3 text-left text-xs text-muted-foreground hover:bg-accent/50 disabled:opacity-60"><span className="block font-medium text-foreground">{title}</span><span className="mt-1 block">{prompt}</span></button>)}</div>
  </div>;
}
