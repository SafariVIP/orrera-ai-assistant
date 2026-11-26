import test from "node:test";
import assert from "node:assert/strict";
import { decodePcm16Base64, encodePcm16Base64, resampleMono } from "./audio-pcm";

test("resamples mono frames to the expected 16 kHz length", () => {
  const source = new Float32Array(480);
  source[0] = 1;
  source[3] = 0.5;
  const output = resampleMono(source, 48_000, 16_000);
  assert.equal(output.length, 160);
  assert.equal(output[0], 1);
  assert.equal(output[1], 0.5);
  assert.equal(output[2], 0);
});

test("encodes and decodes little-endian PCM16 samples", () => {
  const source = new Float32Array([-1, -0.5, 0, 0.5, 1]);
  const result = decodePcm16Base64(encodePcm16Base64(source));
  assert.equal(result.length, source.length);
  assert.ok(Math.abs((result[0] ?? 0) + 1) < 0.0001);
  assert.ok(Math.abs((result[1] ?? 0) + 0.5) < 0.0001);
  assert.equal(result[2], 0);
  assert.ok(Math.abs((result[3] ?? 0) - 0.5) < 0.0001);
  assert.ok(Math.abs((result[4] ?? 0) - 0.999969) < 0.0001);
});
