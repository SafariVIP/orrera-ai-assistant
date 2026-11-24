import assert from "node:assert/strict";
import { test } from "node:test";
import { conversationHref, isChatPath, parseConversationId, safeDecode } from "./route-utils";

test("parseConversationId", () => {
  assert.equal(parseConversationId("/chat/abc-123"), "abc-123");
  assert.equal(parseConversationId("/chat/abc-123/"), "abc-123");
  assert.equal(parseConversationId("/chat/a%20b"), "a b");
  assert.equal(parseConversationId("/chat"), null);
  assert.equal(parseConversationId("/"), null);
  assert.equal(parseConversationId("/projects/abc"), null);
  assert.equal(parseConversationId("/chat/%E0%A4%A"), null);
});

test("isChatPath", () => {
  for (const p of ["/", "/chat", "/chat/x"]) assert.equal(isChatPath(p), true, p);
  for (const p of ["/projects", "/library", "/explore", "/settings", "/chatty"]) assert.equal(isChatPath(p), false, p);
});

test("conversationHref round-trips", () => {
  assert.equal(parseConversationId(conversationHref("a b/c")), "a b/c"); // an encoded slash stays one path segment
  assert.equal(parseConversationId(conversationHref("abc")), "abc");
});

test("safeDecode tolerates malformed input", () => {
  assert.equal(safeDecode("a%20b"), "a b");
  assert.equal(safeDecode("100%"), "100%");
});
