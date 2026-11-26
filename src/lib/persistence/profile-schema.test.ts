import assert from "node:assert/strict";
import { test } from "node:test";
import { profileInputSchema } from "./profile-schema";

test("profile names are trimmed and bounded", () => {
  assert.deepEqual(profileInputSchema.parse({ displayName: "  Safar  " }), { displayName: "Safar" });
  assert.equal(profileInputSchema.safeParse({ displayName: " " }).success, false);
  assert.equal(profileInputSchema.safeParse({ displayName: "x".repeat(121) }).success, false);
  assert.equal(profileInputSchema.safeParse({ displayName: "Name", user_id: "another-user" }).success, false);
});
