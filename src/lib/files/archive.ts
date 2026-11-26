import * as yauzl from "yauzl";

export const MAX_ARCHIVE_ENTRIES = 1_000;
export const MAX_ARCHIVE_EXPANDED_BYTES = 100 * 1024 * 1024;
export const MAX_ARCHIVE_TEXT_BYTES = 5 * 1024 * 1024;
const MAX_ARCHIVE_TEXT_CHARS = 300_000;
const MAX_TEXT_ENTRY_BYTES = 1 * 1024 * 1024;

export type ArchiveEntry = { name: string; uncompressedSize: number; compressedSize: number };
export type ArchiveManifest = { entries: ArchiveEntry[]; expandedBytes: number };
export type ArchiveText = { text: string; included: string[]; skipped: string[]; truncated: boolean };

export class ArchiveValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ArchiveValidationError";
  }
}

function safeName(name: string): string {
  const normalized = name.replaceAll("\\", "/");
  if (normalized.startsWith("/") || /^[a-z]:/i.test(normalized) || normalized.split("/").some((part) => part === "..")) {
    throw new ArchiveValidationError("This archive contains an unsafe file path.");
  }
  return normalized;
}

async function openZip(buffer: Buffer): Promise<yauzl.ZipFile> {
  try {
    return await yauzl.fromBufferPromise(buffer, {
      autoClose: true,
      lazyEntries: true,
      decodeStrings: true,
      validateEntrySizes: true,
      strictFileNames: true,
    });
  } catch {
    throw new ArchiveValidationError("This file is not a valid, readable ZIP archive.");
  }
}

export async function inspectArchive(buffer: Buffer): Promise<ArchiveManifest> {
  const zip = await openZip(buffer);
  try {
    if (zip.entryCount < 1) throw new ArchiveValidationError("This archive is empty.");
    if (zip.entryCount > MAX_ARCHIVE_ENTRIES) {
      throw new ArchiveValidationError(`Archives may contain up to ${MAX_ARCHIVE_ENTRIES.toLocaleString()} entries.`);
    }

    const entries: ArchiveEntry[] = [];
    let expandedBytes = 0;
    for await (const entry of zip.eachEntry()) {
      const name = safeName(entry.fileName);
      if (entry.isEncrypted()) throw new ArchiveValidationError("Encrypted ZIP archives are not supported.");
      const unixType = (entry.externalFileAttributes >>> 16) & 0xf000;
      if (unixType === 0xa000) throw new ArchiveValidationError("ZIP archives containing symbolic links are not supported.");
      if (name.endsWith("/")) continue;
      if (!Number.isSafeInteger(entry.uncompressedSize) || entry.uncompressedSize < 0) {
        throw new ArchiveValidationError("This archive has invalid file sizes.");
      }
      expandedBytes += entry.uncompressedSize;
      if (expandedBytes > MAX_ARCHIVE_EXPANDED_BYTES) {
        throw new ArchiveValidationError("The archive expands beyond the 100 MB safety limit.");
      }
      if (entry.uncompressedSize > 1024 * 1024 && entry.compressedSize > 0 && entry.uncompressedSize / entry.compressedSize > 1_000) {
        throw new ArchiveValidationError("This archive contains a suspiciously compressed file.");
      }
      entries.push({ name, uncompressedSize: entry.uncompressedSize, compressedSize: entry.compressedSize });
    }
    if (entries.length === 0) throw new ArchiveValidationError("This archive has no files to analyze.");
    return { entries, expandedBytes };
  } catch (error) {
    zip.close();
    throw error;
  }
}

const TEXT_EXTENSIONS = new Set([
  ".txt", ".md", ".markdown", ".csv", ".json", ".jsonl", ".xml", ".html", ".htm", ".css", ".scss",
  ".js", ".jsx", ".mjs", ".cjs", ".ts", ".tsx", ".py", ".java", ".c", ".h", ".cc", ".cpp", ".hpp",
  ".cs", ".go", ".rs", ".rb", ".php", ".swift", ".kt", ".kts", ".scala", ".sql", ".sh", ".r", ".jl",
  ".lua", ".dart", ".vue", ".svelte", ".yaml", ".yml", ".toml", ".ini", ".gradle", ".properties",
]);
const TEXT_BASENAMES = new Set(["readme", "license", "makefile", "dockerfile", ".gitignore", ".env.example"]);
const IGNORED_SEGMENTS = new Set(["node_modules", ".git", "dist", "build", "coverage", "vendor", "__macosx"]);
const SENSITIVE_BASENAMES = new Set([".npmrc", ".pypirc", "id_rsa", "id_ed25519", "authorized_keys", "credentials", "secrets.json"]);

function isTextCandidate(name: string): boolean {
  const parts = name.split("/");
  if (parts.some((part) => IGNORED_SEGMENTS.has(part.toLowerCase()))) return false;
  const base = parts.at(-1)?.toLowerCase() ?? "";
  if ((base.startsWith(".env") && base !== ".env.example") || SENSITIVE_BASENAMES.has(base) || /\.(?:pem|key|p12|pfx|keystore)$/i.test(base)) return false;
  const dot = base.lastIndexOf(".");
  const ext = dot > 0 ? base.slice(dot) : "";
  return TEXT_EXTENSIONS.has(ext) || TEXT_BASENAMES.has(base);
}

async function readEntry(zip: yauzl.ZipFile, entry: yauzl.Entry): Promise<Buffer> {
  const stream = await zip.openReadStreamPromise(entry);
  const chunks: Buffer[] = [];
  let length = 0;
  for await (const chunk of stream) {
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    length += bytes.length;
    if (length > MAX_TEXT_ENTRY_BYTES) {
      stream.destroy();
      throw new ArchiveValidationError(`The archive entry ${safeName(entry.fileName)} exceeds the 1 MB text-file limit.`);
    }
    chunks.push(bytes);
  }
  return Buffer.concat(chunks, length);
}

export async function extractArchiveText(buffer: Buffer): Promise<ArchiveText> {
  const manifest = await inspectArchive(buffer);
  const zip = await openZip(buffer);
  try {
    const eligible = new Set(manifest.entries.filter((entry) => isTextCandidate(entry.name)).map((entry) => entry.name));
    const included: string[] = [];
    const skipped: string[] = [];
    const sections: string[] = [];
    let consumedBytes = 0;
    let consumedChars = 0;
    let truncated = false;

    for await (const entry of zip.eachEntry()) {
      const name = safeName(entry.fileName);
      if (name.endsWith("/")) continue;
      if (!eligible.has(name)) {
        skipped.push(name);
        continue;
      }
      if (entry.uncompressedSize > MAX_TEXT_ENTRY_BYTES || consumedBytes + entry.uncompressedSize > MAX_ARCHIVE_TEXT_BYTES) {
        skipped.push(name);
        continue;
      }
      const bytes = await readEntry(zip, entry);
      consumedBytes += bytes.length;
      let source: string;
      try {
        source = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      } catch {
        skipped.push(name);
        continue;
      }
      if (source.includes("\u0000")) {
        skipped.push(name);
        continue;
      }
      const remaining = MAX_ARCHIVE_TEXT_CHARS - consumedChars;
      if (remaining <= 0) {
        skipped.push(name);
        truncated = true;
        continue;
      }
      if (source.length > remaining) {
        source = source.slice(0, remaining);
        truncated = true;
      }
      included.push(name);
      consumedChars += source.length;
      sections.push(`${JSON.stringify(name)}\n${source}`);
    }

    if (included.length === 0) {
      throw new ArchiveValidationError("This ZIP contains no readable text or source-code files to analyze.");
    }
    const skippedSummary = skipped.length
      ? `\n[Archive note: ${skipped.length} other entries were not included: ${skipped.slice(0, 20).map((name) => JSON.stringify(name)).join(", ")}${skipped.length > 20 ? ", …" : ""}.]`
      : "";
    const truncationSummary = truncated ? "\n[Archive note: extracted text was capped for safe analysis.]" : "";
    return { text: sections.join("\n\n---\n\n") + skippedSummary + truncationSummary, included, skipped, truncated };
  } catch (error) {
    zip.close();
    throw error;
  }
}
