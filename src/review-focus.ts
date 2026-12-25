import type { ReviewItem, ReviewPlan } from "./types";

export function activeReviewFocus(plan: Pick<ReviewPlan, "focusUntil">, today: string): boolean {
  const until = plan.focusUntil;
  if (!until || !/^\d{4}-\d{2}-\d{2}$/.test(until) || until < today) return false;
  const date = new Date(until + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === until;
}

/** Reorder only due slots. A project never makes a new or future card due. */
export function prioritizeFocus(
  items: ReviewItem[], plans: ReviewPlan[], today: string, filesFor: (plan: ReviewPlan) => Iterable<string>,
): ReviewItem[] {
  const notes = new Set<string>(), syntax = new Set<string>();
  for (const plan of plans) {
    if (!activeReviewFocus(plan, today)) continue;
    for (const path of filesFor(plan)) {
      if (plan.content !== "syntax") notes.add(path);
      if (plan.content === "syntax" || plan.content === "both") syntax.add(path);
    }
  }
  if (!notes.size && !syntax.size) return items;
  const due = (item: ReviewItem) => item.card.s != null && !Number.isNaN(Number(item.card.s))
    && (!item.card.due || String(item.card.due).slice(0, 10) <= today);
  const focused: ReviewItem[] = [], rest: ReviewItem[] = [];
  for (const item of items) if (due(item)) {
    const includes = (item.type === "note" ? notes : syntax).has(item.file.path);
    (includes ? focused : rest).push(item);
  }
  const ordered = [...focused, ...rest];
  let next = 0;
  return items.map((item) => due(item) ? ordered[next++] : item);
}
