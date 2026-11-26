import type { WebSource } from "./types";

export const RESEARCH_STAGES = [
  { id: "understand", label: "Understand the objective" },
  { id: "plan", label: "Create a research plan" },
  { id: "queries", label: "Identify search queries" },
  { id: "search", label: "Search the web" },
  { id: "analyze", label: "Analyze the findings" },
  { id: "compare", label: "Compare conflicting claims" },
  { id: "gaps", label: "Identify information gaps" },
  { id: "report", label: "Write the report" },
] as const;

export type ResearchStage = (typeof RESEARCH_STAGES)[number]["id"];
export type ResearchPlan = { approach: string; steps: string[]; queries: string[] };
export type ResearchEvent =
  | { type: "progress"; stage: ResearchStage; detail: string }
  | { type: "plan"; plan: ResearchPlan }
  | { type: "result"; report: string; sources: WebSource[]; queries: string[]; retrievedAt: string; suggestionsHtml?: string }
  | { type: "error"; code: string; message: string };
