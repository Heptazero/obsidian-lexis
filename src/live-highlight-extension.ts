import { Decoration, type DecorationSet, type EditorView, type ViewUpdate, ViewPlugin } from "@codemirror/view";
import { RangeSetBuilder, StateEffect, StateField, type Extension, type Range, type StateEffectType, type Text } from "@codemirror/state";
import type { LexisEntry } from "./types";
import type { TermMatcher } from "./term-matcher";

export interface Span {
  from: number;
  to: number;
}

export interface LiveHighlightHost {
  isActive(): boolean;
  getMatcher(): TermMatcher | null;
  getEntry(key: string): LexisEntry | undefined;
  inlineStyleForEntry(entry: LexisEntry | undefined): string;
  getSelfKeys(view: EditorView): Set<string> | null;
}

interface BlockMask {
  excludedLines: Uint8Array;
  lineCount: number;
}

const FENCE_RE = /^\s*(?:>\s*)*(`{3,}|~{3,})/;
const FRONTMATTER_OPEN = /^---\s*$/;
const FRONTMATTER_CLOSE = /^(?:---|\.\.\.)\s*$/;
const DISPLAY_MATH_LINE = /^\s*(?:>\s*)*\$\$\s*$/;
const BLOCK_MARKER_HINT = /(?:^|\n)\s*(?:>\s*)*(?:---|```|~~~|\.\.\.|\$\$)/;

/** Track line-level Markdown blocks (YAML frontmatter, fenced code, display math). */
export function computeExcludedBlockMask(doc: Text): BlockMask {
  const lineCount = doc.lines;
  const excludedLines = new Uint8Array(lineCount + 1);
  let lineNo = 1;

  if (lineCount >= 2 && FRONTMATTER_OPEN.test(doc.line(1).text)) {
    let closeAt = -1;
    for (let i = 2; i <= lineCount; i++) {
      if (FRONTMATTER_CLOSE.test(doc.line(i).text)) {
        closeAt = i;
        break;
      }
    }
    if (closeAt > 0) {
      for (let i = 1; i <= closeAt; i++) excludedLines[i] = 1;
      lineNo = closeAt + 1;
    }
  }

  let fenceChar = "";
  let fenceLen = 0;
  let inMathBlock = false;

  for (; lineNo <= lineCount; lineNo++) {
    const text = doc.line(lineNo).text;
    if (fenceChar) {
      excludedLines[lineNo] = 1;
      const closeMatch = FENCE_RE.exec(text);
      if (closeMatch && closeMatch[1][0] === fenceChar && closeMatch[1].length >= fenceLen) {
        const trailing = text.slice(closeMatch[0].length);
        if (/^\s*$/.test(trailing)) {
          fenceChar = "";
          fenceLen = 0;
        }
      }
      continue;
    }
    if (inMathBlock) {
      excludedLines[lineNo] = 1;
      if (DISPLAY_MATH_LINE.test(text)) inMathBlock = false;
      continue;
    }
    const openFence = FENCE_RE.exec(text);
    if (openFence) {
      fenceChar = openFence[1][0];
      fenceLen = openFence[1].length;
      excludedLines[lineNo] = 1;
      continue;
    }
    if (DISPLAY_MATH_LINE.test(text)) {
      inMathBlock = true;
      excludedLines[lineNo] = 1;
    }
  }

  return { excludedLines, lineCount };
}

function addSpan(spans: Span[], from: number, to: number): void {
  if (to > from) spans.push({ from, to });
}

function mergeSpans(spans: Span[]): Span[] {
  if (spans.length <= 1) return spans;
  spans.sort((a, b) => a.from - b.from || a.to - b.to);
  const merged: Span[] = [spans[0]];
  for (let i = 1; i < spans.length; i++) {
    const prev = merged[merged.length - 1];
    if (spans[i].from <= prev.to) {
      if (spans[i].to > prev.to) prev.to = spans[i].to;
    } else {
      merged.push(spans[i]);
    }
  }
  return merged;
}

/** Find inline Markdown regions that should not receive term highlights. */
export function inlineExcludedSpans(line: string): Span[] {
  const spans: Span[] = [];
  const len = line.length;
  let i = 0;

  // Pass 1: inline code spans (`...`) and inline math ($...$ / $$...$$) take priority.
  while (i < len) {
    const ch = line[i];
    if (ch === "\\") { i += 2; continue; }
    if (ch === "`") {
      let ticks = 1;
      while (i + ticks < len && line[i + ticks] === "`") ticks++;
      const delimiter = "`".repeat(ticks);
      let close = line.indexOf(delimiter, i + ticks);
      while (close !== -1 && (line[close - 1] === "`" || line[close + ticks] === "`")) {
        close = line.indexOf(delimiter, close + 1);
      }
      if (close !== -1) {
        addSpan(spans, i, close + ticks);
        i = close + ticks;
        continue;
      }
      i += ticks;
      continue;
    }
    if (ch === "$") {
      const isDouble = line[i + 1] === "$";
      const step = isDouble ? 2 : 1;
      if (!isDouble && (i + 1 >= len || /\s/.test(line[i + 1]))) { i++; continue; }
      let j = i + step;
      let closed = -1;
      while (j < len) {
        if (line[j] === "\\") { j += 2; continue; }
        if (isDouble) {
          if (line[j] === "$" && line[j + 1] === "$") { closed = j + 2; break; }
        } else if (line[j] === "$" && !/\s/.test(line[j - 1]) && !/\d/.test(line[j + 1] || "")) {
          closed = j + 1;
          break;
        }
        j++;
      }
      if (closed !== -1) {
        addSpan(spans, i, closed);
        i = closed;
        continue;
      }
      i += step;
      continue;
    }
    i++;
  }

  // Pass 2: links, wikilinks, bare URLs, HTML tags, and hashtags outside code/math.
  const secondary = /!?\[[^\]]*\]\([^)\n]*\)|\[\[[^\]\n]+\]\]|https?:\/\/[^\s<>()]+|<\/?[a-zA-Z][^>\n]*>|(?:^|[\s(（【[])#[\p{L}\p{N}_/-]+/gu;
  let match: RegExpExecArray | null;
  while ((match = secondary.exec(line))) {
    let start = match.index;
    const token = match[0];
    if (token.startsWith("#") || /^[\s(（【[]#/.test(token)) {
      const hashOffset = token.indexOf("#");
      start += hashOffset;
    }
    addSpan(spans, start, match.index + token.length);
  }

  return mergeSpans(spans);
}

function overlapsExcluded(start: number, end: number, excluded: Span[]): boolean {
  for (let i = 0; i < excluded.length; i++) {
    const span = excluded[i];
    if (span.from >= end) return false;
    if (span.to > start) return true;
  }
  return false;
}

function scanDocRanges(
  doc: Text,
  ranges: Span[],
  host: LiveHighlightHost,
  blocks: BlockMask,
  selfKeys: Set<string> | null,
): Range<Decoration>[] {
  const matcher = host.getMatcher();
  if (!matcher || !matcher.size || !ranges.length) return [];
  const marks: Range<Decoration>[] = [];
  let lastLineNo = 0;

  for (const range of ranges) {
    if (range.from >= range.to) continue;
    const startLine = doc.lineAt(range.from).number;
    const endLine = doc.lineAt(Math.max(range.from, range.to - 1)).number;
    for (let lineNo = Math.max(startLine, lastLineNo + 1); lineNo <= endLine; lineNo++) {
      lastLineNo = lineNo;
      if (blocks.excludedLines[lineNo]) continue;
      const line = doc.line(lineNo);
      if (!line.text) continue;
      const matches = matcher.findMatches(line.text);
      if (!matches.length) continue;
      const excluded = inlineExcludedSpans(line.text);
      for (const match of matches) {
        if (selfKeys?.has(match.key)) continue;
        if (excluded.length && overlapsExcluded(match.start, match.end, excluded)) continue;
        const entry = host.getEntry(match.key);
        const start = line.from + match.start;
        const end = line.from + match.end;
        marks.push(
          Decoration.mark({
            class: "lexis-hl",
            attributes: { "data-lexis-key": match.key, style: host.inlineStyleForEntry(entry) },
          }).range(start, end),
        );
      }
    }
  }
  return marks;
}

function buildSetFromRanges(marks: Range<Decoration>[]): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>();
  for (const mark of marks) builder.add(mark.from, mark.to, mark.value);
  return builder.finish();
}

function intersectRanges(dirty: Span[], visible: readonly { from: number; to: number }[]): Span[] {
  const result: Span[] = [];
  for (const d of dirty) {
    for (const v of visible) {
      const from = Math.max(d.from, v.from);
      const to = Math.min(d.to, v.to);
      if (from < to) result.push({ from, to });
    }
  }
  return mergeSpans(result);
}

function masksEqualInRange(doc: Text, prev: BlockMask, next: BlockMask, visible: readonly { from: number; to: number }[]): boolean {
  if (prev.lineCount !== next.lineCount) return false;
  for (const v of visible) {
    const startLine = doc.lineAt(v.from).number;
    const endLine = doc.lineAt(Math.max(v.from, v.to - 1)).number;
    for (let lineNo = startLine; lineNo <= endLine; lineNo++) {
      if (prev.excludedLines[lineNo] !== next.excludedLines[lineNo]) return false;
    }
  }
  return true;
}

function editTouchesBlockSyntax(update: ViewUpdate): boolean {
  let touches = false;
  update.changes.iterChanges((fromA, toA, fromB, toB, inserted) => {
    if (touches) return;
    if (inserted.lines > 1) { touches = true; return; }
    const oldStart = update.startState.doc.lineAt(fromA);
    const oldEnd = update.startState.doc.lineAt(toA);
    if (oldStart.number !== oldEnd.number) { touches = true; return; }
    if (BLOCK_MARKER_HINT.test(oldStart.text)) { touches = true; return; }
    const newLine = update.state.doc.lineAt(fromB);
    if (BLOCK_MARKER_HINT.test(newLine.text)) { touches = true; return; }
    if (newLine.number <= 2 && FRONTMATTER_OPEN.test(update.state.doc.line(1).text)) touches = true;
    void toB;
  });
  return touches;
}

export function createLiveHighlightExtension(host: LiveHighlightHost): {
  extension: Extension;
  refreshEffect: StateEffectType<void>;
} {
  const refreshEffect = StateEffect.define<void>();
  const blockMaskField = StateField.define<BlockMask>({
    create(state) {
      return computeExcludedBlockMask(state.doc);
    },
    update(value, tr) {
      if (!tr.docChanged) return value;
      // Only recompute full block mask when line count or fence/frontmatter/math markers change.
      if (tr.newDoc.lines === tr.startState.doc.lines) {
        let structural = false;
        tr.changes.iterChanges((fromA, toA, fromB, _toB, inserted) => {
          if (structural) return;
          if (inserted.lines > 1) { structural = true; return; }
          const oldLine = tr.startState.doc.lineAt(fromA);
          const newLine = tr.newDoc.lineAt(fromB);
          if (oldLine.number !== tr.startState.doc.lineAt(toA).number) { structural = true; return; }
          if (BLOCK_MARKER_HINT.test(oldLine.text) || BLOCK_MARKER_HINT.test(newLine.text)) structural = true;
        });
        if (!structural) return value;
      }
      return computeExcludedBlockMask(tr.newDoc);
    },
  });

  const buildAllVisible = (view: EditorView): DecorationSet => {
    if (!host.isActive()) return Decoration.none;
    const blocks = view.state.field(blockMaskField);
    const visible = view.visibleRanges.map(({ from, to }) => ({ from, to }));
    return buildSetFromRanges(scanDocRanges(view.state.doc, visible, host, blocks, host.getSelfKeys(view)));
  };

  const plugin = ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;
      constructor(view: EditorView) {
        this.decorations = buildAllVisible(view);
      }
      update(update: ViewUpdate) {
        const indexChanged = update.transactions.some((tr) => tr.effects.some((effect) => effect.is(refreshEffect)));
        if (!host.isActive()) {
          this.decorations = Decoration.none;
          return;
        }
        if (indexChanged || update.viewportChanged) {
          this.decorations = buildAllVisible(update.view);
          return;
        }
        if (!update.docChanged) return;

        const prevMask = update.startState.field(blockMaskField);
        const nextMask = update.state.field(blockMaskField);
        if (editTouchesBlockSyntax(update) && !masksEqualInRange(update.state.doc, prevMask, nextMask, update.view.visibleRanges)) {
          this.decorations = buildAllVisible(update.view);
          return;
        }

        // Incremental update: shift unaffected decorations and re-scan only edited lines.
        const dirtyRaw: Span[] = [];
        const doc = update.state.doc;
        update.changes.iterChangedRanges((_fromA, _toA, fromB, toB) => {
          const lineStart = doc.lineAt(fromB).from;
          const lineEnd = doc.lineAt(toB).to;
          dirtyRaw.push({ from: lineStart, to: lineEnd });
        });
        const dirty = intersectRanges(mergeSpans(dirtyRaw), update.view.visibleRanges);
        let mapped = this.decorations.map(update.changes);
        if (!dirty.length) {
          this.decorations = mapped;
          return;
        }
        const added = scanDocRanges(doc, dirty, host, nextMask, host.getSelfKeys(update.view));
        mapped = mapped.update({
          filter: (from, to) => !dirty.some((span) => (from < span.to && to > span.from) || (from === to && from >= span.from && from <= span.to)),
          add: added,
          sort: true,
        });
        this.decorations = mapped;
      }
    },
    { decorations: (value) => value.decorations },
  );

  return { extension: [blockMaskField, plugin], refreshEffect };
}
