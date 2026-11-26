// Exercises the real Google Search grounding path and validates its returned citations.
import assert from "node:assert/strict";
import { googleSearchAnswer } from "../src/lib/web/grounding.ts";

const model = process.env.CHECK_SEARCH_MODEL || process.env.GEMINI_DEFAULT_MODEL;
if (!process.env.GEMINI_API_KEY || !model) {
  console.error("Set GEMINI_API_KEY and GEMINI_DEFAULT_MODEL in .env.local first.");
  process.exit(1);
}

const objective = "As of today, what is the latest Node.js release marked Current or LTS on the official Node.js release information? Include its version and status. Search the web now.";
let result;
try {
  result = await googleSearchAnswer({ model, contents: objective, signal: AbortSignal.timeout(120_000) });
} catch (error) {
  const status = typeof error === "object" && error !== null && "status" in error ? error.status : undefined;
  console.error(status === 429
    ? "Google Search grounding is over quota for this Gemini project (HTTP 429 RESOURCE_EXHAUSTED)."
    : `Google Search grounding failed${typeof status === "number" ? ` (HTTP ${status})` : ""}.`);
  process.exit(1);
}
assert.ok(result.queries.length > 0, "Google Search should return the actual queries it ran.");
assert.ok(result.sources.length > 0, "Google Search should return real source URLs.");
assert.ok(result.sources.some((source) => /nodejs\.org$/i.test(source.domain)), "Expected an official Node.js result for this query.");
const citedSources = result.sources.filter((source) => result.text.includes(`](${source.url})`));
assert.ok(citedSources.length > 0, "The answer should contain a clickable citation copied from grounding metadata.");

for (const source of citedSources) {
  const url = new URL(source.url);
  assert.ok(["https:", "http:"].includes(url.protocol), "Grounding citations should use web links.");
  assert.equal(url.hostname, source.domain, "The displayed domain should match the provider-returned URL.");
}

console.log(`Real search model: ${model}`);
console.log(`Actual queries: ${result.queries.join(" | ")}`);
console.log(`Answer:\n${result.text.slice(0, 2_500)}`);
console.log("Provider-returned cited source links:", JSON.stringify(citedSources.map(({ title, url, domain }) => ({ title, url, domain }))));
console.log(`Provider source cards: ${result.sources.length}; inline citations: ${citedSources.length}`);
