import { GoogleGenAI, Modality } from "@google/genai";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import WebSocket from "ws";

const apiKey = process.env.GEMINI_API_KEY?.trim();
if (!apiKey) {
  console.error("GEMINI_API_KEY is not configured in .env.local.");
  process.exit(1);
}

const model = "gemini-3.8-live";
const audioPath = process.argv[2] ? resolve(process.argv[2]) : null;
const liveConfig = {
  responseModalities: [Modality.AUDIO],
  inputAudioTranscription: {},
  outputAudioTranscription: {},
};
const client = new GoogleGenAI({ apiKey, httpOptions: { apiVersion: "v1beta" } });

function readMonoPcm16Wav(path) {
  const wav = readFileSync(path);
  if (wav.toString("ascii", 0, 4) !== "RIFF" || wav.toString("ascii", 8, 12) !== "WAVE") throw new Error("Audio fixture must be a PCM WAV file.");
  let format = null;
  let data = null;
  let offset = 12;
  while (offset + 8 <= wav.length) {
    const id = wav.toString("ascii", offset, offset + 4);
    const size = wav.readUInt32LE(offset + 4);
    const start = offset + 8;
    if (id === "fmt ") format = { codec: wav.readUInt16LE(start), channels: wav.readUInt16LE(start + 2), rate: wav.readUInt32LE(start + 4), bits: wav.readUInt16LE(start + 14) };
    if (id === "data") data = wav.subarray(start, start + size);
    offset = start + size + (size % 2);
  }
  if (!format || format.codec !== 1 || format.channels !== 1 || format.rate !== 16_000 || format.bits !== 16 || !data?.length) {
    throw new Error("Audio fixture must be mono 16-bit PCM at 16 kHz.");
  }
  return data;
}

const audioFixture = audioPath ? readMonoPcm16Wav(audioPath) : null;

try {
  const authToken = await client.authTokens.create({
    config: {
      uses: 1,
      expireTime: new Date(Date.now() + 5 * 60_000).toISOString(),
      newSessionExpireTime: new Date(Date.now() + 60_000).toISOString(),
      liveConnectConstraints: { model, config: liveConfig },
    },
  });
  if (!authToken.name) throw new Error("Gemini did not return an ephemeral Live API token.");

  const endpoint = new URL("wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained");
  endpoint.searchParams.set("access_token", authToken.name);
  const socket = new WebSocket(endpoint);
  let audioChunks = 0;
  let transcript = "";
  let inputTranscript = "";

  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      socket.close();
      reject(new Error("Live API timed out before returning an audio turn."));
    }, 25_000);
    const finish = (error) => {
      clearTimeout(timeout);
      if (error) reject(error);
      else resolve();
    };

    socket.on("open", () => {
      const { responseModalities, ...sessionConfig } = liveConfig;
      socket.send(JSON.stringify({ setup: { model: `models/${model}`, ...sessionConfig, generationConfig: { responseModalities } } }));
    });
    socket.on("message", (data) => {
      let message;
      try { message = JSON.parse(data.toString()); }
      catch { finish(new Error("Live API returned an unreadable message.")); return; }
      if (message.error) {
        finish(new Error(`Live API returned an error (${message.error.code ?? "unknown"}).`));
        socket.close();
        return;
      }
      if (message.setupComplete) {
        if (audioFixture) {
          void (async () => {
            const chunks = [];
            for (let offset = 0; offset < audioFixture.length; offset += 3_200) chunks.push(audioFixture.subarray(offset, Math.min(offset + 3_200, audioFixture.length)));
            const silence = Buffer.alloc(3_200);
            chunks.push(silence, silence, silence, silence, silence);
            for (const chunk of chunks) {
              socket.send(JSON.stringify({ realtimeInput: { audio: { data: chunk.toString("base64"), mimeType: "audio/pcm;rate=16000" } } }));
              await new Promise((done) => setTimeout(done, 100));
            }
            socket.send(JSON.stringify({ realtimeInput: { audioStreamEnd: true } }));
          })().catch(() => finish(new Error("Synthetic speech audio could not be sent.")));
        } else {
          socket.send(JSON.stringify({ realtimeInput: { text: "Say: Gemini Live audio is connected." } }));
        }
      }
      const content = message.serverContent;
      if (!content) return;
      if (typeof content.inputTranscription?.text === "string") inputTranscript += content.inputTranscription.text;
      if (typeof content.outputTranscription?.text === "string") transcript += content.outputTranscription.text;
      for (const part of content.modelTurn?.parts ?? []) {
        if (part.inlineData?.mimeType?.startsWith("audio/pcm") && typeof part.inlineData.data === "string" && part.inlineData.data.length > 0) audioChunks++;
      }
      if (content.turnComplete) {
        socket.close(1000, "Live API verification complete");
        finish();
      }
    });
    socket.on("error", () => finish(new Error("Live API WebSocket connection failed.")));
    socket.on("close", (code, reason) => {
      if (!transcript && audioChunks === 0) {
        const safeReason = reason.toString().replace(/auth_tokens\/[^\s"']+/g, "auth_tokens/[redacted]").slice(0, 160);
        finish(new Error(`Live API closed before an audio response (code ${code}${safeReason ? `: ${safeReason}` : ""}).`));
      }
    });
  });

  if (audioChunks === 0) throw new Error("Gemini Live completed without streaming any PCM audio chunks.");
  console.log(`Gemini Live handshake: pass (${model}, v1beta, short-lived token).`);
  console.log(`Native audio stream: pass (${audioChunks} PCM chunks).`);
  console.log(`Output transcript: ${transcript.trim() ? "pass" : "not returned by provider"}.`);
  if (audioFixture) {
    if (!inputTranscript.trim()) throw new Error("Gemini Live returned an audio response but no input transcription.");
    console.log(`Synthetic audio input transcription: pass (${inputTranscript.trim()}).`);
  }
} catch (error) {
  const status = typeof error === "object" && error !== null && "status" in error ? ` (HTTP ${String(error.status)})` : "";
  console.error(`Gemini Live verification failed${status}: ${error instanceof Error ? error.message : "unknown error"}`);
  process.exitCode = 1;
}
