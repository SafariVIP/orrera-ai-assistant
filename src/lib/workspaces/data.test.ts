import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { normalizeSheet, parseCsv, removeDuplicateRows, removeEmptyRows, summarizeDataset, toCsv, trimDataset } from "./data";

describe("workspace dataset tools", () => {
  it("parses quoted CSV cells, embedded newlines and escaped quotes", () => {
    const data = parseCsv('name,note\r\nAda,"says ""hello"""\r\nLin,"line one\nline two"');
    assert.deepEqual(data, { headers: ["name", "note"], rows: [["Ada", 'says "hello"'], ["Lin", "line one\nline two"]] });
  });
  it("summarizes numeric columns and missing cells", () => {
    const [amount] = summarizeDataset(parseCsv("item,amount\na,3\nb,5\nc,"));
    assert.equal(amount?.missing, 0);
    const numeric = summarizeDataset(parseCsv("item,amount\na,3\nb,5\nc,"))[1];
    assert.deepEqual([numeric?.missing, numeric?.mean, numeric?.median, numeric?.min, numeric?.max], [1, 4, 4, 3, 5]);
  });
  it("cleans rows, normalizes sheet cells, and exports valid escaped CSV", () => {
    const data = parseCsv(' name ,note\n Ada ,"x,y"\n Ada ,"x,y"\n,');
    const clean = removeEmptyRows(removeDuplicateRows(trimDataset(data)));
    assert.equal(clean.rows.length, 1);
    assert.equal(toCsv(clean), 'name,note\r\nAda,"x,y"');
    assert.deepEqual(normalizeSheet([["A", "B"], [1, null]]).rows, [["1", ""]]);
  });
});
