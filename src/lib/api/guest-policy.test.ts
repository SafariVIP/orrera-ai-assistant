import assert from "node:assert/strict";
import { test } from "node:test";
import { guestAccessAllowed } from "./guest-policy";

test("guests are allowed outside production", () => {
  assert.equal(guestAccessAllowed({ NODE_ENV: "development" }), true);
  assert.equal(guestAccessAllowed({ NODE_ENV: "test" }), true);
  assert.equal(guestAccessAllowed({}), true);
});

test("guests are refused in production unless explicitly enabled", () => {
  assert.equal(guestAccessAllowed({ NODE_ENV: "production" }), false);
  assert.equal(guestAccessAllowed({ NODE_ENV: "production", ALLOW_GUEST_AI: "" }), false);
  assert.equal(guestAccessAllowed({ NODE_ENV: "production", ALLOW_GUEST_AI: "yes" }), false);
  assert.equal(guestAccessAllowed({ NODE_ENV: "production", ALLOW_GUEST_AI: " TRUE " }), true);
});
