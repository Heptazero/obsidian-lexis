import { parseSyntaxCards, type FlashcardTemplates, type FlashcardParseOptions } from "./flashcard-syntax";
import { learningData, type LearningData } from "./learning-data";
import { renamePracticeKey } from "./review-batch";
import type { LexisSettings } from "./types";

export type RevisionPair = { oldId: string; newId: string };
export const reviewRevisionTemplates = (settings: LexisSettings): FlashcardTemplates => ({
  inline: settings.flashcardInlineTemplate, bidirectional: settings.flashcardBidirectionalTemplate,
  block: settings.flashcardBlockTemplate, cloze: settings.flashcardClozeTemplate,
});

export function prepareReviewRevision(markdown: string, path: string, ids: string[], templates: FlashcardTemplates, options?: FlashcardParseOptions) {
  const parsed = parseSyntaxCards(markdown, path, templates, options);
  const first = parsed.find(card => card.id === ids[0]);
  if (!first) return null;
  const group = parsed.filter(card => card.line < first.endLine && card.endLine > first.line);
  if (group.some(card => card.line !== first.line || card.endLine !== first.endLine || card.kind !== first.kind)
    || !ids.every(id => group.some(card => card.id === id))) return null;
  const starts = [0, ...[...markdown.matchAll(/\r\n|\n|\r/g)].map(match => match.index + match[0].length)];
  const start = starts[first.line], end = starts[first.endLine] ?? markdown.length;
  const full = markdown.slice(start, end), terminator = /(?:\r\n|\n|\r)$/.exec(full)?.[0] || "";
  const source = full.slice(0, full.length - terminator.length);
  const groupIds = new Set(group.map(card => card.id));
  const unrelated = parsed.filter(card => !groupIds.has(card.id)).map(card => [card.id, card.front, card.back]);
  return {
    source,
    revise(value: string) {
      const normalized = value.replace(/\r\n?|\n/g, "\n").replace(/\n+$/, "");
      const replacement = normalized.replaceAll("\n", /\r\n|\n|\r/.exec(full)?.[0] || "\n");
      const next = markdown.slice(0, start) + replacement + terminator + markdown.slice(end);
      const last = first.line + normalized.split("\n").length;
      const nextParsed = parseSyntaxCards(next, path, templates, options);
      const revised = nextParsed.filter(card => card.line < last && card.endLine > first.line);
      const rest = nextParsed.filter(card => card.line >= last || card.endLine <= first.line).map(card => [card.id, card.front, card.back]);
      if (JSON.stringify(rest) !== JSON.stringify(unrelated)) return null;
      if (!revised.length || revised.some(card => card.line !== first.line || card.endLine !== last || card.kind !== first.kind)) return null;
      const restIds = new Set(rest.map(card => card[0]));
      if (revised.some(card => restIds.has(card.id))) return null;
      const reused = revised.some((card, index) => groupIds.has(card.id) && card.id !== group[index]?.id);
      // A changed or reordered answer in a multi-cloze can assign one memory's
      // history to another. Retain progress only if each answer stays in order.
      const ambiguousCloze = first.kind === "cloze" && group.length > 1
        && group.some((card, index) => card.clozeAnswer !== revised[index]?.clozeAnswer);
      const pairs = !reused && !ambiguousCloze && group.length === revised.length
        ? group.map((card, index) => ({ oldId: card.id, newId: revised[index].id })) : null;
      return { markdown: next, ids: revised.map(card => card.id), pairs };
    },
  };
}

export function reviseSessionKeys(keys: string[] | undefined, pairs: RevisionPair[] | null): string[] | undefined {
  if (!keys || !pairs?.length) return keys;
  const map = new Map(pairs.map(({ oldId, newId }) => [key(oldId), key(newId)]));
  return [...new Set(keys.map(value => map.get(value) ?? value))];
}

const key = (id: string) => `syntax:${id}`;
export function revisionHasHistory(settings: LexisSettings, id: string): boolean {
  const k = key(id);
  return !!(settings.syntaxCardStates[id] || settings.reviewHistory[k]?.length
    || settings.reviewEvents.some(event => event.memberKeys.includes(k)) || settings.suspendedReviewItems[k]
    || Object.values(settings.reviewPracticeProgress || {}).some(progress => progress.counts[k] != null));
}

/** Explicit 1:1 rebind; fail closed if a target ID already carries progress. */
export function rebindReviewRevision(settings: LexisSettings, pairs: RevisionPair[], path: string): LearningData | null {
  const changes = pairs.filter(pair => pair.oldId !== pair.newId);
  if (new Set(pairs.map(pair => pair.newId)).size !== pairs.length || changes.some(pair => revisionHasHistory(settings, pair.newId))) return null;
  const draft = learningData(settings);
  const move = <T>(map: Record<string, T>, oldKey: string, newKey: string) => {
    if (Object.prototype.hasOwnProperty.call(map, oldKey)) { map[newKey] = map[oldKey]; delete map[oldKey]; }
  };
  for (const { oldId, newId } of changes) {
    const from = key(oldId), to = key(newId);
    move(draft.syntaxCardStates, oldId, newId);
    move(draft.reviewHistory, from, to);
    move(draft.reviewPriorities, from, to);
    move(draft.suspendedReviewItems, from, to);
    move(draft.reviewAddedAt, from, to);
    move(draft.reviewCardMeta, from, to);
    if (draft.reviewCardMeta[to]) draft.reviewCardMeta[to].filePath = path;
    renamePracticeKey(draft, from, to);
    for (const event of draft.reviewEvents) if (event.memberKeys.includes(from)) {
      event.memberKeys = event.memberKeys.map(member => member === from ? to : member);
    }
  }
  return draft;
}
