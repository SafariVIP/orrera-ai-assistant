export const LIVE_MODEL = "gemini-3.8-live";
export const LIVE_VOICES = ["Kore", "Puck", "Aoede", "Charon", "Fenrir"] as const;
export type LiveVoice = (typeof LIVE_VOICES)[number];

export const LIVE_SYSTEM_INSTRUCTION =
  "You are Orrera, a warm, clear, and concise voice assistant. Answer naturally in spoken language. Keep responses focused, ask a brief clarifying question when needed, and do not claim to have performed actions you cannot perform.";

export function createLiveConfig(sessionHandle?: string, voiceName: LiveVoice = "Kore"): LiveConnectConfig {
  return {
    responseModalities: ["AUDIO" as Modality],
    systemInstruction: { parts: [{ text: LIVE_SYSTEM_INSTRUCTION }] },
    sessionResumption: sessionHandle ? { handle: sessionHandle } : {},
    inputAudioTranscription: {},
    outputAudioTranscription: {},
    speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName } } },
  };
}
import type { LiveConnectConfig, Modality } from "@google/genai";

