/**
 * What the interface may promise today. Each flag flips when the matching
 * backend phase lands (see docs/ROADMAP.md). Controls that depend on a flag
 * that is still false stay usable as UI but say so honestly instead of
 * pretending to work.
 */
export const CAPABILITIES = {
  /** Files are read by the model once uploads and the Gemini Files API exist (Part 3). */
  fileProcessing: false,
  /** Google Search grounding with citations (Part 4). */
  webSearch: false,
  /** Dictation uses the browser's speech recognition. Live API voice mode is Part 8. */
  dictation: true,
} as const;

/** Mirrors `chatMessageSchema` in src/lib/validation/chat.ts. */
export const MAX_MESSAGE_CHARS = 32_000;

export const ATTACHMENT_LIMITS = {
  maxFiles: 10,
  maxBytes: 20 * 1024 * 1024,
  /** Value for <input accept>. Real validation happens server-side in Part 3. */
  accept: "image/*,application/pdf,audio/*,video/*,text/*,.md,.csv,.json,.docx,.xlsx,.pptx",
  blockedExtensions: [".exe", ".dmg", ".bat", ".cmd", ".msi", ".scr", ".apk", ".app", ".com", ".sh"],
} as const;
