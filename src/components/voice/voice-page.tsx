"use client";

import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { AudioLines, Check, CircleAlert, LoaderCircle, Mic, MicOff, Radio, RotateCcw, Send, Sparkles, Square, Telescope, X } from "@/components/icons";
import { MarkdownContent } from "@/components/chat/markdown";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { PageShell } from "@/components/pages/page-shell";
import { SpeechPreferences, SpeechReplyControls } from "./speech-controls";
import { useShellData } from "@/components/shell/shell-context";
import { BRAND } from "@/config/brand";
import { ChatClientError, streamChat } from "@/lib/chat/client";
import { newId } from "@/lib/chat/ids";
import { chatStore } from "@/lib/chat/store";
import type { HistoryMessage } from "@/lib/chat/history";
import { useDictation } from "@/lib/ui/use-dictation";
import { speakText, stopSpeech } from "@/lib/ui/speech-playback";
import { modelPref, voicePreferencesPref } from "@/lib/prefs";
import { usePref } from "@/lib/use-pref";
import { useGeminiLive, type LivePhase } from "@/lib/voice/use-gemini-live";
import { LIVE_VOICES, type LiveVoice } from "@/lib/voice/live-config";

type VoiceTurn = { id: string; role: "user" | "model"; content: string };
type ActiveTurn = { question: string; answer: string; status: "streaming" | "error" | "stopped"; error?: string };
type VoiceMode = "realtime" | "dictation";

function readSavedTurns(key: string): VoiceTurn[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? "null");
    if (!Array.isArray(value)) return [];
    return value.flatMap((item): VoiceTurn[] => {
      if (typeof item !== "object" || item === null) return [];
      const turn = item as Partial<VoiceTurn>;
      return typeof turn.id === "string" && (turn.role === "user" || turn.role === "model") && typeof turn.content === "string"
        ? [{ id: turn.id, role: turn.role, content: turn.content.slice(0, 32_000) }]
        : [];
    }).slice(-40);
  } catch {
    return [];
  }
}

function liveStatus(phase: LivePhase) {
  if (phase === "connecting") return "Connecting securely";
  if (phase === "listening") return "Listening · speak naturally";
  if (phase === "processing") return "Understanding your words";
  if (phase === "speaking") return "Orrera is speaking · interrupt any time";
  if (phase === "disconnected") return "Connection interrupted";
  if (phase === "error") return "Needs attention";
  return "Ready when you are";
}

function WaveOrb({ phase }: { phase: LivePhase }) {
  return (
    <div className={`voice-orb voice-orb--${phase}`} aria-hidden="true">
      <span className="voice-orb__halo" />
      <span className="voice-orb__ring voice-orb__ring--one" />
      <span className="voice-orb__ring voice-orb__ring--two" />
      <span className="voice-orb__core"><AudioLines className="size-9" strokeWidth={1.35} /></span>
      <span className="voice-orb__bars">{Array.from({ length: 19 }, (_, index) => <i key={index} style={{ "--voice-bar-index": index } as CSSProperties} />)}</span>
    </div>
  );
}

function stateBadge(phase: LivePhase) {
  if (phase === "listening") return <Badge variant="outline" className="gap-1.5 border-jade/20 bg-jade/5 text-jade"><span className="size-1.5 rounded-full bg-jade" />LIVE</Badge>;
  if (phase === "speaking") return <Badge variant="outline" className="gap-1.5 border-amber/25 bg-amber/5 text-amber"><AudioLines className="size-3.5" />VOICE OUT</Badge>;
  if (phase === "processing" || phase === "connecting") return <Badge variant="outline" className="gap-1.5"><LoaderCircle className="size-3.5 animate-spin" />{phase === "processing" ? "THINKING" : "CONNECTING"}</Badge>;
  if (phase === "disconnected" || phase === "error") return <Badge variant="outline" className="gap-1.5 border-destructive/30 text-destructive"><CircleAlert className="size-3.5" />OFFLINE</Badge>;
  return <Badge variant="outline" className="gap-1.5"><Radio className="size-3.5" />READY</Badge>;
}

export function VoicePage() {
  const { user, models, status } = useShellData();
  const live = useGeminiLive();
  const speechPreferences = usePref(voicePreferencesPref);
  const selectedModel = usePref(modelPref);
  const [mode, setMode] = useState<VoiceMode>("realtime");
  const [liveVoice, setLiveVoice] = useState<LiveVoice>("Kore");
  const [draft, setDraft] = useState("");
  const [turns, setTurns] = useState<VoiceTurn[]>([]);
  const [loadedKey, setLoadedKey] = useState("");
  const [activeTurn, setActiveTurn] = useState<ActiveTurn | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const requestRef = useRef<AbortController | null>(null);
  const recordingStartRef = useRef("");
  const transcriptAreaRef = useRef<HTMLTextAreaElement>(null);
  const storageKey = `${BRAND.storageNamespace}:voice:${user.id ?? "guest"}:v1`;
  const loaded = loadedKey === storageKey;
  const currentModel = models.find((model) => model.id === selectedModel) ?? models[0];

  useEffect(() => {
    const saved = readSavedTurns(storageKey);
    // Browser-only history is hydrated after the first paint to keep server and client markup aligned.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTurns(saved);
    setLoadedKey(storageKey);
  }, [storageKey]);

  useEffect(() => {
    if (!loaded) return;
    try { localStorage.setItem(storageKey, JSON.stringify(turns.slice(-40))); }
    catch { /* Keep the active voice conversation in memory if storage is unavailable. */ }
  }, [loaded, storageKey, turns]);

  const onRecognizedText = useCallback((phrase: string) => {
    if (!phrase) return;
    setDraft((current) => current && !/\s$/.test(current) ? `${current} ${phrase}` : `${current}${phrase}`);
  }, []);
  const dictation = useDictation(onRecognizedText, () => { recordingStartRef.current = draft; });

  useEffect(() => {
    const area = transcriptAreaRef.current;
    if (!area) return;
    area.style.height = "auto";
    area.style.height = `${Math.min(area.scrollHeight, 240)}px`;
  }, [draft, dictation.interim]);

  const history = useMemo<HistoryMessage[]>(() => turns.slice(-8).map((turn) => ({ role: turn.role, content: turn.content.slice(-8_000) })), [turns]);
  const unavailable = !status.ai || (status.preview && !status.localChat);
  const liveUnavailable = !status.gemini || (status.preview && !status.localChat);

  const sendTranscript = async () => {
    const question = draft.trim();
    if (!question || busy || unavailable) return;
    dictation.stop();
    stopSpeech();
    setError("");
    setNotice("");
    setDraft("");
    setBusy(true);
    setActiveTurn({ question, answer: "", status: "streaming" });
    const controller = new AbortController();
    requestRef.current = controller;
    const messages = [...history, { role: "user" as const, content: question }];
    let answer = "";
    try {
      for await (const event of streamChat({ messages, ...(currentModel ? { model: currentModel.id } : {}), signal: controller.signal })) {
        if (event.type === "text") {
          answer += event.text;
          setActiveTurn({ question, answer, status: "streaming" });
        } else if (event.type === "error") {
          throw new ChatClientError(event.code, event.message);
        } else if (event.type === "done") {
          const userTurn: VoiceTurn = { id: newId(), role: "user", content: question };
          const modelTurn: VoiceTurn = { id: newId(), role: "model", content: answer };
          setTurns((previous) => [...previous, userTurn, modelTurn].slice(-40));
          setActiveTurn(null);
          if (answer && speechPreferences.autoPlay) speakText(modelTurn.id, answer, speechPreferences);
        }
      }
    } catch (caught) {
      const aborted = controller.signal.aborted || (caught instanceof Error && caught.name === "AbortError");
      if (!aborted) {
        const message = caught instanceof Error ? caught.message : "Orrera could not answer this voice message. Try again.";
        setError(message);
        setActiveTurn({ question, answer, status: "error", error: message });
      } else if (answer) {
        setActiveTurn({ question, answer, status: "stopped" });
      } else {
        setActiveTurn(null);
      }
    } finally {
      if (requestRef.current === controller) requestRef.current = null;
      setBusy(false);
    }
  };

  const stopTextResponse = () => {
    requestRef.current?.abort();
  };

  const cancelDictation = () => {
    dictation.cancel();
    setDraft(recordingStartRef.current);
  };

  const clearHistory = () => {
    if (busy) return;
    setTurns([]);
    setActiveTurn(null);
    setError("");
    setNotice("Voice chat history cleared from this browser.");
  };

  const saveToLibrary = (turn: VoiceTurn) => {
    const saved = chatStore.toggleSaved({ key: `voice:${turn.id}`, kind: "response", title: "Voice conversation response", content: turn.content });
    setNotice(saved ? "Saved to Library." : "Removed from Library.");
  };

  const liveActive = ["connecting", "listening", "processing", "speaking"].includes(live.phase);
  const liveButtonLabel = live.phase === "connecting" ? "Connecting to Orrera Live" : liveActive ? "End live conversation" : live.phase === "disconnected" && live.sessionHandle ? "Reconnect to conversation" : "Start live conversation";
  const startOrStopLive = () => {
    if (liveActive) live.stop();
    else if (live.phase === "disconnected" && live.sessionHandle) void live.reconnect(liveVoice);
    else void live.start(liveVoice);
  };

  return (
    <PageShell
      title="Voice studio"
      description="Talk naturally with Orrera Live, or record a message, edit the transcript, and send it through Orrera Cascade v1."
      actions={<Link href="/" className="inline-flex h-9 items-center gap-2 rounded-xl border bg-card px-3 text-sm text-muted-foreground transition hover:text-foreground"><Telescope className="size-4" />Back to chat</Link>}
    >
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card/60 p-2">
        <div role="tablist" aria-label="Voice mode" className="inline-flex rounded-xl bg-surface p-1">
          <button type="button" role="tab" aria-selected={mode === "realtime"} onClick={() => setMode("realtime")} className={`inline-flex h-10 items-center gap-2 rounded-lg px-3 text-sm font-medium transition ${mode === "realtime" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}><Radio className="size-4" />Live conversation</button>
          <button type="button" role="tab" aria-selected={mode === "dictation"} onClick={() => setMode("dictation")} className={`inline-flex h-10 items-center gap-2 rounded-lg px-3 text-sm font-medium transition ${mode === "dictation" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}><Mic className="size-4" />Dictation chat</button>
        </div>
        <SpeechPreferences />
      </div>

      {mode === "realtime" ? (
        <section aria-label="Real-time Orrera voice conversation" className="overflow-hidden rounded-[2rem] border bg-card/75 shadow-surface">
          <div className="grid min-h-[34rem] lg:grid-cols-[minmax(0,1fr)_minmax(18rem,0.8fr)]">
            <div className="relative flex flex-col items-center justify-center overflow-hidden border-b bg-[radial-gradient(ellipse_at_50%_46%,color-mix(in_oklch,var(--jade-fill)_48%,transparent),transparent_52%)] px-5 py-10 lg:border-b-0 lg:border-r">
              <div className="absolute inset-0 opacity-55" aria-hidden="true"><span className="voice-starlight voice-starlight--one" /><span className="voice-starlight voice-starlight--two" /><span className="voice-starlight voice-starlight--three" /></div>
              <div className="relative z-10 flex w-full max-w-md flex-col items-center text-center">
                <div className="mb-3 flex items-center gap-2">{stateBadge(live.phase)}<span className="text-xs text-muted-foreground">{liveStatus(live.phase)}</span></div>
                <WaveOrb phase={live.phase} />
                <h2 className="mt-3 font-display text-3xl tracking-tight">A voice with room to think.</h2>
                <p className="mt-2 max-w-sm text-sm leading-relaxed text-muted-foreground">Orrera listens and responds with live audio. Speak over a reply to interrupt it naturally.</p>
                <label className="mt-5 flex items-center gap-2 text-xs text-muted-foreground">Orrera voice
                  <select value={liveVoice} onChange={(event) => setLiveVoice(event.target.value as LiveVoice)} disabled={liveActive} className="h-9 rounded-lg border bg-card px-2.5 text-sm text-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40">
                    {LIVE_VOICES.map((voice) => <option key={voice} value={voice}>{voice}</option>)}
                  </select>
                </label>
                <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
                  <Button size="lg" variant={liveActive ? "destructive" : "brand"} disabled={!live.supported || liveUnavailable || live.phase === "connecting"} onClick={startOrStopLive} className="min-w-56 rounded-full">
                    {live.phase === "connecting" ? <LoaderCircle className="animate-spin" /> : liveActive ? <Square className="size-3.5 fill-current" /> : live.phase === "disconnected" ? <RotateCcw /> : <Mic />}{liveButtonLabel}
                  </Button>
                </div>
                {!live.supported ? <p role="status" className="mt-4 max-w-sm text-xs text-amber">Live voice needs a secure page and browser support for microphone capture, WebSocket, and Web Audio. Try current Chrome, Edge, or Safari on localhost or HTTPS.</p> : null}
                {liveUnavailable ? <p role="status" className="mt-4 max-w-sm text-xs text-amber">Orrera Live voice is not enabled for this session. Dictation chat remains available with Orrera Cascade v1.</p> : null}
                {live.error ? <p role="alert" className="mt-4 inline-flex max-w-lg items-start gap-2 rounded-xl border border-destructive/20 bg-destructive/5 px-3 py-2 text-left text-xs text-destructive"><CircleAlert className="mt-0.5 size-3.5 shrink-0" />{live.error}</p> : null}
                <div className="mt-6 flex flex-wrap justify-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground"><span>Browser microphone stays local until you start</span><span>·</span><span>Live audio streams directly over a secure connection</span></div>
              </div>
            </div>
            <div className="flex min-h-72 flex-col bg-background/50">
              <div className="flex items-center justify-between border-b px-5 py-4">
                <div><h3 className="text-sm font-semibold">Live transcript</h3><p className="mt-0.5 text-xs text-muted-foreground">Orrera transcribes both sides of the conversation.</p></div>
                {live.transcripts.length ? <Button variant="ghost" size="sm" onClick={() => live.clearTranscripts()}>Clear</Button> : null}
              </div>
              <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4" aria-live="polite" aria-relevant="additions text">
                {live.transcripts.length === 0 ? <div className="flex h-full min-h-56 flex-col items-center justify-center text-center"><span className="flex size-11 items-center justify-center rounded-2xl border bg-card text-jade"><AudioLines className="size-5" /></span><p className="mt-3 text-sm font-medium">Your conversation will appear here</p><p className="mt-1 max-w-56 text-xs text-muted-foreground">Start Live voice, then say hello or ask a question.</p></div> : live.transcripts.map((turn) => (
                  <div key={turn.id} className={`max-w-[92%] ${turn.role === "user" ? "ml-auto text-right" : "mr-auto"}`}>
                    <span className="mb-1 block text-[10px] font-medium uppercase tracking-wider text-muted-foreground">{turn.role === "user" ? "You · audio input" : "Orrera · live audio"}</span>
                    <p className={`rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${turn.role === "user" ? "rounded-br-md bg-surface-2 text-foreground" : "rounded-bl-md border bg-card text-foreground"}`}>{turn.text}</p>
                  </div>
                ))}
                {live.phase === "processing" ? <p role="status" className="flex items-center gap-2 text-xs text-muted-foreground"><span className="thinking-dot" />Orrera is listening and forming a reply…</p> : null}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t px-5 py-3 text-[11px] text-muted-foreground"><span>Orrera Live · Native bidirectional audio · Session continuity uses short-lived tokens</span><span>Live voice preview · Provider usage may be billed</span></div>
        </section>
      ) : (
        <section aria-label="Editable voice dictation chat" className="grid gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(17rem,0.65fr)]">
          <div className="min-w-0 rounded-[2rem] border bg-card/75 p-4 shadow-surface sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div><div className="flex items-center gap-2"><Mic className="size-4 text-jade" /><h2 className="text-base font-semibold">Record, review, send</h2></div><p className="mt-1 text-sm text-muted-foreground">Browser speech recognition makes an editable transcript. You choose what to send to Orrera.</p></div>
              <div className="flex items-center gap-2"><Badge variant="outline">{currentModel?.label ?? "Orrera Cascade v1"}</Badge>{turns.length ? <Button variant="ghost" size="sm" onClick={clearHistory} disabled={busy}>Clear history</Button> : null}</div>
            </div>

            <div className="mt-5 flex min-h-48 flex-col gap-3 overflow-y-auto rounded-2xl border bg-background/65 p-4 sm:min-h-64">
              {turns.length === 0 && !activeTurn ? <div className="m-auto max-w-sm py-8 text-center"><span className="mx-auto flex size-11 items-center justify-center rounded-2xl border bg-card text-jade"><AudioLines className="size-5" /></span><p className="mt-3 text-sm font-medium">A quieter way to chat</p><p className="mt-1 text-xs leading-relaxed text-muted-foreground">Speak, fix the transcript if needed, and send it through Orrera Cascade v1.</p></div> : null}
              {turns.map((turn) => turn.role === "user" ? (
                <div key={turn.id} className="ml-auto max-w-[90%] rounded-2xl rounded-br-md bg-surface-2 px-3.5 py-2.5 text-sm leading-relaxed">{turn.content}</div>
              ) : (
                <article key={turn.id} className="mr-auto max-w-[95%] rounded-2xl rounded-bl-md border bg-card px-3.5 py-3 text-sm"><MarkdownContent text={turn.content} messageId={turn.id} conversationId="voice-workspace" /><div className="mt-2 flex items-center gap-1 border-t pt-1"><SpeechReplyControls id={turn.id} text={turn.content} compact /><Button variant="ghost" size="icon-sm" aria-label="Save response to Library" title="Save response" onClick={() => saveToLibrary(turn)}><Check /></Button></div></article>
              ))}
              {activeTurn ? <><div className="ml-auto max-w-[90%] rounded-2xl rounded-br-md bg-surface-2 px-3.5 py-2.5 text-sm leading-relaxed">{activeTurn.question}</div><article aria-busy={activeTurn.status === "streaming"} className="mr-auto max-w-[95%] rounded-2xl rounded-bl-md border bg-card px-3.5 py-3 text-sm">{activeTurn.answer ? <MarkdownContent text={activeTurn.answer} messageId="voice-live-answer" conversationId="voice-workspace" streaming={activeTurn.status === "streaming"} /> : activeTurn.status === "streaming" ? <p className="flex items-center gap-2 text-xs text-muted-foreground"><LoaderCircle className="size-3.5 animate-spin" />Orrera is preparing a reply…</p> : null}{activeTurn.error ? <p role="alert" className="mt-2 text-xs text-destructive">{activeTurn.error}</p> : null}{activeTurn.status === "stopped" ? <p className="mt-2 text-xs text-muted-foreground">Response stopped.</p> : null}</article></> : null}
            </div>

            <label htmlFor="voice-transcript" className="mt-5 block text-sm font-medium">Your transcript <span className="ml-1 font-normal text-muted-foreground">· editable before sending</span></label>
            <textarea ref={transcriptAreaRef} id="voice-transcript" value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="Type here, or start dictation and speak…" maxLength={32_000} disabled={busy} className="mt-2 min-h-28 w-full resize-none rounded-2xl border bg-background px-4 py-3 text-sm leading-relaxed outline-none transition focus-visible:ring-[3px] focus-visible:ring-ring/40 disabled:opacity-60" />
            <AnimatePresence initial={false}>{dictation.interim ? <motion.p initial={{ opacity: 0, y: -3 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="-mt-1 text-xs text-muted-foreground"><span className="mr-1 inline-block size-1.5 animate-pulse rounded-full bg-destructive" />Listening: {dictation.interim}</motion.p> : null}</AnimatePresence>
            {dictation.error ? <p role="alert" className="mt-2 flex items-start gap-2 rounded-xl border border-destructive/20 bg-destructive/5 px-3 py-2 text-xs text-destructive"><CircleAlert className="mt-0.5 size-3.5 shrink-0" />{dictation.error === "denied" ? "Microphone permission was denied. Allow microphone access in your browser settings, then try again." : dictation.error === "unavailable" ? "No microphone is available. Connect a microphone and try again." : "Speech recognition could not start. Check your network and microphone permissions."}</p> : null}
            {error && !activeTurn?.error ? <p role="alert" className="mt-2 text-xs text-destructive">{error}</p> : null}
            {notice ? <p role="status" className="mt-2 text-xs text-muted-foreground">{notice}</p> : null}

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Button variant={dictation.listening ? "destructive" : "outline"} onClick={dictation.listening ? dictation.stop : dictation.start} disabled={!dictation.supported || busy}>
                  {dictation.listening ? <MicOff /> : <Mic />}{dictation.listening ? "Stop recording" : "Start dictation"}
                </Button>
                {dictation.listening ? <Button variant="ghost" onClick={cancelDictation} disabled={busy}><X />Cancel recording</Button> : null}
                {!dictation.supported ? <span className="text-xs text-amber">Speech recognition is not supported in this browser.</span> : null}
              </div>
              {busy ? <Button variant="outline" onClick={stopTextResponse}><Square className="size-3.5 fill-current" />Stop reply</Button> : <Button variant="brand" onClick={sendTranscript} disabled={!draft.trim() || unavailable || dictation.listening}><Send />Send to Orrera</Button>}
            </div>
            {unavailable ? <p role="status" className="mt-3 rounded-xl border border-amber/25 bg-amber/5 p-3 text-xs text-muted-foreground">Orrera is not configured for this session. Add an AI provider key and restart the app, or sign in to the connected account.</p> : null}
          </div>

          <aside className="space-y-4">
            <div className="rounded-3xl border bg-gradient-to-br from-jade-fill/15 via-card to-amber-fill/10 p-5">
              <span className="flex size-10 items-center justify-center rounded-2xl border bg-card text-jade shadow-sm"><Sparkles className="size-5" /></span>
              <h3 className="mt-4 font-display text-2xl">Your words, on your terms.</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">Dictation uses your browser’s speech recognition. Read and edit the transcript before anything is sent.</p>
              <div className="mt-4 grid gap-2 text-xs text-muted-foreground"><p className="flex items-center gap-2"><Check className="size-3.5 text-jade" />The transcript stays editable</p><p className="flex items-center gap-2"><Check className="size-3.5 text-jade" />Send uses the selected chat model</p><p className="flex items-center gap-2"><Check className="size-3.5 text-jade" />History stays in this browser</p></div>
            </div>
            <div className="rounded-3xl border bg-card/70 p-5"><h3 className="text-sm font-semibold">Live mode is different</h3><p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">Orrera Live streams microphone audio and plays native audio responses as they arrive. It does not use browser dictation or speech synthesis.</p><Button variant="outline" className="mt-4" onClick={() => setMode("realtime")}><Radio />Open Live conversation</Button></div>
            <Link href="/research" className="flex items-center gap-3 rounded-2xl border bg-card/70 p-4 text-sm transition hover:border-jade/30 hover:bg-card"><span className="flex size-9 items-center justify-center rounded-xl bg-surface text-muted-foreground"><Telescope className="size-4" /></span><span className="min-w-0 flex-1"><span className="block font-medium">Need current facts?</span><span className="mt-0.5 block text-xs text-muted-foreground">Deep Research searches and cites live sources.</span></span><span aria-hidden="true" className="text-muted-foreground">↗</span></Link>
          </aside>
        </section>
      )}

      {live.phase === "disconnected" && live.sessionHandle ? <div className="sr-only" role="status">You can reconnect and Orrera will resume the Live session.</div> : null}
    </PageShell>
  );
}
