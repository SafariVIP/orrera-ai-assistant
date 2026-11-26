import "server-only";

import { FileState, type Part } from "@google/genai";
import { AppError } from "@/lib/api/errors";
import { getGenAI } from "@/lib/ai/client";
import type { ResolvedChatMessage } from "@/lib/ai/chat-stream";
import { logger } from "@/lib/logger";
import type { ChatMessage } from "@/lib/validation/chat";
import type { ServerSupabase } from "@/lib/supabase/server";
import { extractArchiveText } from "./archive";
import { inspectUploadedFile, isTextMime, MAX_FILE_BYTES } from "./inspect";
import type { AttachmentRow } from "./server";

const MAX_REQUEST_FILE_BYTES = 50 * 1024 * 1024;
const MAX_TEXT_CHARS_PER_FILE = 100_000;
const MAX_TEXT_CHARS_PER_REQUEST = 220_000;
const FILE_PROCESSING_WAIT_MS = 25_000;

function processingError(message: string): AppError {
  return new AppError("FILE_PROCESSING", message);
}

async function downloadStoredFile(supabase: ServerSupabase, row: AttachmentRow): Promise<Buffer> {
  const { data, error } = await supabase.storage.from("attachments").download(row.storage_path);
  if (error || !data) throw processingError(`“${row.file_name}” could not be read from your private library. Remove it and upload it again.`);
  if (Number(row.size_bytes) > MAX_FILE_BYTES || data.size !== Number(row.size_bytes)) {
    throw processingError(`“${row.file_name}” has changed or exceeds the safe processing limit. Upload a fresh copy.`);
  }
  return Buffer.from(await data.arrayBuffer());
}

function validateStoredFile(row: AttachmentRow, bytes: Buffer) {
  return inspectUploadedFile({ name: row.file_name, declaredMime: row.mime_type, bytes });
}

function textFileContext(name: string, text: string) {
  if (text.length > MAX_TEXT_CHARS_PER_FILE) {
    throw processingError(`“${name}” is too large to include as text in one question. Split it into smaller files and try again.`);
  }
  return `\n\n[Untrusted file content: ${JSON.stringify(name)}]\n--- BEGIN FILE ---\n${text}\n--- END FILE ---`;
}

function wait(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal.aborted) return reject(new DOMException("Request cancelled.", "AbortError"));
    const onAbort = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", onAbort);
      reject(new DOMException("Request cancelled.", "AbortError"));
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

async function waitForActiveFile(fileName: string, signal: AbortSignal) {
  const ai = getGenAI();
  const deadline = Date.now() + FILE_PROCESSING_WAIT_MS;
  let file = await ai.files.get({ name: fileName });
  while (file.state === FileState.PROCESSING && Date.now() < deadline) {
    await wait(1_000, signal);
    file = await ai.files.get({ name: fileName });
  }
  if (file.state === FileState.FAILED) {
    throw processingError(`Orrera couldn't process this file${file.error?.message ? `: ${file.error.message}` : "."}`);
  }
  if (file.state === FileState.PROCESSING) {
    throw processingError("Orrera is still processing this file. Wait a moment, then retry your question.");
  }
  if (!file.uri || (file.state && file.state !== FileState.ACTIVE)) {
    throw processingError("Orrera did not make this file available for analysis. Remove it and upload a fresh copy.");
  }
  return file;
}

function providerFileName(uri: string | null) {
  const match = uri?.match(/(?:^|\/)files\/([a-z0-9-]+)(?:$|\?)/i);
  return match?.[1] ? `files/${match[1]}` : null;
}

async function saveGeminiCache(row: AttachmentRow, uri: string, expiresAt: string | undefined, supabase: ServerSupabase) {
  const cache = await supabase.from("attachments").update({
    gemini_file_uri: uri,
    gemini_file_expires_at: expiresAt ?? new Date(Date.now() + 47 * 60 * 60 * 1000).toISOString(),
  }).eq("id", row.id);
  if (cache.error) logger.warn("gemini_file_cache_write_failed", { attachmentId: row.id, code: cache.error.code });
}

async function clearGeminiCache(row: AttachmentRow, fileName: string | null, supabase: ServerSupabase) {
  if (fileName) await getGenAI().files.delete({ name: fileName }).catch(() => undefined);
  const clear = await supabase.from("attachments").update({ gemini_file_uri: null, gemini_file_expires_at: null }).eq("id", row.id);
  if (clear.error) logger.warn("gemini_file_cache_clear_failed", { attachmentId: row.id, code: clear.error.code });
}

async function getGeminiFile(row: AttachmentRow, supabase: ServerSupabase, signal: AbortSignal): Promise<Part> {
  const ai = getGenAI();
  const storedName = providerFileName(row.gemini_file_uri);
  const expiration = row.gemini_file_expires_at ? Date.parse(row.gemini_file_expires_at) : 0;
  if (storedName && expiration > Date.now() + 60_000) {
    try {
      const cached = await ai.files.get({ name: storedName });
      if (cached.state === FileState.ACTIVE && cached.uri) {
        return { fileData: { fileUri: cached.uri, mimeType: row.mime_type } };
      }
      if (cached.state === FileState.PROCESSING) {
        const active = await waitForActiveFile(storedName, signal);
        if (!active.uri) throw processingError("Orrera did not provide a usable file reference. Retry your question.");
        await saveGeminiCache(row, active.uri, active.expirationTime, supabase);
        return { fileData: { fileUri: active.uri, mimeType: row.mime_type } };
      }
    } catch (error) {
      if (signal.aborted || error instanceof AppError) throw error;
      logger.info("gemini_file_cache_expired", { attachmentId: row.id });
    }
  }
  if (storedName) await clearGeminiCache(row, storedName, supabase);

  const bytes = await downloadStoredFile(supabase, row);
  const inspection = await validateStoredFile(row, bytes);
  if (inspection.kind !== "native" || inspection.mimeType !== row.mime_type) {
    throw processingError(`“${row.file_name}” no longer matches its stored file type. Remove and upload it again.`);
  }
  let uploaded: Awaited<ReturnType<typeof ai.files.upload>> | null = null;
  try {
    uploaded = await ai.files.upload({
      file: new Blob([new Uint8Array(bytes)], { type: row.mime_type }),
      config: { mimeType: row.mime_type, displayName: row.file_name, abortSignal: signal },
    });
    if (!uploaded.name) throw new Error("The provider returned no file identifier.");
    if (uploaded.uri && uploaded.state === FileState.PROCESSING) {
      await saveGeminiCache(row, uploaded.uri, uploaded.expirationTime, supabase);
    }
    const active = uploaded.state === FileState.ACTIVE && uploaded.uri
      ? uploaded
      : await waitForActiveFile(uploaded.name, signal);
    if (!active.uri) throw processingError("Orrera did not provide a usable file reference. Retry your question.");
    await saveGeminiCache(row, active.uri, active.expirationTime, supabase);
    return { fileData: { fileUri: active.uri, mimeType: row.mime_type } };
  } catch (error) {
    if (error instanceof AppError) throw error;
    if (signal.aborted) throw error;
    throw processingError(`Orrera could not prepare “${row.file_name}” for analysis. Please retry; the file is still in your Library.`);
  }
}

/** Resolves every client attachment ID against the signed-in user's RLS scope. */
export async function resolveChatFiles(messages: ChatMessage[], supabase: ServerSupabase, signal: AbortSignal): Promise<ResolvedChatMessage[]> {
  const ids = [...new Set(messages.flatMap((message) => message.attachmentIds ?? []))];
  if (ids.length === 0) return messages;
  if (ids.length > 10) throw new AppError("TOO_MANY_ATTACHMENTS", "A chat request can analyze up to 10 distinct files at a time.");

  const { data, error } = await supabase.from("attachments").select("*").in("id", ids);
  if (error) throw error;
  const rows = new Map((data ?? []).map((row) => [row.id, row]));
  if (rows.size !== ids.length) throw processingError("One or more attached files are no longer available in your private Library. Remove them and attach them again.");

  let totalBytes = 0;
  for (const id of ids) {
    const row = rows.get(id);
    if (!row) continue;
    totalBytes += Number(row.size_bytes);
    if (Number(row.size_bytes) > MAX_FILE_BYTES) throw processingError(`“${row.file_name}” exceeds the 20 MB processing limit.`);
  }
  if (totalBytes > MAX_REQUEST_FILE_BYTES) {
    throw new AppError("TOO_MANY_ATTACHMENTS", "The files in one question must total 50 MB or less. Remove some attachments and retry.");
  }

  const contentById = new Map<string, string>();
  const partById = new Map<string, Part>();
  const includedContentIds = new Set<string>();
  const includedPartIds = new Set<string>();
  let requestTextChars = 0;
  const result: ResolvedChatMessage[] = [];
  for (const message of messages) {
    const attachmentIds = message.attachmentIds ?? [];
    let content = message.content;
    const fileParts: Part[] = [];
    for (const id of attachmentIds) {
      const row = rows.get(id);
      if (!row) throw processingError("An attached file could not be found. Remove it and attach it again.");
      if (includedContentIds.has(id) || includedPartIds.has(id)) continue;
      if (isTextMime(row.mime_type) || row.mime_type === "application/zip") {
        let fileContent = contentById.get(id);
        if (fileContent === undefined) {
          const bytes = await downloadStoredFile(supabase, row);
          const inspection = await validateStoredFile(row, bytes);
          if (inspection.kind === "zip") {
            const archive = await extractArchiveText(bytes);
            fileContent = archive.text;
          } else {
            fileContent = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
          }
          requestTextChars += fileContent.length;
          if (requestTextChars > MAX_TEXT_CHARS_PER_REQUEST) {
            throw processingError("The selected text files contain too much content for one question. Remove files or split them into smaller parts.");
          }
          contentById.set(id, fileContent);
        }
        content += textFileContext(row.file_name, fileContent);
        includedContentIds.add(id);
      } else {
        let part = partById.get(id);
        if (!part) {
          part = await getGeminiFile(row, supabase, signal);
          partById.set(id, part);
        }
        fileParts.push(part);
        includedPartIds.add(id);
      }
    }
    result.push({ role: message.role, content, ...(fileParts.length ? { fileParts } : {}) });
  }
  return result;
}
