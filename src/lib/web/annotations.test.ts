import assert from "node:assert/strict";
import test from "node:test";
import type { Interactions } from "@google/genai";
import { citationText, sourcesFromCitations } from "./annotations";

test("grounding citations use only the provider's source URL and preserve UTF-8 segment offsets", () => {
  const text = "The café report is current. See [a made-up source](https://fake.invalid/article).";
  const endIndex = Buffer.byteLength("The café report is current.", "utf8");
  const citations: Interactions.URLCitation[] = [{
    type: "url_citation",
    url: "https://official.example/report",
    title: "Official report",
    start_index: 0,
    end_index: endIndex,
  }];
  const sources = sourcesFromCitations(citations);
  const answer = citationText(text, citations, sources);
  assert.match(answer, /\[1\]\(https:\/\/official\.example\/report\)/);
  assert.doesNotMatch(answer, /fake\.invalid/);
  assert.equal(sources[0]?.domain, "official.example");
});

test("source normalization ignores unsafe links and removes duplicate URLs", () => {
  const sources = sourcesFromCitations([
    { type: "url_citation", url: "javascript:alert(1)", title: "bad" },
    { type: "url_citation", url: "https://example.com/story", title: "Example story" },
    { type: "url_citation", url: "https://example.com/story", title: "Duplicate" },
    { type: "url_citation", url: "https://official.example/report" },
  ]);
  assert.equal(sources.length, 2);
  assert.equal(sources[0]?.url, "https://example.com/story");
  assert.equal(sources[0]?.title, "Example story");
  assert.equal(sources[1]?.title, "official.example");
});

test("ungrounded text cannot retain model-written source links", () => {
  const answer = citationText("Answer with a guessed URL https://fake.invalid/page", [], []);
  assert.equal(answer.includes("fake.invalid"), false);
});
