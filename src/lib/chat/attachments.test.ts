import assert from "node:assert/strict";
import { test } from "node:test";
import { validateFiles } from "./attachments";

const f = (name: string, size = 100, lastModified = 1) => ({ name, size, lastModified });

test("accepts normal files", () => {
  const out = validateFiles([], [f("a.pdf"), f("b.png")]);
  assert.equal(out.accepted.length, 2);
  assert.deepEqual(out.problems, []);
});

test("rejects blocked extensions, empty files and oversized files with a reason", () => {
  const out = validateFiles([], [f("run.EXE"), f("empty.txt", 0), f("huge.mov", 21 * 1024 * 1024), f("ok.md")]);
  assert.deepEqual(out.accepted.map((x) => x.name), ["ok.md"]);
  assert.equal(out.problems.length, 3);
  assert.match(out.problems[2] ?? "", /larger than 20 MB/);
});

test("skips exact duplicates silently", () => {
  const first = f("a.pdf");
  const out = validateFiles([first], [first, f("a.pdf", 100, 2)]);
  assert.deepEqual(out.accepted.map((x) => x.lastModified), [2]);
  assert.deepEqual(out.problems, []);
});

test("caps the number of attachments and reports it once", () => {
  const existing = Array.from({ length: 8 }, (_, i) => f(`e${i}.txt`));
  const out = validateFiles(existing, [f("n1.txt"), f("n2.txt"), f("n3.txt"), f("n4.txt")]);
  assert.equal(out.accepted.length, 2);
  assert.equal(out.problems.length, 1);
  assert.match(out.problems[0] ?? "", /up to 10 files/);
});
