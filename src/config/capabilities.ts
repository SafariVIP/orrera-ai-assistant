/**
 * What the interface may promise today. Each flag flips when the matching
 * backend phase lands (see docs/ROADMAP.md). Controls that depend on a flag
 * that is still false stay usable as UI but say so honestly instead of
 * pretending to work.
 */
export const CAPABILITIES = {
  /** Authenticated private uploads are passed to Gemini with server-side validation. */
  fileProcessing: true,
  /** Google Search grounding with provider citations (Part 6). */
  webSearch: true,
  /** Editable dictation uses browser speech recognition; spoken replies use Web Speech synthesis. */
  dictation: true,
  /** Gemini Live uses a short-lived server-provisioned token and a direct browser WebSocket. */
  liveVoice: true,
} as const;

/** Mirrors `chatMessageSchema` in src/lib/validation/chat.ts. */
export const MAX_MESSAGE_CHARS = 32_000;

export const ATTACHMENT_LIMITS = {
  maxFiles: 10,
  maxBytes: 20 * 1024 * 1024,
  /** Value for <input accept>. The server also checks MIME and file signatures. */
  accept: ".pdf,.docx,.xlsx,.pptx,.zip,.txt,.md,.markdown,.csv,.json,.jsonl,.png,.jpg,.jpeg,.webp,.mp3,.wav,.ogg,.oga,.flac,.m4a,.aac,.mp4,.mov,.webm,.mpeg,.mpg,.avi,.3gp,.js,.jsx,.mjs,.cjs,.ts,.tsx,.py,.java,.c,.h,.cc,.cpp,.hpp,.cs,.go,.rs,.rb,.php,.swift,.kt,.kts,.scala,.sql,.sh,.r,.jl,.lua,.dart,.vue,.svelte,.css,.scss,.html,.htm,.xml,.yaml,.yml,.toml,.ini,.gradle,.properties,.gitignore,.env.example",
  blockedExtensions: [".exe", ".dmg", ".bat", ".cmd", ".msi", ".scr", ".apk", ".app", ".com"],
} as const;
