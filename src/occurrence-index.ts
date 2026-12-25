import { compactMixedScriptSpacing } from "./match-text";

const ASCII_WORD_RUN = /[a-z0-9_]+/g;
const NON_ASCII_RUN = /[\p{L}\p{N}]+/gu;

function hasNonAscii(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    if (value.charCodeAt(i) >= 128) return true;
  }
  return false;
}

/**
 * Extract sound candidate-filter tokens from normalized text.
 * Every ASCII word run matches \b-bounded ASCII terms; non-ASCII runs emit
 * character bigrams (and unigrams for 1-char lookups) so candidate filtering
 * never produces false negatives.
 */
export function extractIndexTokens(raw: string): Set<string> {
  const tokens = new Set<string>();
  if (!raw) return tokens;
  const normalized = compactMixedScriptSpacing(raw.toLowerCase());

  let match: RegExpExecArray | null;
  ASCII_WORD_RUN.lastIndex = 0;
  while ((match = ASCII_WORD_RUN.exec(normalized))) {
    tokens.add(`w:${match[0]}`);
  }

  if (hasNonAscii(normalized)) {
    NON_ASCII_RUN.lastIndex = 0;
    while ((match = NON_ASCII_RUN.exec(normalized))) {
      const run = match[0];
      if (!hasNonAscii(run)) continue;
      const chars = [...run];
      for (let i = 0; i < chars.length; i++) {
        if ((chars[i].codePointAt(0) || 0) >= 128) {
          tokens.add(`u:${chars[i]}`);
        }
        if (i + 1 < chars.length && ((chars[i].codePointAt(0) || 0) >= 128 || (chars[i + 1].codePointAt(0) || 0) >= 128)) {
          tokens.add(`b:${chars[i]}${chars[i + 1]}`);
        }
      }
    }
  }
  return tokens;
}

export function extractQueryTokens(query: string): string[] {
  if (!query) return [];
  const normalized = compactMixedScriptSpacing(query.toLowerCase());
  const required = new Set<string>();

  let match: RegExpExecArray | null;
  ASCII_WORD_RUN.lastIndex = 0;
  while ((match = ASCII_WORD_RUN.exec(normalized))) {
    required.add(`w:${match[0]}`);
  }

  let addedBigram = false;
  const unigrams: string[] = [];
  if (hasNonAscii(normalized)) {
    NON_ASCII_RUN.lastIndex = 0;
    while ((match = NON_ASCII_RUN.exec(normalized))) {
      const run = match[0];
      if (!hasNonAscii(run)) continue;
      const chars = [...run];
      if (chars.length === 1) {
        unigrams.push(`u:${chars[0]}`);
        continue;
      }
      for (let i = 0; i + 1 < chars.length; i++) {
        if ((chars[i].codePointAt(0) || 0) >= 128 || (chars[i + 1].codePointAt(0) || 0) >= 128) {
          required.add(`b:${chars[i]}${chars[i + 1]}`);
          addedBigram = true;
        }
      }
    }
  }

  if (!addedBigram) {
    for (const uni of unigrams) required.add(uni);
  }
  return [...required];
}

/**
 * Incremental inverted index mapping normalized tokens to document keys.
 * Supports O(|doc|) per-file updates and smallest-posting-list-first intersections.
 */
export class OccurrenceInvertedIndex<T> {
  private nextId = 1;
  private readonly keyToId = new Map<string, number>();
  private readonly idToValue = new Map<number, T>();
  private readonly idToStamp = new Map<number, string>();
  private readonly docTokens = new Map<number, string[]>();
  private readonly postings = new Map<string, Set<number>>();

  get size(): number {
    return this.keyToId.size;
  }

  has(key: string): boolean {
    return this.keyToId.has(key);
  }

  getStamp(key: string): string | undefined {
    const id = this.keyToId.get(key);
    return id !== undefined ? this.idToStamp.get(id) : undefined;
  }

  keys(): IterableIterator<string> {
    return this.keyToId.keys();
  }

  upsert(key: string, value: T, text: string, stamp = ""): void {
    const existingId = this.keyToId.get(key);
    if (existingId !== undefined) {
      if (stamp && this.idToStamp.get(existingId) === stamp) {
        this.idToValue.set(existingId, value);
        return;
      }
      this.removeById(existingId);
    }

    const id = existingId ?? this.nextId++;
    this.keyToId.set(key, id);
    this.idToValue.set(id, value);
    this.idToStamp.set(id, stamp);

    const tokens = [...extractIndexTokens(text)];
    this.docTokens.set(id, tokens);
    for (const token of tokens) {
      let set = this.postings.get(token);
      if (!set) {
        set = new Set<number>();
        this.postings.set(token, set);
      }
      set.add(id);
    }
  }

  remove(key: string): void {
    const id = this.keyToId.get(key);
    if (id === undefined) return;
    this.removeById(id);
    this.keyToId.delete(key);
    this.idToValue.delete(id);
    this.idToStamp.delete(id);
  }

  clear(): void {
    this.keyToId.clear();
    this.idToValue.clear();
    this.idToStamp.clear();
    this.docTokens.clear();
    this.postings.clear();
  }

  /**
   * Return candidate documents containing every query token.
   * Returns null when the query yields no indexable tokens (e.g. pure punctuation),
   * signaling the caller to scan all documents.
   */
  candidates(query: string): T[] | null {
    const tokens = extractQueryTokens(query);
    if (!tokens.length) return null;

    const lists: Set<number>[] = [];
    for (const token of tokens) {
      const set = this.postings.get(token);
      if (!set || !set.size) return [];
      lists.push(set);
    }

    // Smallest posting list first minimizes intersection work.
    lists.sort((a, b) => a.size - b.size);
    const smallest = lists[0];
    const results: T[] = [];

    outer: for (const id of smallest) {
      for (let i = 1; i < lists.length; i++) {
        if (!lists[i].has(id)) continue outer;
      }
      const value = this.idToValue.get(id);
      if (value !== undefined) results.push(value);
    }
    return results;
  }

  private removeById(id: number): void {
    const previous = this.docTokens.get(id);
    if (!previous) return;
    for (const token of previous) {
      const set = this.postings.get(token);
      if (!set) continue;
      set.delete(id);
      if (!set.size) this.postings.delete(token);
    }
    this.docTokens.delete(id);
  }
}
