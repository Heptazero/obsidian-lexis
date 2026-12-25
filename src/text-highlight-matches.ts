import type { LexisEntry } from "./types";
import type { TermMatcher } from "./term-matcher";

export interface TextHighlightMatch {
  start: number;
  end: number;
  key: string;
  entry: LexisEntry;
}

export function textHighlightMatches(
  text: string,
  patternOrMatcher: TermMatcher | string | null,
  resolveKey: (value: string) => string,
  index: Map<string, LexisEntry>,
): TextHighlightMatch[] {
  if (!text || !patternOrMatcher) return [];
  const matches: TextHighlightMatch[] = [];
  if (typeof patternOrMatcher !== "string") {
    for (const match of patternOrMatcher.findMatches(text)) {
      const key = index.has(match.key) ? match.key : resolveKey(text.slice(match.start, match.end));
      const entry = index.get(key);
      if (entry) matches.push({ start: match.start, end: match.end, key, entry });
    }
    return matches;
  }
  const regex = new RegExp(patternOrMatcher, "gi");
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text))) {
    const key = resolveKey(match[0]);
    const entry = index.get(key);
    if (entry) matches.push({ start: match.index, end: match.index + match[0].length, key, entry });
    if (!match[0].length) regex.lastIndex++;
  }
  return matches;
}
