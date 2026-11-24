import assert from "node:assert/strict";
import { test } from "node:test";
import { getClientIdentifier } from "./client-identifier";

test("prefers the proxy's direct client address and falls back to the first forwarded address", () => {
  assert.equal(getClientIdentifier(new Headers({ "x-real-ip": "192.0.2.4", "x-forwarded-for": "198.51.100.7" })), "192.0.2.4");
  assert.equal(getClientIdentifier(new Headers({ "x-forwarded-for": "198.51.100.7, 203.0.113.9" })), "198.51.100.7");
  assert.equal(getClientIdentifier(new Headers()), "unknown");
});
