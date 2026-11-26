"use client";

import { AudioLines, Pause, Play, Square, Volume2 } from "@/components/icons";
import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { voicePreferencesPref } from "@/lib/prefs";
import { useSpeechPlayback } from "@/lib/ui/use-speech-playback";
import { speakText, pauseSpeech, resumeSpeech, stopSpeech } from "@/lib/ui/speech-playback";
import { usePref } from "@/lib/use-pref";

export function SpeechReplyControls({ id, text, compact = false }: { id: string; text: string; compact?: boolean }) {
  const state = useSpeechPlayback();
  const preferences = usePref(voicePreferencesPref);
  const active = state.messageId === id;
  const reportedErrorRef = useRef("");

  useEffect(() => {
    if (active && state.error && state.error !== reportedErrorRef.current) {
      reportedErrorRef.current = state.error;
      toast(state.error, "error");
    }
  }, [active, state.error]);

  const play = () => {
    if (active && state.status === "speaking") pauseSpeech();
    else if (active && state.status === "paused") resumeSpeech();
    else if (!speakText(id, text, preferences)) toast("Speech playback isn't supported in this browser", "error");
  };

  return (
    <span className="inline-flex items-center gap-0.5">
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={active && state.status === "speaking" ? "Pause response audio" : active && state.status === "paused" ? "Resume response audio" : "Play response audio"}
        title={active && state.status === "speaking" ? "Pause audio" : active && state.status === "paused" ? "Resume audio" : "Play audio"}
        disabled={!state.supported}
        onClick={play}
      >
        {active && state.status === "speaking" ? <Pause /> : active && state.status === "paused" ? <Play /> : <AudioLines />}
      </Button>
      {active && state.status !== "idle" ? (
        <Button variant="ghost" size="icon-sm" aria-label="Stop response audio" title="Stop audio" onClick={stopSpeech}>
          <Square className="size-3.5 fill-current" />
        </Button>
      ) : null}
      {compact ? null : state.error ? <span role="status" className="ml-1 max-w-64 text-xs text-destructive">{state.error}</span> : null}
    </span>
  );
}

export function SpeechPreferences() {
  const state = useSpeechPlayback();
  const preferences = usePref(voicePreferencesPref);
  const set = (next: Partial<typeof preferences>) => voicePreferencesPref.set({ ...preferences, ...next });
  const voices = state.voices;

  return (
    <section aria-label="Speech playback settings" className="grid gap-4 rounded-2xl border bg-card/65 p-4 sm:grid-cols-[1fr_1.2fr_1fr] sm:items-end">
      <label className="flex min-h-10 items-center gap-3 text-sm">
        <input type="checkbox" checked={preferences.autoPlay} onChange={(event) => set({ autoPlay: event.target.checked })} className="size-4 accent-[var(--jade-ink)]" />
        <span><span className="block font-medium">Auto-play replies</span><span className="block text-xs text-muted-foreground">Use your browser voice after answers finish</span></span>
      </label>
      <label className="block text-sm">
        <span className="mb-1.5 block font-medium">Browser voice</span>
        <select value={preferences.voice} onChange={(event) => set({ voice: event.target.value })} disabled={!state.supported || voices.length === 0} className="h-10 w-full rounded-xl border bg-background px-3 text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40">
          <option value="">System default</option>
          {voices.map((voice) => <option key={`${voice.name}:${voice.lang}`} value={voice.name}>{voice.name} · {voice.lang}</option>)}
        </select>
      </label>
      <label className="block text-sm">
        <span className="mb-1.5 flex items-center justify-between font-medium"><span>Speech rate</span><span className="font-mono text-xs text-muted-foreground">{preferences.rate.toFixed(1)}×</span></span>
        <input aria-label="Speech rate" type="range" min="0.5" max="2" step="0.1" value={preferences.rate} onChange={(event) => set({ rate: Number(event.target.value) })} disabled={!state.supported} className="h-10 w-full accent-[var(--jade-ink)]" />
      </label>
      {!state.supported ? <p className="text-xs text-amber sm:col-span-3">This browser does not support speech playback. Orrera Live voice may still be available in a compatible browser.</p> : null}
      {state.error ? <p role="alert" className="text-xs text-destructive sm:col-span-3">{state.error}</p> : null}
      {state.status !== "idle" ? <p className="flex items-center gap-2 text-xs text-jade sm:col-span-3"><Volume2 className="size-3.5" />{state.status === "paused" ? "Speech paused" : "Speaking"}<Button variant="ghost" size="sm" className="h-7 px-2" onClick={stopSpeech}>Stop speaking</Button></p> : null}
    </section>
  );
}
