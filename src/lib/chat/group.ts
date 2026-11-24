export type GroupKey = "pinned" | "today" | "yesterday" | "week" | "month" | "older";

export const GROUP_LABELS: Record<GroupKey, string> = {
  pinned: "Pinned",
  today: "Today",
  yesterday: "Yesterday",
  week: "Previous 7 days",
  month: "Previous 30 days",
  older: "Older",
};

const ORDER: GroupKey[] = ["pinned", "today", "yesterday", "week", "month", "older"];

type Groupable = { id: string; updatedAt: number; pinned?: boolean };

function startOfDay(ts: number, offsetDays = 0): number {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + offsetDays);
  return d.getTime();
}

/** Groups items by recency (local calendar days). Pinned items form their own first group. */
export function groupByRecency<T extends Groupable>(
  items: readonly T[],
  now: number = Date.now(),
): { key: GroupKey; label: string; items: T[] }[] {
  const today = startOfDay(now);
  const yesterday = startOfDay(now, -1);
  const week = startOfDay(now, -7);
  const month = startOfDay(now, -30);

  const buckets = new Map<GroupKey, T[]>();
  const sorted = [...items].sort((a, b) => b.updatedAt - a.updatedAt);
  for (const item of sorted) {
    let key: GroupKey;
    if (item.pinned) key = "pinned";
    else if (item.updatedAt >= today) key = "today";
    else if (item.updatedAt >= yesterday) key = "yesterday";
    else if (item.updatedAt >= week) key = "week";
    else if (item.updatedAt >= month) key = "month";
    else key = "older";
    const list = buckets.get(key);
    if (list) list.push(item);
    else buckets.set(key, [item]);
  }
  return ORDER.flatMap((key) => {
    const list = buckets.get(key);
    return list ? [{ key, label: GROUP_LABELS[key], items: list }] : [];
  });
}
