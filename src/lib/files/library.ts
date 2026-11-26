import type { AttachmentMeta } from "@/lib/chat/types";

export type LibraryFile = Omit<AttachmentMeta, "projectId"> & {
  projectId: string | null;
  conversationId: string | null;
  createdAt: number;
};

export function attachmentRowToLibraryFile(row: {
  id: string;
  file_name: string;
  size_bytes: number;
  mime_type: string;
  project_id: string | null;
  conversation_id: string | null;
  created_at: string;
}): LibraryFile {
  return {
    id: row.id,
    name: row.file_name,
    size: Number(row.size_bytes),
    type: row.mime_type,
    projectId: row.project_id,
    conversationId: row.conversation_id,
    createdAt: Date.parse(row.created_at),
  };
}

export function libraryFileToAttachmentMeta(row: LibraryFile): AttachmentMeta {
  return { id: row.id, name: row.name, size: row.size, type: row.type, ...(row.projectId ? { projectId: row.projectId } : {}) };
}
