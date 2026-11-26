"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { decodePcm16Base64, encodePcm16Base64, resampleMono } from "./audio-pcm";
import { createLiveConfig, type LiveVoice } from "./live-config";

export type LivePhase = "idle" | "connecting" | "listening" | "processing" | "speaking" | "disconnected" | "error";
export type LiveTranscript = { id: string; role: "user" | "model"; text: string };

type TokenResponse = { token: string; model: string; config: ReturnType<typeof createLiveConfig> };
type AudioContextWithLegacyNodes = AudioContext & { createScriptProcessor(bufferSize?: number, inputChannels?: number, outputChannels?: number): ScriptProcessorNode };
const noopSubscribe = () => () => {};

function isBrowserLiveSupported() {
  if (typeof window === "undefined") return false;
  const audioContext = window.AudioContext ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  return Boolean(navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === "function" && typeof window.WebSocket === "function" && audioContext);
}

function newId() {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function useGeminiLive() {
  const [phase, setPhase] = useState<LivePhase>("idle");
  const [error, setError] = useState("");
  const [transcripts, setTranscripts] = useState<LiveTranscript[]>([]);
  const [sessionHandle, setSessionHandle] = useState<string | null>(null);
  const supported = useSyncExternalStore(noopSubscribe, isBrowserLiveSupported, () => false);
  const socketRef = useRef<WebSocket | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const contextRef = useRef<AudioContextWithLegacyNodes | null>(null);
  const sourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const pendingSamplesRef = useRef<number[]>([]);
  const nextPlaybackTimeRef = useRef(0);
  const playbackNodesRef = useRef(new Set<AudioBufferSourceNode>());
  const handleRef = useRef<string | null>(null);
  const activeTranscriptRef = useRef<{ user: string | null; model: string | null }>({ user: null, model: null });
  const transcriptTextRef = useRef<{ user: string; model: string }>({ user: "", model: "" });
  const manualCloseRef = useRef(false);
  const disposedRef = useRef(false);

  const appendTranscript = useCallback((role: "user" | "model", chunk: string) => {
    if (!chunk.trim()) return;
    const previousText = transcriptTextRef.current[role];
    const text = chunk.startsWith(previousText) && previousText.length > 0 ? chunk : `${previousText}${chunk}`;
    transcriptTextRef.current[role] = text;
    const previousId = activeTranscriptRef.current[role];
    const id = previousId ?? newId();
    activeTranscriptRef.current[role] = id;
    if (!previousId) {
      setTranscripts((items) => [...items.slice(-39), { id, role, text }]);
    } else {
      setTranscripts((items) => items.map((item) => item.id === id ? { ...item, text } : item));
    }
  }, []);

  const finishTranscript = useCallback((role: "user" | "model") => {
    activeTranscriptRef.current[role] = null;
    transcriptTextRef.current[role] = "";
  }, []);

  const clearPlayback = useCallback(() => {
    for (const node of playbackNodesRef.current) {
      try { node.stop(); } catch { /* already stopped */ }
      node.disconnect();
    }
    playbackNodesRef.current.clear();
    nextPlaybackTimeRef.current = 0;
  }, []);

  const cleanupAudio = useCallback(() => {
    clearPlayback();
    if (processorRef.current) {
      processorRef.current.onaudioprocess = null;
      processorRef.current.disconnect();
      processorRef.current = null;
    }
    sourceRef.current?.disconnect();
    sourceRef.current = null;
    for (const track of streamRef.current?.getTracks() ?? []) track.stop();
    streamRef.current = null;
    const context = contextRef.current;
    contextRef.current = null;
    pendingSamplesRef.current = [];
    if (context && context.state !== "closed") void context.close().catch(() => undefined);
  }, [clearPlayback]);

  useEffect(() => {
    return () => {
      disposedRef.current = true;
      manualCloseRef.current = true;
      const socket = socketRef.current;
      socketRef.current = null;
      if (socket && socket.readyState < WebSocket.CLOSING) socket.close(1000, "Voice workspace closed");
      cleanupAudio();
    };
  }, [cleanupAudio]);

  const startAudioGraph = useCallback(() => {
    const context = contextRef.current;
    const stream = streamRef.current;
    const socket = socketRef.current;
    if (!context || !stream || !socket || socket.readyState !== WebSocket.OPEN || processorRef.current) return;
    const source = context.createMediaStreamSource(stream);
    const processor = context.createScriptProcessor(4096, 1, 1);
    source.connect(processor);
    processor.connect(context.destination);
    processor.onaudioprocess = (event) => {
      if (socket.readyState !== WebSocket.OPEN) return;
      const mono = resampleMono(event.inputBuffer.getChannelData(0), context.sampleRate, 16_000);
      const pending = pendingSamplesRef.current;
      for (const sample of mono) pending.push(sample);
      while (pending.length >= 1_600) {
        const chunk = new Float32Array(pending.splice(0, 1_600));
        try {
          socket.send(JSON.stringify({ realtimeInput: { audio: { data: encodePcm16Base64(chunk), mimeType: "audio/pcm;rate=16000" } } }));
        } catch {
          setError("The audio connection was interrupted. Reconnect to continue.");
          setPhase("disconnected");
          break;
        }
      }
    };
    sourceRef.current = source;
    processorRef.current = processor;
    setPhase("listening");
  }, []);

  const playAudio = useCallback((encoded: string) => {
    const context = contextRef.current;
    if (!context || !encoded) return;
    try {
      const samples = decodePcm16Base64(encoded);
      if (!samples.length) return;
      const buffer = context.createBuffer(1, samples.length, 24_000);
      buffer.getChannelData(0).set(samples);
      const node = context.createBufferSource();
      node.buffer = buffer;
      node.connect(context.destination);
      const startAt = Math.max(context.currentTime + 0.02, nextPlaybackTimeRef.current);
      nextPlaybackTimeRef.current = startAt + buffer.duration;
      playbackNodesRef.current.add(node);
      node.onended = () => {
        playbackNodesRef.current.delete(node);
        node.disconnect();
        if (playbackNodesRef.current.size === 0 && socketRef.current?.readyState === WebSocket.OPEN) setPhase("listening");
      };
      node.start(startAt);
      setPhase("speaking");
    } catch {
      setError("Orrera audio could not be played. Check the browser audio output and reconnect.");
      setPhase("error");
    }
  }, []);

  const openSession = useCallback(async (voiceName: LiveVoice, resumeHandle?: string | null) => {
    if (!supported) {
      setPhase("error");
      setError("Live voice needs a supported browser with microphone, WebSocket, and Web Audio support.");
      return;
    }
    if (socketRef.current && socketRef.current.readyState < WebSocket.CLOSING) return;
    disposedRef.current = false;
    manualCloseRef.current = false;
    if (!resumeHandle) {
      handleRef.current = null;
      setSessionHandle(null);
    }
    setError("");
    setPhase("connecting");

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      if (disposedRef.current) {
        for (const track of stream.getTracks()) track.stop();
        return;
      }
      streamRef.current = stream;

      const AudioContextCtor = window.AudioContext ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioContextCtor) throw new Error("Web Audio is not supported in this browser.");
      const audioContext = new AudioContextCtor() as AudioContextWithLegacyNodes;
      contextRef.current = audioContext;
      await audioContext.resume();

      const response = await fetch("/api/live-token", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ voiceName, ...(resumeHandle ? { sessionHandle: resumeHandle } : {}) }),
      });
      const payload = await response.json().catch(() => null) as (TokenResponse & { error?: { message?: string } }) | null;
      if (!response.ok || !payload?.token || !payload.model || !payload.config) {
        const message = payload?.error?.message?.replace(/Gemini/gi, "Orrera") ?? (response.status === 429 ? "Too many Live voice starts. Wait a minute and try again." : "Live voice could not connect. Check your account configuration and try again.");
        throw new Error(message);
      }

      const socket = new WebSocket(`wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained?access_token=${encodeURIComponent(payload.token)}`);
      socketRef.current = socket;
      socket.onopen = () => {
        const { responseModalities, speechConfig, ...sessionConfig } = payload.config;
        socket.send(JSON.stringify({ setup: {
          model: `models/${payload.model}`,
          ...sessionConfig,
          generationConfig: { responseModalities, speechConfig },
        } }));
      };
      socket.onmessage = (event) => {
        if (typeof event.data !== "string") return;
        let message: Record<string, unknown>;
        try { message = JSON.parse(event.data) as Record<string, unknown>; }
        catch {
          setError("Orrera returned an unreadable Live message.");
          setPhase("error");
          return;
        }

        if (message.setupComplete) {
          startAudioGraph();
          return;
        }
        const update = message.sessionResumptionUpdate as { resumable?: boolean; newHandle?: string } | undefined;
        if (update?.resumable && update.newHandle) {
          handleRef.current = update.newHandle;
          setSessionHandle(update.newHandle);
        }

        const serverContent = message.serverContent as {
          inputTranscription?: { text?: string };
          outputTranscription?: { text?: string };
          interrupted?: boolean;
          turnComplete?: boolean;
          modelTurn?: { parts?: Array<{ inlineData?: { data?: string; mimeType?: string } }> };
        } | undefined;
        if (!serverContent) return;
        if (serverContent.inputTranscription?.text) {
          appendTranscript("user", serverContent.inputTranscription.text);
          setPhase("processing");
        }
        if (serverContent.outputTranscription?.text) appendTranscript("model", serverContent.outputTranscription.text);
        if (serverContent.interrupted) {
          clearPlayback();
          finishTranscript("model");
          setPhase("listening");
          return;
        }
        for (const part of serverContent.modelTurn?.parts ?? []) {
          const data = part.inlineData?.data;
          if (data && part.inlineData?.mimeType?.startsWith("audio/pcm")) playAudio(data);
        }
        if (serverContent.turnComplete) {
          finishTranscript("user");
          finishTranscript("model");
          if (playbackNodesRef.current.size === 0 && socket.readyState === WebSocket.OPEN) setPhase("listening");
        }
      };
      socket.onerror = () => {
        if (!manualCloseRef.current) {
          setError("The Live API connection failed. Check your network and try reconnecting.");
          setPhase("disconnected");
        }
      };
      socket.onclose = (event) => {
        if (socketRef.current === socket) socketRef.current = null;
        cleanupAudio();
        if (manualCloseRef.current || disposedRef.current) {
          setPhase("idle");
          return;
        }
        setPhase("disconnected");
        setError(event.code === 1000 ? "The Live API session ended. Reconnect to start another session." : `Live API disconnected (${event.code}). Reconnect to continue${handleRef.current ? " with conversation continuity" : ""}.`);
      };
    } catch (caught) {
      cleanupAudio();
      if (disposedRef.current) return;
      const name = caught instanceof DOMException ? caught.name : "";
      const message = name === "NotAllowedError" || name === "SecurityError"
        ? "Microphone permission was denied. Allow microphone access in your browser settings and try again."
        : name === "NotFoundError" || name === "DevicesNotFoundError"
          ? "No microphone was found. Connect a microphone and try again."
          : name === "NotReadableError"
            ? "The microphone is busy in another app. Close that app and try again."
            : caught instanceof Error ? caught.message : "Voice could not start. Check microphone and network access, then try again.";
      setError(message);
      setPhase("error");
      const socket = socketRef.current;
      socketRef.current = null;
      if (socket && socket.readyState < WebSocket.CLOSING) socket.close();
    }
  }, [appendTranscript, cleanupAudio, clearPlayback, finishTranscript, playAudio, startAudioGraph, supported]);

  const start = useCallback((voiceName: LiveVoice) => openSession(voiceName, null), [openSession]);
  const reconnect = useCallback((voiceName: LiveVoice) => openSession(voiceName, handleRef.current), [openSession]);

  const stop = useCallback(() => {
    manualCloseRef.current = true;
    const socket = socketRef.current;
    socketRef.current = null;
    if (socket?.readyState === WebSocket.OPEN) {
      try { socket.send(JSON.stringify({ realtimeInput: { audioStreamEnd: true } })); } catch { /* close below */ }
      socket.close(1000, "User ended the voice session");
    } else if (socket && socket.readyState < WebSocket.CLOSING) {
      socket.close(1000, "User ended the voice session");
    }
    cleanupAudio();
    setPhase("idle");
    setError("");
  }, [cleanupAudio]);

  const clearTranscripts = useCallback(() => {
    setTranscripts([]);
    activeTranscriptRef.current = { user: null, model: null };
    transcriptTextRef.current = { user: "", model: "" };
  }, []);

  return { phase, error, transcripts, sessionHandle, supported, start, reconnect, stop, clearTranscripts };
}
