import assert from "node:assert/strict";
import { test } from "node:test";
import { normalizeSuggestionHref } from "./suggestion-links";

test("suggestion links accept only HTTPS and reject credentials and executable schemes", () => {
  assert.equal(normalizeSuggestionHref("https://www.google.com/search?q=climate"), "https://www.google.com/search?q=climate");
  assert.equal(normalizeSuggestionHref("/search?q=climate"), "https://www.google.com/search?q=climate");
  assert.equal(normalizeSuggestionHref("javascript:alert(1)"), null);
  assert.equal(normalizeSuggestionHref("data:text/html,<script>alert(1)</script>"), null);
  assert.equal(normalizeSuggestionHref("http://example.com"), null);
  assert.equal(normalizeSuggestionHref("https://user:password@example.com"), null);
});
