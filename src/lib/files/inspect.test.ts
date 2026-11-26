import assert from "node:assert/strict";
import { test } from "node:test";
import { fixtures, zipEntries } from "../../../scripts/file-analysis-fixtures.mjs";
import { FileInspectionError, inspectUploadedFile } from "./inspect";

const byName = (name: string) => {
  const value = fixtures().find((fixture) => fixture.name === name);
  assert.ok(value, `fixture ${name} exists`);
  return value;
};

async function rejectsFile(input: { name: string; mimeType: string; bytes: Buffer }, expected: RegExp) {
  await assert.rejects(
    inspectUploadedFile({ name: input.name, declaredMime: input.mimeType, bytes: input.bytes }),
    (error: unknown) => error instanceof FileInspectionError && expected.test(error.message),
  );
}

test("validates representative PDF, image, text, spreadsheet, document and ZIP fixtures", async () => {
  for (const fixture of fixtures()) {
    const inspected = await inspectUploadedFile({ name: fixture.name, declaredMime: fixture.mimeType, bytes: fixture.bytes });
    assert.equal(inspected.mimeType, fixture.mimeType);
    assert.equal(inspected.kind, fixture.mode === "zip" ? "zip" : fixture.mode === "text" ? "text" : fixture.mode === "native" ? "native" : "text");
  }
});

test("rejects unsupported extensions, MIME spoofing, malformed JSON and invalid binary signatures", async () => {
  await rejectsFile({ name: "payload.exe", mimeType: "application/octet-stream", bytes: Buffer.from("MZ") }, /isn't supported/);
  await rejectsFile({ name: "note.txt", mimeType: "image/png", bytes: Buffer.from("plain text") }, /doesn't match/);
  await rejectsFile({ name: "broken.json", mimeType: "application/json", bytes: Buffer.from("{oops}") }, /valid JSON/);
  await rejectsFile({ name: "broken.pdf", mimeType: "application/pdf", bytes: Buffer.from("not a PDF") }, /valid PDF/);
  await rejectsFile({ name: "broken.png", mimeType: "image/png", bytes: Buffer.from("\x89PNG") }, /valid PNG/);
});

test("requires Office ZIP structure and rejects unsafe archive paths", async () => {
  const invalidOffice = byName("project.zip");
  await rejectsFile({ ...invalidOffice, name: "fake.docx", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" }, /valid Word DOCX/);
  const traversal = zipEntries({ "../secret.txt": "private" });
  await rejectsFile({ name: "traversal.zip", mimeType: "application/zip", bytes: traversal }, /path/);
});
