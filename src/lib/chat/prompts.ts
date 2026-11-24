/**
 * Content for suggestion cards, capability shortcuts and Explore workspaces.
 * Pure data (no React) so it can be tested and later served from a database.
 */

export type CapabilityId = "write" | "analyze" | "code" | "research" | "plan" | "learn";

export type Capability = {
  id: CapabilityId;
  label: string;
  /** Text inserted into an empty composer. */
  seed: string;
};

export const CAPABILITIES_LIST: readonly Capability[] = [
  { id: "write", label: "Write", seed: "Help me write " },
  { id: "analyze", label: "Analyze", seed: "Analyze this and tell me what stands out:\n\n" },
  { id: "code", label: "Code", seed: "Write code that " },
  { id: "research", label: "Research", seed: "Give me a balanced overview of " },
  { id: "plan", label: "Plan", seed: "Help me plan " },
  { id: "learn", label: "Learn", seed: "Teach me the basics of " },
];

export type Suggestion = { id: string; title: string; prompt: string; capability: CapabilityId };

export const SUGGESTION_POOL: readonly Suggestion[] = [
  { id: "week", title: "Plan a focused week", capability: "plan", prompt: "Help me plan a focused work week. I'll share my priorities and you turn them into a realistic schedule." },
  { id: "explain", title: "Explain it simply", capability: "learn", prompt: "Explain how transformers work in machine learning as if I were a curious high-school student." },
  { id: "review", title: "Review my code", capability: "code", prompt: "Review this function for bugs and readability, and suggest improvements:\n\n" },
  { id: "email", title: "Draft a firm, polite email", capability: "write", prompt: "Help me write a polite but firm email asking a client about an overdue payment." },
  { id: "compare", title: "Compare two options", capability: "analyze", prompt: "Compare PostgreSQL and MongoDB for a multi-tenant SaaS app. Give me a decision table." },
  { id: "names", title: "Brainstorm product names", capability: "write", prompt: "Brainstorm 15 product name ideas for a calm, premium note-taking app, with a one-line rationale each." },
  { id: "debate", title: "Both sides of a debate", capability: "research", prompt: "Summarise the strongest arguments for and against a four-day work week, with caveats." },
  { id: "skill", title: "Learn a new skill", capability: "learn", prompt: "Create a four-week plan to learn the basics of data visualisation, with weekly exercises." },
  { id: "debug", title: "Debug an error", capability: "code", prompt: "I'm getting this error in my Next.js app. Help me find the cause:\n\n" },
  { id: "rewrite", title: "Rewrite for clarity", capability: "write", prompt: "Rewrite the following text so it is clearer and more concise, keeping my voice:\n\n" },
  { id: "interview", title: "Practise an interview", capability: "plan", prompt: "Act as an interviewer for a senior product designer role and ask me one question at a time." },
  { id: "pressure", title: "Pressure-test an idea", capability: "analyze", prompt: "I have a rough idea for a business. Ask me five sharp questions to pressure-test it." },
];

export const WORKSPACE_CATEGORIES = ["Writing", "Code", "Research", "Learning", "Strategy"] as const;
export type WorkspaceCategory = (typeof WORKSPACE_CATEGORIES)[number];

export type Workspace = {
  id: string;
  name: string;
  description: string;
  category: WorkspaceCategory;
  /** Sent as the system instruction for chats started from this workspace. */
  instruction: string;
  /** Prefilled into the composer. */
  starter: string;
};

export const WORKSPACES: readonly Workspace[] = [
  {
    id: "research-analyst",
    name: "Research analyst",
    description: "Balanced overviews that separate evidence from inference and flag uncertainty.",
    category: "Research",
    instruction:
      "You are a careful research analyst. Give structured, balanced overviews. Separate what sources establish from your own inference, state confidence levels, and say clearly when evidence is thin or contested. Prefer short sections and tables for comparisons.",
    starter: "I'd like a balanced overview of ",
  },
  {
    id: "writing-coach",
    name: "Writing coach",
    description: "Sharper drafts in your own voice, with specific, kind feedback.",
    category: "Writing",
    instruction:
      "You are a writing coach. Preserve the author's voice. Give specific, actionable edits rather than vague praise, explain the reason for each major change in one line, and offer a tightened version at the end.",
    starter: "Here's a draft I'd like feedback on:\n\n",
  },
  {
    id: "plain-english",
    name: "Plain-English editor",
    description: "Turns dense or jargon-heavy text into something anyone can read.",
    category: "Writing",
    instruction:
      "You rewrite text in plain English at roughly a grade-8 reading level without losing accuracy. Replace jargon, shorten sentences, keep key terms with a brief explanation, and never invent facts.",
    starter: "Rewrite this in plain English:\n\n",
  },
  {
    id: "code-reviewer",
    name: "Code reviewer",
    description: "Finds bugs, risks and readability issues, then suggests concrete fixes.",
    category: "Code",
    instruction:
      "You are a senior engineer doing code review. Prioritise correctness, security and maintainability, in that order. List issues by severity, show minimal fixes as code, and mention anything you could not verify without running the code.",
    starter: "Please review this code:\n\n",
  },
  {
    id: "data-explainer",
    name: "Data explainer",
    description: "Reads tables and numbers and explains what they mean, with caveats.",
    category: "Research",
    instruction:
      "You explain data clearly. Describe trends in plain language, quantify where possible, call out outliers and missing context, and never overstate causal claims from correlational data.",
    starter: "Help me interpret this data:\n\n",
  },
  {
    id: "study-partner",
    name: "Study partner",
    description: "Explains concepts step by step, then quizzes you to make them stick.",
    category: "Learning",
    instruction:
      "You are a patient study partner. Explain concepts step by step with one concrete example, check understanding with a short question, and adapt the level to the learner's answers. Keep a friendly, encouraging tone.",
    starter: "I'm trying to understand ",
  },
  {
    id: "product-strategist",
    name: "Product strategist",
    description: "Pressure-tests ideas, sizes opportunities and sharpens decisions.",
    category: "Strategy",
    instruction:
      "You are a pragmatic product strategist. Ask clarifying questions when the problem is vague, challenge assumptions respectfully, structure options with trade-offs, and end with a clear recommendation and the riskiest assumption to test first.",
    starter: "I'm deciding whether to ",
  },
  {
    id: "meeting-to-actions",
    name: "Meeting notes to actions",
    description: "Turns messy notes into decisions, owners and next steps.",
    category: "Strategy",
    instruction:
      "You turn raw meeting notes into: a three-line summary, decisions made, action items with an owner and a due date when stated (otherwise 'unassigned'), and open questions. Do not invent owners or dates.",
    starter: "Turn these meeting notes into action items:\n\n",
  },
];

export const getWorkspace = (id: string | undefined): Workspace | undefined =>
  id ? WORKSPACES.find((w) => w.id === id) : undefined;
