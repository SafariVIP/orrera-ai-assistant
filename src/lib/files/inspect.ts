import { inspectArchive, type ArchiveManifest } from "./archive";

export const MAX_FILE_BYTES = 20 * 1024 * 1024;

export type FileProcessingKind = "native" | "text" | "zip";
export type FileInspection = {
  name: string;
  mimeType: string;
  kind: FileProcessingKind;
  archive?: ArchiveManifest;
};

export class FileInspectionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FileInspectionError";
  }
}

const MIME_BY_EXTENSION: Record<string, { mimeType: string; kind: FileProcessingKind }> = {
  ".pdf": { mimeType: "application/pdf", kind: "native" },
  ".docx": { mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", kind: "native" },
  ".xlsx": { mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", kind: "native" },
  ".pptx": { mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation", kind: "native" },
  ".zip": { mimeType: "application/zip", kind: "zip" },
  ".png": { mimeType: "image/png", kind: "native" },
  ".jpg": { mimeType: "image/jpeg", kind: "native" },
  ".jpeg": { mimeType: "image/jpeg", kind: "native" },
  ".webp": { mimeType: "image/webp", kind: "native" },
  ".mp3": { mimeType: "audio/mpeg", kind: "native" },
  ".wav": { mimeType: "audio/wav", kind: "native" },
  ".ogg": { mimeType: "audio/ogg", kind: "native" },
  ".oga": { mimeType: "audio/ogg", kind: "native" },
  ".flac": { mimeType: "audio/flac", kind: "native" },
  ".m4a": { mimeType: "audio/mp4", kind: "native" },
  ".aac": { mimeType: "audio/aac", kind: "native" },
  ".mp4": { mimeType: "video/mp4", kind: "native" },
  ".mov": { mimeType: "video/quicktime", kind: "native" },
  ".webm": { mimeType: "video/webm", kind: "native" },
  ".mpeg": { mimeType: "video/mpeg", kind: "native" },
  ".mpg": { mimeType: "video/mpeg", kind: "native" },
  ".avi": { mimeType: "video/x-msvideo", kind: "native" },
  ".3gp": { mimeType: "video/3gpp", kind: "native" },
  ".txt": { mimeType: "text/plain", kind: "text" },
  ".md": { mimeType: "text/plain", kind: "text" },
  ".markdown": { mimeType: "text/plain", kind: "text" },
  ".csv": { mimeType: "text/csv", kind: "text" },
  ".json": { mimeType: "application/json", kind: "text" },
  ".jsonl": { mimeType: "text/plain", kind: "text" },
  ".js": { mimeType: "text/plain", kind: "text" },
  ".jsx": { mimeType: "text/plain", kind: "text" },
  ".mjs": { mimeType: "text/plain", kind: "text" },
  ".cjs": { mimeType: "text/plain", kind: "text" },
  ".ts": { mimeType: "text/plain", kind: "text" },
  ".tsx": { mimeType: "text/plain", kind: "text" },
  ".py": { mimeType: "text/plain", kind: "text" },
  ".java": { mimeType: "text/plain", kind: "text" },
  ".c": { mimeType: "text/plain", kind: "text" },
  ".h": { mimeType: "text/plain", kind: "text" },
  ".cc": { mimeType: "text/plain", kind: "text" },
  ".cpp": { mimeType: "text/plain", kind: "text" },
  ".hpp": { mimeType: "text/plain", kind: "text" },
  ".cs": { mimeType: "text/plain", kind: "text" },
  ".go": { mimeType: "text/plain", kind: "text" },
  ".rs": { mimeType: "text/plain", kind: "text" },
  ".rb": { mimeType: "text/plain", kind: "text" },
  ".php": { mimeType: "text/plain", kind: "text" },
  ".swift": { mimeType: "text/plain", kind: "text" },
  ".kt": { mimeType: "text/plain", kind: "text" },
  ".kts": { mimeType: "text/plain", kind: "text" },
  ".scala": { mimeType: "text/plain", kind: "text" },
  ".sql": { mimeType: "text/plain", kind: "text" },
  ".sh": { mimeType: "text/plain", kind: "text" },
  ".r": { mimeType: "text/plain", kind: "text" },
  ".jl": { mimeType: "text/plain", kind: "text" },
  ".lua": { mimeType: "text/plain", kind: "text" },
  ".dart": { mimeType: "text/plain", kind: "text" },
  ".vue": { mimeType: "text/plain", kind: "text" },
  ".svelte": { mimeType: "text/plain", kind: "text" },
  ".css": { mimeType: "text/plain", kind: "text" },
  ".scss": { mimeType: "text/plain", kind: "text" },
  ".html": { mimeType: "text/plain", kind: "text" },
  ".htm": { mimeType: "text/plain", kind: "text" },
  ".xml": { mimeType: "text/plain", kind: "text" },
  ".yaml": { mimeType: "text/plain", kind: "text" },
  ".yml": { mimeType: "text/plain", kind: "text" },
  ".toml": { mimeType: "text/plain", kind: "text" },
  ".ini": { mimeType: "text/plain", kind: "text" },
  ".gradle": { mimeType: "text/plain", kind: "text" },
  ".properties": { mimeType: "text/plain", kind: "text" },
  ".gitignore": { mimeType: "text/plain", kind: "text" },
  ".env.example": { mimeType: "text/plain", kind: "text" },
};

const declaredAliases = new Map<string, Set<string>>([
  ["application/vnd.openxmlformats-officedocument.wordprocessingml.document", new Set(["application/vnd.openxmlformats-officedocument.wordprocessingml.document"])],
  ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", new Set(["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"])],
  ["application/vnd.openxmlformats-officedocument.presentationml.presentation", new Set(["application/vnd.openxmlformats-officedocument.presentationml.presentation"])],
  ["application/zip", new Set(["application/zip", "application/x-zip-compressed"])],
  ["audio/wav", new Set(["audio/wav", "audio/x-wav", "audio/wave"])],
  ["audio/mp4", new Set(["audio/mp4", "audio/x-m4a"])],
  ["video/x-msvideo", new Set(["video/x-msvideo", "video/avi"])],
  ["text/plain", new Set([
    "text/plain", "text/javascript", "application/javascript", "application/x-javascript", "text/x-python", "application/x-python-code",
    "application/typescript", "text/typescript", "video/mp2t", "text/css", "text/html", "application/xhtml+xml", "application/xml",
    "text/xml", "text/markdown", "text/x-markdown", "text/x-shellscript", "application/x-sh", "text/x-java-source", "text/x-c",
    "text/x-c++", "text/x-rust", "application/x-httpd-php", "text/x-sql", "application/yaml", "text/yaml",
  ])],
]);

function extensionOf(name: string) {
  const dot = name.lastIndexOf(".");
  return dot < 0 ? "" : name.slice(dot).toLowerCase();
}

function hasPrefix(bytes: Uint8Array, prefix: readonly number[]) {
  return bytes.length >= prefix.length && prefix.every((value, index) => bytes[index] === value);
}

function hasAscii(bytes: Uint8Array, start: number, value: string) {
  return bytes.length >= start + value.length && String.fromCharCode(...bytes.slice(start, start + value.length)) === value;
}

function hasMp4Brand(bytes: Uint8Array) {
  return bytes.length >= 12 && hasAscii(bytes, 4, "ftyp");
}

function validateDeclaredMime(declared: string, expected: string) {
  const normalized = declared.split(";", 1)[0]?.trim().toLowerCase() ?? "";
  if (!normalized || normalized === "application/octet-stream" || normalized === expected) return;
  const aliases = declaredAliases.get(expected);
  if (aliases?.has(normalized)) return;
  if (expected === "application/json" && normalized === "text/json") return;
  if (expected === "text/csv" && ["application/csv", "application/vnd.ms-excel", "text/comma-separated-values"].includes(normalized)) return;
  throw new FileInspectionError("The browser's file type doesn't match the selected file format.");
}

function requireText(bytes: Uint8Array, extension: string) {
  if (bytes.length === 0) throw new FileInspectionError("This file is empty.");
  if (bytes.includes(0)) throw new FileInspectionError("This text file contains binary data and can't be analyzed safely.");
  let content: string;
  try {
    content = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new FileInspectionError("This file isn't valid UTF-8 text.");
  }
  if (extension === ".json") {
    try {
      JSON.parse(content);
    } catch {
      throw new FileInspectionError("This file isn't valid JSON.");
    }
  }
  return content;
}

function validateBinary(extension: string, bytes: Uint8Array, archive?: ArchiveManifest) {
  if ([".docx", ".xlsx", ".pptx", ".zip"].includes(extension)) {
    if (!hasPrefix(bytes, [0x50, 0x4b, 0x03, 0x04])) throw new FileInspectionError("The file extension says ZIP, but the file contents aren't a ZIP archive.");
    const names = new Set(archive?.entries.map((entry) => entry.name) ?? []);
    if (extension === ".docx" && !(names.has("[Content_Types].xml") && names.has("word/document.xml"))) {
      throw new FileInspectionError("This isn't a valid Word DOCX document.");
    }
    if (extension === ".xlsx" && !(names.has("[Content_Types].xml") && names.has("xl/workbook.xml"))) {
      throw new FileInspectionError("This isn't a valid Excel XLSX workbook.");
    }
    if (extension === ".pptx" && !(names.has("[Content_Types].xml") && names.has("ppt/presentation.xml"))) {
      throw new FileInspectionError("This isn't a valid PowerPoint PPTX presentation.");
    }
    if (extension === ".zip" && !archive?.entries.length) throw new FileInspectionError("This ZIP archive is empty.");
    return;
  }
  if (extension === ".pdf" && !hasPrefix(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d])) throw new FileInspectionError("This file isn't a valid PDF.");
  if (extension === ".png" && !hasPrefix(bytes, [137, 80, 78, 71, 13, 10, 26, 10])) throw new FileInspectionError("This file isn't a valid PNG image.");
  if ([".jpg", ".jpeg"].includes(extension) && !hasPrefix(bytes, [0xff, 0xd8, 0xff])) throw new FileInspectionError("This file isn't a valid JPEG image.");
  if (extension === ".webp" && !(hasAscii(bytes, 0, "RIFF") && hasAscii(bytes, 8, "WEBP"))) throw new FileInspectionError("This file isn't a valid WebP image.");
  if (extension === ".mp3" && !(hasAscii(bytes, 0, "ID3") || (bytes.length > 1 && bytes[0] === 0xff && ((bytes[1] ?? 0) & 0xe0) === 0xe0))) throw new FileInspectionError("This file isn't a valid MP3 audio file.");
  if (extension === ".wav" && !(hasAscii(bytes, 0, "RIFF") && hasAscii(bytes, 8, "WAVE"))) throw new FileInspectionError("This file isn't a valid WAV audio file.");
  if (extension === ".ogg" || extension === ".oga") if (!hasAscii(bytes, 0, "OggS")) throw new FileInspectionError("This file isn't a valid Ogg audio file.");
  if (extension === ".flac" && !hasAscii(bytes, 0, "fLaC")) throw new FileInspectionError("This file isn't a valid FLAC audio file.");
  if (extension === ".aac" && !(bytes.length > 1 && bytes[0] === 0xff && ((bytes[1] ?? 0) & 0xf6) === 0xf0)) throw new FileInspectionError("This file isn't a valid AAC audio file.");
  if ([".m4a", ".mp4", ".mov", ".3gp"].includes(extension) && !hasMp4Brand(bytes)) throw new FileInspectionError("This file isn't a valid MP4-family media file.");
  if (extension === ".webm" && !hasPrefix(bytes, [0x1a, 0x45, 0xdf, 0xa3])) throw new FileInspectionError("This file isn't a valid WebM file.");
  if ([".mpeg", ".mpg"].includes(extension) && !hasPrefix(bytes, [0, 0, 1])) throw new FileInspectionError("This file isn't a valid MPEG video file.");
  if (extension === ".avi" && !(hasAscii(bytes, 0, "RIFF") && hasAscii(bytes, 8, "AVI "))) throw new FileInspectionError("This file isn't a valid AVI video file.");
}

export async function inspectUploadedFile(input: {
  name: string;
  declaredMime: string;
  bytes: Buffer;
}): Promise<FileInspection> {
  const name = input.name.replaceAll("\\", "/").split("/").at(-1)?.replace(/[\u0000-\u001f\u007f]/g, "").trim() ?? "";
  if (!name || name.length > 240) throw new FileInspectionError("File names must be between 1 and 240 characters.");
  if (input.bytes.length === 0) throw new FileInspectionError("This file is empty.");
  if (input.bytes.length > MAX_FILE_BYTES) throw new FileInspectionError("Each file must be 20 MB or smaller.");

  const lowerName = name.toLowerCase();
  const extension = lowerName.endsWith(".env.example") ? ".env.example" : extensionOf(name);
  const spec = MIME_BY_EXTENSION[extension];
  if (!spec) throw new FileInspectionError("This file type isn't supported. Choose a PDF, Office document, image, audio/video file, text, source file, or ZIP archive.");
  validateDeclaredMime(input.declaredMime, spec.mimeType);

  let archive: ArchiveManifest | undefined;
  if ([".docx", ".xlsx", ".pptx", ".zip"].includes(extension)) {
    try {
      archive = await inspectArchive(input.bytes);
    } catch (error) {
      if (error instanceof FileInspectionError) throw error;
      throw new FileInspectionError(error instanceof Error ? error.message : "This ZIP archive couldn't be read safely.");
    }
  }

  if (spec.kind === "text") requireText(input.bytes, extension);
  else validateBinary(extension, input.bytes, archive);
  return { name, mimeType: spec.mimeType, kind: spec.kind, ...(archive ? { archive } : {}) };
}

export function isTextMime(mimeType: string) {
  return mimeType === "text/csv" || mimeType === "text/plain" || mimeType === "application/json";
}
