import type { ReviewHistoryEvent } from "./types";

/** First unaided grade per date; same-session retries aren't independent lapses. */
export function needsReviewRewrite(history: readonly ReviewHistoryEvent[] = []): boolean {
  const firstGrades = new Map<string, number>();
  for (const event of history) if (event.grade >= 1 && event.grade <= 4 && !firstGrades.has(event.date)) firstGrades.set(event.date, event.grade);
  const recent = [...firstGrades].sort(([a], [b]) => b.localeCompare(a)).slice(0, 5).map(([, grade]) => grade);
  // Stop prompting once the latest independent attempt succeeds.
  return recent[0] === 1 && recent.filter((grade) => grade === 1).length >= 4;
}

export function renderRewriteHint(parent: HTMLElement, t: (key: string) => string, edit: () => void, suspend: () => void): void {
  const hint = parent.createDiv({ cls: "lexis-rv-peek-controls lexis-rv-rewrite" });
  hint.createSpan({ text: t("review.rewriteHint") });
  const action = (key: string, run: () => void) => { hint.createEl("button", { text: t(key), attr: { type: "button" } }).onclick = run; };
  action("review.rewriteOpen", edit);
  action("review.rewriteContinue", () => hint.remove());
  action("review.suspend", suspend);
}
