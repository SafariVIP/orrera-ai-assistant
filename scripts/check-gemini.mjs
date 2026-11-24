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
try {
  const pager = await ai.models.list({ config: { pageSize: 100 } });
  for await (const m of pager) {
    if (m.supportedActions?.includes("generateContent")) available.push(m.name?.replace(/^models\//, ""));
  }
} catch (error) {
  const status = typeof error === "object" && error !== null && "status" in error ? error.status : undefined;
  if (status === 401 || status === 403) console.error("Google rejected GEMINI_API_KEY. Check the server-side key in .env.local.");
  else if (typeof status === "number") console.error(`Could not list Gemini models (HTTP ${status}).`);
  else console.error("Could not reach the Gemini API. Check the network and try again.");
  process.exit(1);
}
console.log(`Models with generateContent (${available.length}):`);
for (const name of available.sort()) console.log(`  ${name}`);

let ok = true;
for (const id of configured) {
  const found = available.includes(id);
  console.log(`${found ? "OK     " : "MISSING"} configured model: ${id}`);
  if (!found) ok = false;
}

if (configured[0] && available.includes(configured[0])) {
  try {
    const res = await ai.models.generateContent({ model: configured[0], contents: "Reply with the single word: ready" });
    if (res.text?.trim()) console.log(`Test call (${configured[0]}): succeeded`);
    else {
      console.error(`Test call (${configured[0]}): the model returned an empty response.`);
      ok = false;
    }
  } catch (error) {
    const status = typeof error === "object" && error !== null && "status" in error ? error.status : undefined;
    if (typeof status === "number") console.error(`Test call (${configured[0]}) failed (HTTP ${status}).`);
    else console.error(`Test call (${configured[0]}) failed because the Gemini API could not be reached.`);
    ok = false;
  }
}
process.exitCode = ok ? 0 : 1;
