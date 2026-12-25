import type { ReviewItem } from "./types";

export const siblingGroup = (item: ReviewItem): string | null => {
  const card = item.syntax;
  return card && (card.kind === "cloze" || card.kind === "bidirectional")
    ? JSON.stringify([item.file.path, card.line, card.kind]) : null;
};

/** Only reorder adjacent siblings when an alternative exists; never drop a card. */
export function spaceReviewSiblings(items: ReviewItem[]): ReviewItem[] {
  const pending = [...items], result: ReviewItem[] = [];
  let lastGroup: string | null = null;
  for (let i = 0; i < pending.length; i++) {
    const item = pending[i], group = siblingGroup(item);
    if (group && group === lastGroup) {
      const fresh = item.card.s == null;
      const next = pending.findIndex((other, index) => index > i && (other.card.s == null) === fresh && siblingGroup(other) !== group);
      if (next !== -1) {
        const [alternate] = pending.splice(next, 1);
        result.push(alternate);
      }
    }
    result.push(item);
    lastGroup = group;
  }
  return result;
}

export function spreadSplitSiblings(queue: ReviewItem[], pos: number, current: ReviewItem, siblings: ReviewItem[]): void {
  queue.splice(pos, 1, current);
  const group = siblingGroup(current);
  let index = pos + 1;
  for (const sibling of siblings) {
    while (index < queue.length && siblingGroup(queue[index]) === group) index++;
    if (index < queue.length) index++;
    queue.splice(index++, 0, sibling);
  }
}
