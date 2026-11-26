"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

/** Minimal typings for the Web Speech API (not part of lib.dom). */
type RecognitionResult = { isFinal: boolean; 0: { transcript: string } };
type RecognitionEvent = { resultIndex: number; results: { length: number; [index: number]: RecognitionResult } };
type RecognitionErrorEvent = { error: string };
type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: RecognitionEvent) => void) | null;
  onerror: ((event: RecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
};
type RecognitionCtor = new () => Recognition;

function getCtor(): RecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const noopSubscribe = () => () => {};

export type DictationError = "denied" | "unavailable" | "unknown" | null;

/**
 * Voice dictation via the browser's speech recognition (Chrome, Edge, Safari).
 * Final phrases are passed to `onFinal`; interim text is exposed for display.
 * This is dictation only, not the Live API voice mode planned for Part 8.
 */
export function useDictation(onFinal: (text: string) => void, onStart?: () => void, language?: string) {
  const supported = useSyncExternalStore(noopSubscribe, () => getCtor() !== null, () => false);
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const [error, setError] = useState<DictationError>(null);
  const recognition = useRef<Recognition | null>(null);
  const onFinalRef = useRef(onFinal);
  const onStartRef = useRef(onStart);
  const languageRef = useRef(language);
  useEffect(() => {
    onFinalRef.current = onFinal;
  }, [onFinal]);
  useEffect(() => {
    onStartRef.current = onStart;
    languageRef.current = language;
  }, [onStart, language]);

  const stop = useCallback(() => {
    recognition.current?.stop();
  }, []);

  const cancel = useCallback(() => {
    const current = recognition.current;
    if (!current) return;
    recognition.current = null;
    current.onend = null;
    current.abort();
    setListening(false);
    setInterim("");
    setError(null);
  }, []);

  const start = useCallback(() => {
    const Ctor = getCtor();
    if (!Ctor || recognition.current) return;
    const rec = new Ctor();
    rec.lang = languageRef.current || navigator.language || "en-US";
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = (event) => {
      let live = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        if (!result) continue;
        const text = result[0].transcript;
        if (result.isFinal) onFinalRef.current(text.trim());
        else live += text;
      }
      setInterim(live);
    };
    rec.onerror = (event) => {
      if (event.error === "not-allowed" || event.error === "service-not-allowed") setError("denied");
      else if (event.error === "audio-capture") setError("unavailable");
      else if (event.error !== "no-speech" && event.error !== "aborted") setError("unknown");
    };
    rec.onend = () => {
      recognition.current = null;
      setListening(false);
      setInterim("");
    };
    recognition.current = rec;
    setError(null);
    onStartRef.current?.();
    try {
      rec.start();
      setListening(true);
    } catch {
      recognition.current = null;
      setError("unknown");
    }
  }, []);

  const toggle = useCallback(() => {
    if (recognition.current) stop();
    else start();
  }, [start, stop]);

  useEffect(() => () => recognition.current?.abort(), []);

  return { supported, listening, interim, error, start, stop, cancel, toggle };
}
