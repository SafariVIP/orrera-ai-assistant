export type FileAnalysisFixture = {
  name: string;
  mimeType: string;
  bytes: Buffer;
  mode: "native" | "text" | "zip";
  question: string;
  expected: string;
};

export function crc32(bytes: Buffer): number;
export function zipEntries(entries: Record<string, string | Buffer>): Buffer;
export function fixtures(): FileAnalysisFixture[];
