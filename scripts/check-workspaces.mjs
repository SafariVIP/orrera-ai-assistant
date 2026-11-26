// Makes a real generation request for every workspace. Usage: npm run check:workspaces
import { resolveModel } from "../src/lib/ai/models.ts";
import { generateWorkspaceResponse } from "../src/lib/workspaces/gemini.ts";

const model = resolveModel(process.env.GEMINI_DEFAULT_MODEL);
const cases = [
  { workspace: "code", task: "generate", prompt: "Write a JavaScript function called clamp that limits a number between min and max. Return the code only.", context: "File: clamp.js" },
  { workspace: "data", task: "analyze data", prompt: "Report the mean sales and highest city. Use only this tiny fixture.", context: "Computed sales: mean 15, min 10, max 20. Sample rows: [{city:'Lahore',sales:10},{city:'Karachi',sales:20}]" },
  { workspace: "writing", task: "email", prompt: "Draft a short polite email asking a teammate for a project update by Thursday." },
  { workspace: "learning", task: "quiz", prompt: "Make one beginner level multiple-choice question on adding fractions. Return a correct answer and explanation." },
  { workspace: "math", task: "solve with steps", prompt: "Solve 2x + 5 = 13, show each step and check the result." },
  { workspace: "creative", task: "brainstorm ideas", prompt: "Give three distinct story premises about a city where streetlights remember the people who passed beneath them." },
];

let failures = 0;
for (const item of cases) {
  try {
    const answer = await generateWorkspaceResponse(item, model);
    if (!answer.trim()) throw new Error("Empty response.");
    if (item.workspace === "learning") {
      const quiz = JSON.parse(answer);
      if (typeof quiz.question !== "string" || !Array.isArray(quiz.options) || quiz.options.length !== 4 || !Number.isInteger(quiz.answerIndex) || typeof quiz.explanation !== "string") throw new Error("Quiz response does not match the interactive quiz shape.");
    }
    const excerpt = answer.replace(/\s+/g, " ").slice(0, 160);
    console.log(`PASS ${item.workspace}: ${answer.length} characters · ${excerpt}`);
  } catch (error) {
    failures += 1;
    const status = typeof error === "object" && error !== null && "status" in error ? ` (HTTP ${error.status})` : "";
    console.error(`FAIL ${item.workspace}${status}: ${error instanceof Error ? error.message : String(error)}`);
  }
}
console.log(`${cases.length - failures}/${cases.length} workspaces returned real Gemini responses using ${model}.`);
process.exitCode = failures ? 1 : 0;
