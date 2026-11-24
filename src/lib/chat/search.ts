export type Searchable = {
  id: string;
  title: string;
  updatedAt: number;
  messages: readonly { text: string }[];
};

export type Snippet = { before: string; match: string; after: string };

export type SearchHit<C extends Searchable> = {
  conversation: C;
  score: number;
  field: "title" | "message";
  snippet?: Snippet;
};

export function tokenize(query: string): string[] {
  return query
    .toLowerCase()
    .split(/\s+/)
    .map((t) => t.trim())
    .filter(Boolean)
    .slice(0, 8);
}

function titleScore(title: string, token: string): number {
  if (title.startsWith(token)) return 120;
  if (title.includes(` ${token}`)) return 80;
  if (title.includes(token)) return 50;
  return 0;
}

function makeSnippet(text: string, token: string): Snippet | undefined {
  const flat = text.replace(/\s+/g, " ");
  const at = flat.toLowerCase().indexOf(token);
  if (at === -1) return undefined;
  const start = Math.max(0, at - 36);
  const end = Math.min(flat.length, at + token.length + 72);
  return {
    before: `${start > 0 ? "…" : ""}${flat.slice(start, at)}`,
    match: flat.slice(at, at + token.length),
    after: `${flat.slice(at + token.length, end)}${end < flat.length ? "…" : ""}`,
  };
}

/**
 * Local conversation search. Every token must match the title or some message.
 * Title matches outrank message matches; recency breaks ties.
 */
export function searchConversations<C extends Searchable>(
  items: readonly C[],
  query: string,
  limit = 20,
  now: number = Date.now(),
): SearchHit<C>[] {
  const tokens = tokenize(query);
  if (tokens.length === 0) return [];
  const hits: SearchHit<C>[] = [];

  for (const conversation of items) {
    const title = conversation.title.toLowerCase();
    let score = 0;
    let field: "title" | "message" = "message";
    let snippet: Snippet | undefined;
    let ok = true;

    for (const token of tokens) {
      const t = titleScore(title, token);
      if (t > 0) {
        score += t;
        field = "title";
        continue;
      }
      const message = conversation.messages.find((m) => m.text.toLowerCase().includes(token));
      if (!message) {
        ok = false;
        break;
      }
      score += 12;
      snippet ??= makeSnippet(message.text, token);
    }
    if (!ok) continue;

    const ageDays = Math.max(0, (now - conversation.updatedAt) / 86_400_000);
    score += Math.max(0, 10 - ageDays);
    hits.push({ conversation, score, field, snippet });
  }

  return hits.sort((a, b) => b.score - a.score).slice(0, limit);
}

/** Splits text into segments so matched tokens can be highlighted. */
export function splitHighlight(text: string, tokens: readonly string[]): { text: string; hit: boolean }[] {
  const needles = tokens.filter(Boolean).map((t) => t.toLowerCase());
  if (needles.length === 0 || !text) return [{ text, hit: false }];
  const lower = text.toLowerCase();
  const marks: boolean[] = new Array<boolean>(text.length).fill(false);
  for (const needle of needles) {
    let from = 0;
    for (;;) {
      const at = lower.indexOf(needle, from);
      if (at === -1) break;
      for (let i = at; i < at + needle.length; i++) marks[i] = true;
      from = at + needle.length;
    }
  }
  const out: { text: string; hit: boolean }[] = [];
  let current = "";
  let currentHit = marks[0] ?? false;
  for (let i = 0; i < text.length; i++) {
    const hit = marks[i] ?? false;
    if (hit !== currentHit) {
      out.push({ text: current, hit: currentHit });
      current = "";
      currentHit = hit;
    }
    current += text[i];
  }
  out.push({ text: current, hit: currentHit });
  return out;
}
