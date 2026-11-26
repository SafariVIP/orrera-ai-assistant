import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { calculateExpression, graphExpression } from "./math";

describe("safe workspace calculations", () => {
  it("evaluates arithmetic, functions and graph samples locally", () => {
    assert.equal(calculateExpression("2 * (4 + 1)"), 10);
    assert.equal(calculateExpression("sqrt(81) + x", { x: 2 }), 11);
    assert.equal(graphExpression("x^2", -1, 1, 3)[1]?.y, 0);
  });
  it("rejects assignments, property access, unsupported symbols and calls", () => {
    for (const expression of ["a + 2", "x=3", "constructor(1)", "document.body", "2 m", "(2+3)!"]) {
      assert.throws(() => calculateExpression(expression));
    }
  });
});
