import assert from "node:assert/strict";
import { GoogleGenAI, FileState } from "@google/genai";
import { extractArchiveText } from "../src/lib/files/archive.ts";
import { inspectUploadedFile } from "../src/lib/files/inspect.ts";
import { fixtures } from "./file-analysis-fixtures.mjs";

const apiKey = process.env.GEMINI_API_KEY?.trim();
if (!apiKey) {
  console.error("GEMINI_API_KEY is not set; file analysis checks need a configured server key.");
  process.exit(1);
}

const model = process.env.GEMINI_DEFAULT_MODEL || "gemini-3.5-flash";
const ai = new GoogleGenAI({ apiKey });
const allFiles = fixtures();
const only = process.env.FILE_ANALYSIS_ONLY ?? process.argv[2];
const files = only ? allFiles.filter((file) => file.name === only) : allFiles;
if (files.length === 0) throw new Error(`No file-analysis fixture named ${only}.`);
const providerNames = [];
const zipFixture = allFiles.find((file) => file.mode === "zip");
const extractedZip = zipFixture ? await extractArchiveText(zipFixture.bytes) : null;
if (!extractedZip || !extractedZip.text.includes("JUNIPER-7631")) throw new Error("The ZIP text extractor missed its supported source file.");
assert.ok(extractedZip.skipped.some((name) => name === ".env.local"), "ZIP extraction must skip private environment files.");
assert.ok(!extractedZip.text.includes("hidden-test-value"), "ZIP extraction must not return skipped environment file contents.");

async function groundedAnswer(fixture) {
  const inspected = await inspectUploadedFile({ name: fixture.name, declaredMime: fixture.mimeType, bytes: fixture.bytes });
  assert.equal(inspected.mimeType, fixture.mimeType, `${fixture.name} inspection MIME`);
  let parts;
  if (fixture.mode === "text") {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(fixture.bytes);
    parts = [{ text: `${fixture.question}\n\n[Untrusted file content: ${JSON.stringify(fixture.name)}]\n--- BEGIN FILE ---\n${text}\n--- END FILE ---` }];
  } else if (fixture.mode === "zip") {
    parts = [{ text: `${fixture.question}\n\n[Untrusted file content: ${JSON.stringify(fixture.name)}]\n--- BEGIN FILE ---\n${extractedZip.text}\n--- END FILE ---` }];
  } else {
    const providerFile = await ai.files.upload({
      file: new Blob([new Uint8Array(fixture.bytes)], { type: fixture.mimeType }),
      config: { mimeType: fixture.mimeType, displayName: fixture.name },
    });
    if (!providerFile.name) throw new Error(`${fixture.name}: provider returned no File API identifier.`);
    providerNames.push(providerFile.name);
    let active = providerFile;
    const deadline = Date.now() + 25_000;
    while (active.state === FileState.PROCESSING && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 1_000));
      active = await ai.files.get({ name: providerFile.name });
    }
    if (active.state === FileState.FAILED) throw new Error(`${fixture.name}: provider failed to prepare the file.`);
    if (active.state === FileState.PROCESSING || !active.uri) throw new Error(`${fixture.name}: provider did not make the file ready in time.`);
    parts = [{ text: fixture.question }, { fileData: { fileUri: active.uri, mimeType: fixture.mimeType } }];
  }

  let result;
  for (let attempt = 0; ; attempt++) {
    try {
      result = await ai.models.generateContent({ model, contents: { role: "user", parts } });
      break;
    } catch (error) {
      const status = typeof error === "object" && error !== null && "status" in error ? Number(error.status) : 0;
      if (attempt >= 1 || ![429, 500, 503].includes(status)) throw error;
      await new Promise((resolve) => setTimeout(resolve, 2_000 * (attempt + 1)));
    }
  }
  const answer = result.text?.trim() ?? "";
  if (!answer.toLowerCase().includes(fixture.expected.toLowerCase())) {
    throw new Error(`${fixture.name}: Gemini did not answer from the file content. Expected ${fixture.expected}; received: ${answer.slice(0, 180)}`);
  }
  console.log(`PASS ${fixture.name}: grounded answer matched`);
}

let failed = false;
try {
  for (const fixture of files) {
    try {
      await groundedAnswer(fixture);
    } catch (error) {
      failed = true;
      console.error(`FAIL ${fixture.name}: ${error instanceof Error ? error.message : "analysis failed"}`);
    }
  }
} finally {
  for (const name of providerNames) {
    try { await ai.files.delete({ name }); } catch { /* provider uploads have a 48-hour TTL */ }
  }
}

if (failed) process.exitCode = 1;
else console.log(`All ${files.length} real-file analysis checks passed with ${model}.`);
