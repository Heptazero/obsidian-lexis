const EAST_ASIAN = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;

export interface TermMatch {
  start: number;
  end: number;
  key: string;
}

export interface TermMatcher {
  readonly size: number;
  readonly maxLength: number;
  test(text: string): boolean;
  findMatches(text: string): TermMatch[];
  findAllMatches(text: string): TermMatch[];
}

function isAsciiWordCode(code: number): boolean {
  return (code >= 48 && code <= 57)
    || (code >= 65 && code <= 90)
    || (code >= 97 && code <= 122)
    || code === 95;
}

function isHorizontalSpaceCode(code: number): boolean {
  return code === 32 || code === 9 || code === 160 || code === 12288;
}

function isEastAsianChar(char: string, code: number): boolean {
  return code >= 0x2e80 && EAST_ASIAN.test(char);
}

function isMixedBoundary(
  leftChar: string,
  leftCode: number,
  rightChar: string,
  rightCode: number,
): boolean {
  if (!leftChar || !rightChar) return false;
  return (isAsciiWordCode(leftCode) && isEastAsianChar(rightChar, rightCode))
    || (isEastAsianChar(leftChar, leftCode) && isAsciiWordCode(rightCode));
}

function isPureAscii(text: string): boolean {
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) >= 128) return false;
  }
  return true;
}

interface NormalizedStream {
  text: string;
  starts: Int32Array | null;
  ends: Int32Array | null;
}

function normalizeText(text: string): NormalizedStream {
  if (!text) return { text: "", starts: null, ends: null };
  if (isPureAscii(text)) {
    return { text: text.toLowerCase(), starts: null, ends: null };
  }
  const length = text.length;
  let startsBuf = new Int32Array(length + 16);
  let endsBuf = new Int32Array(length + 16);
  const ensureCapacity = (needed: number) => {
    if (needed <= startsBuf.length) return;
    const nextSize = Math.max(needed, startsBuf.length * 2);
    const nextStarts = new Int32Array(nextSize);
    const nextEnds = new Int32Array(nextSize);
    nextStarts.set(startsBuf);
    nextEnds.set(endsBuf);
    startsBuf = nextStarts;
    endsBuf = nextEnds;
  };
  let out = "";
  let outLen = 0;
  let prevChar = "";
  let prevCode = 0;
  let index = 0;

  while (index < length) {
    const code = text.charCodeAt(index);
    if (isHorizontalSpaceCode(code)) {
      let end = index + 1;
      while (end < length && isHorizontalSpaceCode(text.charCodeAt(end))) end++;
      let nextChar = "";
      let nextCode = 0;
      if (end < length) {
        nextCode = text.codePointAt(end) || 0;
        nextChar = text.slice(end, end + (nextCode > 0xffff ? 2 : 1));
      }
      if (!isMixedBoundary(prevChar, prevCode, nextChar, nextCode)) {
        ensureCapacity(outLen + (end - index));
        for (let k = index; k < end; k++) {
          startsBuf[outLen] = k;
          endsBuf[outLen] = k + 1;
          outLen++;
        }
        out += text.slice(index, end);
      }
      index = end;
      continue;
    }

    const cp = text.codePointAt(index) || code;
    const step = cp > 0xffff ? 2 : 1;
    const raw = step === 1 ? text[index] : text.slice(index, index + 2);
    const lower = raw.toLowerCase();
    ensureCapacity(outLen + lower.length);
    for (let k = 0; k < lower.length; k++) {
      startsBuf[outLen] = index;
      endsBuf[outLen] = index + step;
      outLen++;
    }
    out += lower;
    prevChar = raw;
    prevCode = cp;
    index += step;
  }

  return {
    text: out,
    starts: startsBuf.subarray(0, outLen),
    ends: endsBuf.subarray(0, outLen),
  };
}

function normalizePattern(key: string): string {
  return normalizeText(key).text;
}

const EMPTY_MATCHER: TermMatcher = {
  size: 0,
  maxLength: 0,
  test: () => false,
  findMatches: () => [],
  findAllMatches: () => [],
};

export function createTermMatcher(keys: Iterable<string>): TermMatcher {
  const transitions: Map<number, number>[] = [new Map<number, number>()];
  const outputs: number[] = [-1];
  const patternKeys: string[] = [];
  const patternLens: number[] = [];
  const patternFlags: number[] = [];
  let maxLength = 0;

  for (const raw of keys) {
    const canonical = String(raw || "").toLowerCase();
    if (!canonical) continue;
    const normalized = normalizePattern(canonical);
    if (!normalized) continue;

    let node = 0;
    for (let i = 0; i < normalized.length; i++) {
      const code = normalized.charCodeAt(i);
      let next = transitions[node].get(code);
      if (next === undefined) {
        next = transitions.length;
        transitions[node].set(code, next);
        transitions.push(new Map<number, number>());
        outputs.push(-1);
      }
      node = next;
    }
    if (outputs[node] !== -1) continue;

    const patternId = patternKeys.length;
    const leftBound = isAsciiWordCode(canonical.charCodeAt(0)) ? 1 : 0;
    const rightBound = isAsciiWordCode(canonical.charCodeAt(canonical.length - 1)) ? 2 : 0;
    outputs[node] = patternId;
    patternKeys.push(canonical);
    patternLens.push(normalized.length);
    patternFlags.push(leftBound | rightBound);
    if (canonical.length > maxLength) maxLength = canonical.length;
    if (normalized.length > maxLength) maxLength = normalized.length;
  }

  const patternCount = patternKeys.length;
  if (!patternCount) return EMPTY_MATCHER;

  const nodeCount = transitions.length;
  const fail = new Int32Array(nodeCount);
  const dictLink = new Int32Array(nodeCount).fill(-1);
  const outputArr = Int32Array.from(outputs);
  const lenArr = Int32Array.from(patternLens);
  const flagArr = Uint8Array.from(patternFlags);
  const rootAscii = new Int32Array(128);

  const queue = new Int32Array(nodeCount);
  let head = 0;
  let tail = 0;

  for (const [code, child] of transitions[0]) {
    if (code < 128) rootAscii[code] = child;
    fail[child] = 0;
    queue[tail++] = child;
  }

  while (head < tail) {
    const current = queue[head++];
    for (const [code, child] of transitions[current]) {
      let state = fail[current];
      while (state !== 0 && !transitions[state].has(code)) {
        state = fail[state];
      }
      const fallback = state === 0
        ? (code < 128 ? rootAscii[code] : (transitions[0].get(code) ?? 0))
        : (transitions[state].get(code) ?? 0);
      fail[child] = fallback;
      dictLink[child] = outputArr[fallback] !== -1 ? fallback : dictLink[fallback];
      queue[tail++] = child;
    }
  }

  function stepState(state: number, code: number): number {
    while (state !== 0) {
      const next = transitions[state].get(code);
      if (next !== undefined) return next;
      state = fail[state];
    }
    return code < 128 ? rootAscii[code] : (transitions[0].get(code) ?? 0);
  }

  function boundariesValid(text: string, start: number, end: number, flags: number): boolean {
    if ((flags & 1) && start > 0 && isAsciiWordCode(text.charCodeAt(start - 1))) return false;
    if ((flags & 2) && end < text.length && isAsciiWordCode(text.charCodeAt(end))) return false;
    return true;
  }

  function scan(text: string, stopOnFirst: boolean): TermMatch[] {
    const stream = normalizeText(text);
    const norm = stream.text;
    const starts = stream.starts;
    const ends = stream.ends;
    const found: TermMatch[] = [];
    let state = 0;

    for (let i = 0; i < norm.length; i++) {
      state = stepState(state, norm.charCodeAt(i));
      let hit = outputArr[state] !== -1 ? state : dictLink[state];
      while (hit !== -1) {
        const patternId = outputArr[hit];
        const normStart = i - lenArr[patternId] + 1;
        const origStart = starts ? starts[normStart] : normStart;
        const origEnd = ends ? ends[i] : i + 1;
        if (boundariesValid(text, origStart, origEnd, flagArr[patternId])) {
          found.push({ start: origStart, end: origEnd, key: patternKeys[patternId] });
          if (stopOnFirst) return found;
        }
        hit = dictLink[hit];
      }
    }
    return found;
  }

  return {
    size: patternCount,
    maxLength,
    test(text: string): boolean {
      if (!text) return false;
      return scan(text, true).length > 0;
    },
    findAllMatches(text: string): TermMatch[] {
      if (!text) return [];
      return scan(text, false);
    },
    findMatches(text: string): TermMatch[] {
      if (!text) return [];
      const candidates = scan(text, false);
      if (candidates.length <= 1) return candidates;
      // Leftmost-longest selection matches regex alternation sorted by descending length.
      candidates.sort((left, right) => left.start - right.start || (right.end - right.start) - (left.end - left.start));
      const selected: TermMatch[] = [];
      let cursor = 0;
      for (const match of candidates) {
        if (match.start < cursor) continue;
        selected.push(match);
        cursor = match.end;
      }
      return selected;
    },
  };
}
