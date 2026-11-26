import "server-only";

import { GoogleGenAI } from "@google/genai";
import { AppError } from "@/lib/api/errors";
import { serverEnv } from "@/lib/env/server";
import { resolveGeminiCredential } from "@/lib/env/server-config";

let client: GoogleGenAI | undefined;
let liveClient: GoogleGenAI | undefined;

/** Singleton Google Gen AI client. Server-only: the API key never reaches the browser. */
export function getGenAI(): GoogleGenAI {
  if (client) return client;
  const credential = resolveGeminiCredential(serverEnv().GEMINI_API_KEY);
  if (!credential.configured) throw new AppError("GEMINI_MISSING", "Gemini is not configured. Set GEMINI_API_KEY on the server.");
  client = new GoogleGenAI({ apiKey: credential.apiKey });
  return client;
}

/** Server-only v1beta client for the browser-safe Gemini Live token endpoint. */
export function getLiveGenAI(): GoogleGenAI {
  if (liveClient) return liveClient;
  const credential = resolveGeminiCredential(serverEnv().GEMINI_API_KEY);
  if (!credential.configured) throw new AppError("GEMINI_MISSING", "Gemini is not configured. Set GEMINI_API_KEY on the server.");
  liveClient = new GoogleGenAI({ apiKey: credential.apiKey, httpOptions: { apiVersion: "v1beta" } });
  return liveClient;
}
