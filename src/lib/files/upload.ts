import type { LibraryFile } from "./library";

export type FileUploadProgress = (progress: number) => void;
export type FileUploadResult = { file: LibraryFile; duplicate: boolean };

async function responseError(response: Response) {
  try {
    const data = await response.json() as { error?: { message?: string } };
    if (data.error?.message) return data.error.message;
  } catch {
    // Use the same generic error for proxy HTML and malformed bodies.
  }
  return "The file couldn't be stored. Please try again.";
}

function digestHex(bytes: ArrayBuffer) {
  return crypto.subtle.digest("SHA-256", bytes).then((digest) =>
    Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join(""),
  );
}

export async function uploadFile(
  file: File,
  id: string,
  projectId: string | undefined,
  signal: AbortSignal,
  onProgress: FileUploadProgress,
): Promise<FileUploadResult> {
  const bytes = await file.arrayBuffer();
  if (signal.aborted) throw new DOMException("Upload cancelled.", "AbortError");
  const sha256 = await digestHex(bytes);

  const check = await fetch("/api/files/check", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ sha256, ...(projectId ? { projectId } : {}) }),
    cache: "no-store",
    signal,
  });
  if (!check.ok) throw new Error(await responseError(check));
  const known = await check.json() as { file?: LibraryFile | null; duplicate?: boolean };
  if (known.file) {
    onProgress(100);
    return { file: known.file, duplicate: true };
  }

  return await new Promise<FileUploadResult>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const form = new FormData();
    form.set("id", id);
    form.set("sha256", sha256);
    if (projectId) form.set("projectId", projectId);
    form.set("file", file, file.name);

    const onAbort = () => xhr.abort();
    signal.addEventListener("abort", onAbort, { once: true });
    xhr.open("POST", "/api/files");
    xhr.withCredentials = true;
    xhr.responseType = "json";
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) onProgress(Math.min(98, Math.floor((event.loaded / event.total) * 98)));
    };
    xhr.onerror = () => {
      signal.removeEventListener("abort", onAbort);
      reject(new Error("The file upload was interrupted. Check your connection and retry."));
    };
    xhr.onabort = () => {
      signal.removeEventListener("abort", onAbort);
      reject(new DOMException("Upload cancelled.", "AbortError"));
    };
    xhr.onload = () => {
      signal.removeEventListener("abort", onAbort);
      const data = xhr.response as { file?: LibraryFile; duplicate?: boolean; error?: { message?: string } } | null;
      if (xhr.status < 200 || xhr.status >= 300 || !data?.file) {
        reject(new Error(data?.error?.message ?? "The file couldn't be stored. Please try again."));
        return;
      }
      onProgress(100);
      resolve({ file: data.file, duplicate: data.duplicate === true });
    };
    xhr.send(form);
  });
}

export async function deleteFile(id: string, signal?: AbortSignal): Promise<void> {
  const response = await fetch(`/api/files/${encodeURIComponent(id)}`, { method: "DELETE", signal });
  if (response.status === 404) return;
  if (!response.ok) throw new Error(await responseError(response));
}
