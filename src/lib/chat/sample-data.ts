import { codeSaveKey, responseSaveKey } from "./ids";
import type { Conversation, Message, Project, SavedItem } from "./types";

/**
 * Development sample data so the interface can be reviewed with realistic
 * content before real conversations exist. Everything here is flagged
 * `sample: true`; the UI labels it as such and it can be removed in Settings.
 * None of it is model output.
 */

const H = 3_600_000;
const D = 24 * H;

const user = (id: string, text: string, at: number): Message => ({ id, role: "user", text, createdAt: at, status: "done" });
const assistant = (id: string, text: string, at: number): Message => ({
  id,
  role: "assistant",
  text,
  createdAt: at,
  status: "done",
});

export const DEBOUNCE_CODE = `export function debounce<A extends unknown[]>(
  fn: (...args: A) => void,
  waitMs: number,
) {
  let timer: ReturnType<typeof setTimeout> | undefined;

  const debounced = (...args: A) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), waitMs);
  };

  debounced.cancel = () => clearTimeout(timer);
  return debounced;
}`;

const LAUNCH_PLAN = `Here's a six-week plan that keeps scope honest. Treat the first two weeks as the ones you can't skip.

## Phases

1. **Weeks 1–2 · Foundations**: lock positioning, pricing and the launch checklist.
2. **Weeks 3–4 · Build the surface**: landing page, onboarding and a closed beta with 50 users.
3. **Weeks 5–6 · Launch and learn**: public release, a daily metrics review and one fix-forward sprint.

| Week | Focus | Exit criteria |
| --- | --- | --- |
| 1 | Positioning and pricing | One-sentence pitch tested with 5 users |
| 2 | Launch checklist | An owner and a date for every item |
| 3 | Landing page and onboarding | Sign-up to first note in under 2 minutes |
| 4 | Closed beta | 50 testers, top 5 issues triaged |
| 5 | Public launch | Press kit and support docs live |
| 6 | Learn and iterate | Retention baseline and a week-7 roadmap |

> **Risk to watch:** onboarding. If the first-run experience is slow, nothing downstream matters.

### This week

- [x] Write the one-sentence pitch
- [ ] Book five 20-minute user calls
- [ ] Draft the launch checklist

Want me to turn week 1 into a day-by-day schedule?`;

const DEBOUNCE_REPLY = `A debounce delays a call until things have gone quiet. Here's a small, typed version that also exposes \`cancel()\`:

\`\`\`ts
${DEBOUNCE_CODE}
\`\`\`

A few notes:

- **Generics** keep the argument types of \`fn\` intact, so call sites stay type-checked.
- **\`ReturnType<typeof setTimeout>\`** works in both browser and Node typings.
- Call \`cancel()\` in a cleanup function (for example a React effect) so a pending call never fires after unmount.

Usage:

\`\`\`ts
const search = debounce((query: string) => runSearch(query), 250);

input.addEventListener("input", (event) => {
  search((event.target as HTMLInputElement).value);
});
\`\`\``;

const SQL_REPLY = `A window function computes a value across a set of rows related to the current row **without collapsing them** the way \`GROUP BY\` does.

\`\`\`sql
SELECT
  customer_id,
  order_date,
  amount,
  SUM(amount) OVER (PARTITION BY customer_id ORDER BY order_date) AS running_total,
  ROW_NUMBER() OVER (PARTITION BY customer_id ORDER BY order_date DESC) AS recency_rank
FROM orders;
\`\`\`

- \`PARTITION BY\` splits rows into independent groups (here, one per customer).
- \`ORDER BY\` inside \`OVER\` defines the order used for running totals and ranks.
- \`recency_rank = 1\` is each customer's most recent order, handy for "latest row per group" queries.`;

export function buildSampleData(now: number): { conversations: Conversation[]; projects: Project[]; saved: SavedItem[] } {
  const conversations: Conversation[] = [
    {
      id: "sample-launch",
      title: "Planning a six-week product launch",
      createdAt: now - 1.6 * H,
      updatedAt: now - 1.5 * H,
      pinned: true,
      projectId: "sample-project-launch",
      sample: true,
      messages: [
        user("sample-launch-u1", "Help me plan the launch of a new note-taking app. We have six weeks and a small team.", now - 1.6 * H),
        assistant("sample-launch-a1", LAUNCH_PLAN, now - 1.5 * H),
      ],
    },
    {
      id: "sample-debounce",
      title: "Debounce a function in TypeScript",
      createdAt: now - 4.1 * H,
      updatedAt: now - 4 * H,
      sample: true,
      messages: [
        user("sample-debounce-u1", "Write a typed debounce helper in TypeScript that I can cancel.", now - 4.1 * H),
        assistant("sample-debounce-a1", DEBOUNCE_REPLY, now - 4 * H),
      ],
    },
    {
      id: "sample-paper",
      title: "Summarise a research paper on sleep",
      createdAt: now - 1 * D - 2.1 * H,
      updatedAt: now - 1 * D - 2 * H,
      sample: true,
      messages: [
        user("sample-paper-u1", "Summarise the main findings of a paper on sleep and memory in three bullets.", now - 1 * D - 2.1 * H),
        assistant(
          "sample-paper-a1",
          "Here is a three-bullet summary:\n\n- **Consolidation:** memories are strengthened during slow-wave sleep, not only while awake.\n- **Timing matters:** learning shortly before sleep improved recall more than the same learning followed by wakefulness.\n- **Limits:** the sample was small and mostly students, so treat effect sizes with caution.",
          now - 1 * D - 2 * H,
        ),
      ],
    },
    {
      id: "sample-lisbon",
      title: "Long weekend in Lisbon",
      createdAt: now - 3 * D - 0.1 * H,
      updatedAt: now - 3 * D,
      sample: true,
      messages: [
        user("sample-lisbon-u1", "Sketch a relaxed three-day Lisbon itinerary for two people who like food and walking.", now - 3 * D - 0.1 * H),
        assistant(
          "sample-lisbon-a1",
          "A relaxed pace works well in Lisbon:\n\n**Day 1 · Alfama and Baixa.** Morning walk up to Miradouro das Portas do Sol, lunch at a tasca, and a slow evening along the river.\n\n**Day 2 · Belém and LX Factory.** Pastéis de nata early, the monastery, then a late afternoon browsing LX Factory.\n\n**Day 3 · Príncipe Real.** Garden cafés, small shops and a long final dinner.",
          now - 3 * D,
        ),
      ],
    },
    {
      id: "sample-sql",
      title: "Window functions in SQL",
      createdAt: now - 5 * D - 0.1 * H,
      updatedAt: now - 5 * D,
      sample: true,
      messages: [
        user("sample-sql-u1", "Explain SQL window functions with one realistic example.", now - 5 * D - 0.1 * H),
        assistant("sample-sql-a1", SQL_REPLY, now - 5 * D),
      ],
    },
    {
      id: "sample-names",
      title: "Names for a calm notes app",
      createdAt: now - 12 * D - 0.1 * H,
      updatedAt: now - 12 * D,
      sample: true,
      messages: [
        user("sample-names-u1", "Give me eight name ideas for a calm, premium note-taking app.", now - 12 * D - 0.1 * H),
        assistant(
          "sample-names-a1",
          "Eight directions, each with a one-line rationale:\n\n1. **Quill**: a classic writing tool, friendly and short.\n2. **Margin**: where the best thoughts get written.\n3. **Hearth**: a warm place to keep ideas.\n4. **Folio**: organised, a little editorial.\n5. **Ember**: a small light that stays on.\n6. **Atlas**: everything you know, mapped.\n7. **Loom**: connected threads of thought.\n8. **Solace**: quiet by design.",
          now - 12 * D,
        ),
      ],
    },
    {
      id: "sample-email",
      title: "Rewrite an onboarding email",
      createdAt: now - 45 * D - 0.1 * H,
      updatedAt: now - 45 * D,
      sample: true,
      messages: [
        user("sample-email-u1", "Make this onboarding email shorter and warmer: 'Dear user, your account has been created.'", now - 45 * D - 0.1 * H),
        assistant(
          "sample-email-a1",
          "**Subject:** You're in. Welcome aboard\n\nHi there,\n\nYour account is ready. The quickest way to get going is to create your first note; it takes about a minute.\n\nIf you get stuck, just reply to this email and a real person will help.\n\nWelcome,\nThe team",
          now - 45 * D,
        ),
      ],
    },
  ];

  const projects: Project[] = [
    {
      id: "sample-project-launch",
      name: "Product launch",
      description: "Plan, messaging and beta feedback for the next release.",
      instructions: "You are a pragmatic launch strategist. Prefer checklists with owners and dates, and flag risks early.",
      color: "jade",
      createdAt: now - 20 * D,
      updatedAt: now - 1.5 * H,
      sample: true,
    },
    {
      id: "sample-project-research",
      name: "Research notes",
      description: "Papers, summaries and open questions.",
      instructions: "Be precise. Separate what the source claims from your own inference, and say when evidence is thin.",
      color: "amber",
      createdAt: now - 30 * D,
      updatedAt: now - 1 * D,
      sample: true,
    },
    {
      id: "sample-project-personal",
      name: "Personal",
      description: "Travel, writing and everyday questions.",
      instructions: "",
      color: "violet",
      createdAt: now - 60 * D,
      updatedAt: now - 3 * D,
      sample: true,
    },
  ];

  const saved: SavedItem[] = [
    {
      id: "sample-saved-plan",
      key: responseSaveKey("sample-launch-a1"),
      kind: "response",
      title: "Planning a six-week product launch",
      content: LAUNCH_PLAN,
      conversationId: "sample-launch",
      createdAt: now - 1.4 * H,
      sample: true,
    },
    {
      id: "sample-saved-debounce",
      key: codeSaveKey("sample-debounce-a1", DEBOUNCE_CODE),
      kind: "code",
      title: "debounce.ts",
      content: DEBOUNCE_CODE,
      language: "ts",
      conversationId: "sample-debounce",
      createdAt: now - 3.9 * H,
      sample: true,
    },
  ];

  return { conversations, projects, saved };
}
