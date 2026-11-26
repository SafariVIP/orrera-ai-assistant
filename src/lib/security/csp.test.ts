import assert from "node:assert/strict";
import { test } from "node:test";
import { createContentSecurityPolicy } from "./csp";

test("production CSP uses a nonce and omits unsafe inline/eval scripts", () => {
  const policy = createContentSecurityPolicy({ nonce: "secure-nonce_123", development: false, supabaseUrl: "https://sample.supabase.co" });
  assert.match(policy, /script-src[^;]*'nonce-secure-nonce_123'[^;]*'strict-dynamic'/);
  assert.doesNotMatch(policy, /script-src[^;]*'unsafe-(?:inline|eval)'/);
  assert.match(policy, /img-src[^;]*https:\/\/sample\.supabase\.co/);
  assert.match(policy, /connect-src[^;]*wss:\/\/sample\.supabase\.co/);
  assert.match(policy, /worker-src 'self' blob:/);
  assert.match(policy, /frame-ancestors 'none'/);
  assert.match(policy, /upgrade-insecure-requests/);
});

test("development CSP adds eval only for Next's development runtime", () => {
  const policy = createContentSecurityPolicy({ nonce: "dev-nonce", development: true });
  assert.match(policy, /script-src[^;]*'unsafe-eval'/);
  assert.doesNotMatch(policy, /script-src[^;]*'unsafe-inline'/);
  assert.doesNotMatch(policy, /upgrade-insecure-requests/);
});
