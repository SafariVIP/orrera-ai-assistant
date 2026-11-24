// Verifies the Gemini key and lists the models it can use.
// Usage: npm run check:gemini   (reads .env.local)
import { GoogleGenAI } from "@google/genai";

const apiKey = process.env.GEMINI_API_KEY;
if (!apiKey) {
  console.error("GEMINI_API_KEY is not set in .env.local");
  process.exit(1);
}

const ai = new GoogleGenAI({ apiKey });
const configured = [process.env.GEMINI_DEFAULT_MODEL, process.env.GEMINI_FAST_MODEL].filter(Boolean);

const available = [];
const pager = await ai.models.list({ config: { pageSize: 100 } });
for await (const m of pager) {
  if (m.supportedActions?.includes("generateContent")) available.push(m.name?.replace(/^models\//, ""));
}
console.log(`Models with generateContent (${available.length}):`);
for (const name of available.sort()) console.log(`  ${name}`);

let ok = true;
for (const id of configured) {
  const found = available.includes(id);
  console.log(`${found ? "OK     " : "MISSING"} configured model: ${id}`);
  if (!found) ok = false;
}

if (configured[0]) {
  const res = await ai.models.generateContent({ model: configured[0], contents: "Reply with the single word: ready" });
  console.log(`Test call (${configured[0]}): ${res.text?.trim()}`);
}
process.exit(ok ? 0 : 1);
