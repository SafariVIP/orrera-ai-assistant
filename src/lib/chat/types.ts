export type Role = "user" | "assistant";
export type MessageStatus = "done" | "streaming" | "error" | "stopped";

export type AttachmentMeta = { id: string; name: string; size: number; type: string };
export type MessageError = { code: string; message: string };

export type Message = {
  id: string;
  role: Role;
  text: string;
  createdAt: number;
  status: MessageStatus;
  error?: MessageError;
  attachments?: AttachmentMeta[];
  model?: string;
};

export type Conversation = {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  pinned?: boolean;
  model?: string;
  projectId?: string;
  workspaceId?: string;
  /** Development sample data (never produced by the model). */
  sample?: boolean;
  messages: Message[];
};

export const PROJECT_COLORS = ["jade", "amber", "sky", "rose", "violet", "slate"] as const;
export type ProjectColor = (typeof PROJECT_COLORS)[number];

export type Project = {
  id: string;
  name: string;
  description: string;
  /** Sent as system instruction for chats started inside the project. */
  instructions: string;
  color: ProjectColor;
  createdAt: number;
  updatedAt: number;
  sample?: boolean;
};

export type SavedItem = {
  id: string;
  /** Dedupe key: `response:<messageId>` or `code:<messageId>:<hash>`. */
  key: string;
  kind: "response" | "code";
  title: string;
  content: string;
  language?: string;
  conversationId?: string;
  createdAt: number;
  sample?: boolean;
};

export type PersistedState = {
  version: 1;
  conversations: Conversation[];
  projects: Project[];
  saved: SavedItem[];
  sampleSeeded: boolean;
};

/** Facts about the running backend, computed on the server and passed down. */
export type ServiceStatus = {
  /** UI preview mode (development only; no auth, no persistence server-side). */
  preview: boolean;
  supabase: boolean;
  gemini: boolean;
  /** Local development chat uses Gemini directly while history remains in localStorage. */
  localChat: boolean;
};

export type ModelChoice = {
  id: string;
  label: string;
  tier: "default" | "fast";
  description: string;
};

export type ShellUser = {
  name: string;
  email: string | null;
  avatarUrl: string | null;
  /** True for the stand-in profile used in UI preview mode. */
  preview: boolean;
};
