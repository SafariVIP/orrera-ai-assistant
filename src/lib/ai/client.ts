import "server-only";

import { GoogleGenAI } from "@google/genai";
import { serverEnv } from "@/lib/env/server";

let client: GoogleGenAI | undefined;

/** Singleton Google Gen AI client. Server-only: the API key never reaches the browser. */
export function getGenAI(): GoogleGenAI {
  if (!client) client = new GoogleGenAI({ apiKey: serverEnv().GEMINI_API_KEY });
  return client;
}
