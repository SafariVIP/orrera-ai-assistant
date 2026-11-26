import type { VoicePreferences } from "@/lib/prefs";

export type SpeechPlaybackSnapshot = {
  supported: boolean;
  status: "idle" | "speaking" | "paused";
  messageId: string | null;
  voices: SpeechSynthesisVoice[];
  error: string | null;
};

const SERVER_SNAPSHOT: SpeechPlaybackSnapshot = {
  supported: false,
  status: "idle",
  messageId: null,
  voices: [],
  error: null,
};

let snapshot = SERVER_SNAPSHOT;
let initialized = false;
const listeners = new Set<() => void>();
let activeUtterance: SpeechSynthesisUtterance | null = null;

function publish(next: SpeechPlaybackSnapshot) {
  snapshot = next;
  for (const listener of listeners) listener();
}

function refreshVoices() {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  publish({ ...snapshot, supported: true, voices: window.speechSynthesis.getVoices(), error: null });
}

function initialize() {
  if (initialized || typeof window === "undefined") return;
  initialized = true;
  if (!("speechSynthesis" in window) || typeof SpeechSynthesisUtterance === "undefined") {
    publish({ ...snapshot, supported: false });
    return;
  }
  publish({ ...snapshot, supported: true, voices: window.speechSynthesis.getVoices() });
  window.speechSynthesis.addEventListener("voiceschanged", refreshVoices);
}

export function subscribeSpeechPlayback(listener: () => void) {
  initialize();
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getSpeechPlaybackSnapshot() {
  return snapshot;
}

export function getServerSpeechPlaybackSnapshot() {
  return SERVER_SNAPSHOT;
}

export function speakText(id: string, text: string, preferences: VoicePreferences) {
  initialize();
  if (typeof window === "undefined" || !("speechSynthesis" in window) || typeof SpeechSynthesisUtterance === "undefined") {
    publish({ ...snapshot, supported: false, error: "Speech playback is not supported in this browser." });
    return false;
  }

  const speech = window.speechSynthesis;
  speech.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  const voice = preferences.voice ? snapshot.voices.find((item) => item.name === preferences.voice) : undefined;
  if (voice) utterance.voice = voice;
  utterance.rate = Math.min(2, Math.max(0.5, preferences.rate));
  activeUtterance = utterance;
  publish({ ...snapshot, supported: true, status: "speaking", messageId: id, error: null });
  utterance.onstart = () => publish({ ...snapshot, status: "speaking", messageId: id, error: null });
  utterance.onend = () => {
    if (activeUtterance !== utterance) return;
    activeUtterance = null;
    publish({ ...snapshot, status: "idle", messageId: null, error: null });
  };
  utterance.onerror = (event) => {
    if (activeUtterance !== utterance) return;
    activeUtterance = null;
    publish({ ...snapshot, status: "idle", messageId: event.error === "canceled" ? null : id, error: event.error === "canceled" ? null : "Audio playback failed. Try again or choose another voice." });
  };

  try {
    speech.speak(utterance);
    return true;
  } catch {
    activeUtterance = null;
    publish({ ...snapshot, status: "idle", messageId: id, error: "Audio playback failed. Try again or choose another voice." });
    return false;
  }
}

export function pauseSpeech() {
  if (typeof window === "undefined" || !("speechSynthesis" in window) || snapshot.status !== "speaking") return;
  window.speechSynthesis.pause();
  publish({ ...snapshot, status: "paused" });
}

export function resumeSpeech() {
  if (typeof window === "undefined" || !("speechSynthesis" in window) || snapshot.status !== "paused") return;
  window.speechSynthesis.resume();
  publish({ ...snapshot, status: "speaking" });
}

export function stopSpeech() {
  if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
  activeUtterance = null;
  publish({ ...snapshot, status: "idle", messageId: null, error: null });
}
