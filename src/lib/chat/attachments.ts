import { ATTACHMENT_LIMITS } from "@/config/capabilities";
import { formatBytes } from "@/lib/utils";

type FileLike = { name: string; size: number; lastModified?: number };

export type ValidationResult<F extends FileLike> = { accepted: F[]; problems: string[] };

const extensionOf = (name: string) => {
  const dot = name.lastIndexOf(".");
  return dot === -1 ? "" : name.slice(dot).toLowerCase();
};

/**
 * Client-side pre-checks for files added to the composer. These improve feedback
 * only; the server re-validates type, size and content in Part 3.
 */
export function validateFiles<F extends FileLike>(existing: readonly FileLike[], incoming: readonly F[]): ValidationResult<F> {
  const accepted: F[] = [];
  const problems: string[] = [];
  const seen = new Set(existing.map((f) => `${f.name}:${f.size}:${f.lastModified ?? 0}`));
  let count = existing.length;

  for (const file of incoming) {
    const id = `${file.name}:${file.size}:${file.lastModified ?? 0}`;
    if ((ATTACHMENT_LIMITS.blockedExtensions as readonly string[]).includes(extensionOf(file.name))) {
      problems.push(`${file.name}: this file type isn't allowed.`);
    } else if (file.size === 0) {
      problems.push(`${file.name}: the file is empty.`);
    } else if (file.size > ATTACHMENT_LIMITS.maxBytes) {
      problems.push(`${file.name}: larger than ${formatBytes(ATTACHMENT_LIMITS.maxBytes)}.`);
    } else if (seen.has(id)) {
      // Silently skip exact duplicates (same name, size and date).
    } else if (count >= ATTACHMENT_LIMITS.maxFiles) {
      problems.push(`You can attach up to ${ATTACHMENT_LIMITS.maxFiles} files.`);
      break;
    } else {
      accepted.push(file);
      seen.add(id);
      count++;
    }
  }
  return { accepted, problems: [...new Set(problems)] };
}
