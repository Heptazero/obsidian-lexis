"use strict";

import type { App, TFile } from "obsidian";
import { OccurrenceInvertedIndex } from "./occurrence-index";

// 出处搜索只负责把不同文件类型统一成 { file, sentence, page? }。
// UI、收藏格式和跳转行为留在主插件，后续接 EPUB/Zotero 时不用改搜索核心。

interface PdfTextItem {
  str?: string;
  hasEOL?: boolean;
  transform?: number[];
  width?: number;
}

interface PdfTextContent {
  items: PdfTextItem[];
}

interface PdfPage {
  getTextContent(): Promise<PdfTextContent>;
  cleanup?(): void;
}

interface PdfDocument {
  numPages: number;
  getPage(page: number): Promise<PdfPage>;
  destroy?(): Promise<void>;
}

interface PdfLoadingTask {
  promise: Promise<PdfDocument>;
}

export interface PdfJsRuntime {
  getDocument(options: { data: Uint8Array }): PdfLoadingTask;
}

export interface Occurrence {
  file: TFile;
  sentence: string;
  page?: number;
}

interface PdfPageText {
  page: number;
  text: string;
}

interface OccurrenceSearchOptions {
  app: App;
  loadPdfJs: () => Promise<PdfJsRuntime>;
  boundedSource: (word: string) => string;
  extractSentence: (content: string, index: number) => string;
  markdownAllowed: (file: TFile) => boolean;
  inScope: (path: string, scope: string[]) => boolean;
}

export interface OccurrenceFindOptions {
  limit?: number;
  scope?: string[];
  includePdf?: boolean;
  signal?: AbortSignal;
}

export interface OccurrenceSearch {
  clearResults(): void;
  invalidateFile?(path?: string): void;
  invalidatePdf(path?: string): void;
  find(word: string, options?: OccurrenceFindOptions): Promise<Occurrence[]>;
}

function pdfItemsToText(items: PdfTextItem[]): string {
  let out = "";
  let prev: PdfTextItem | null = null;
  for (const item of items || []) {
    const text = String(item && item.str || "");
    if (!text) { if (item && item.hasEOL) out += "\n"; continue; }
    let separator = "";
    if (prev) {
      if (prev.hasEOL) separator = "\n";
      else if (!/\s$/.test(out) && !/^\s/.test(text)) {
        const pt = prev.transform || [], ct = item.transform || [];
        const sameLine = Number.isFinite(pt[5]) && Number.isFinite(ct[5])
          ? Math.abs(pt[5] - ct[5]) <= Math.max(1, Math.abs(pt[3] || ct[3] || 0) * 0.45)
          : true;
        if (!sameLine) separator = "\n";
        else if (Number.isFinite(pt[4]) && Number.isFinite(ct[4]) && Number.isFinite(prev.width)) {
          const chars = Math.max(1, String(prev.str || "").trim().length);
          const charWidth = Math.abs(Number(prev.width) || 0) / chars;
          const gap = ct[4] - (pt[4] + Number(prev.width || 0));
          if (gap > Math.max(0.5, charWidth * 0.18) || gap < -Math.max(2, charWidth * 2)) separator = " ";
        } else separator = " ";
      }
    }
    out += separator + text;
    prev = item;
  }
  return out;
}

function normalizePdfText(text: string): string {
  return String(text || "")
    .replace(/([\p{L}\p{N}])-\s*\n\s*([\p{L}\p{N}])/gu, "$1$2")
    .replace(/\s+/g, " ")
    .trim();
}

function mergeOccurrences(markdown: Occurrence[], pdf: Occurrence[], limit: number): Occurrence[] {
  const out: Occurrence[] = [], max = Math.max(1, Number(limit) || 1);
  for (let i = 0; out.length < max && (i < markdown.length || i < pdf.length); i++) {
    if (i < markdown.length) out.push(markdown[i]);
    if (out.length < max && i < pdf.length) out.push(pdf[i]);
  }
  return out;
}

function fileStamp(file: TFile): string {
  return `${file.stat?.mtime || 0}:${file.stat?.size || 0}`;
}

function yieldControl(): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, 0));
}

function createOccurrenceSearch(options: OccurrenceSearchOptions): OccurrenceSearch {
  const { app, loadPdfJs, boundedSource, extractSentence, markdownAllowed, inScope } = options;
  const pdfCache = new Map<string, { signature: string; promise: Promise<PdfPageText[]> }>();
  const markdownIndex = new OccurrenceInvertedIndex<string>();
  const pdfPageIndex = new OccurrenceInvertedIndex<{ path: string; page: number }>();
  const pdfIndexedPages = new Map<string, string[]>();
  const dirtyMarkdown = new Set<string>();
  let markdownPrimed = false;
  let primingTask: Promise<void> | null = null;

  const removePdfFromIndex = (path: string): void => {
    const keys = pdfIndexedPages.get(path);
    if (!keys) return;
    for (const key of keys) pdfPageIndex.remove(key);
    pdfIndexedPages.delete(path);
  };

  const indexPdfPages = (path: string, pages: PdfPageText[], signature: string): void => {
    removePdfFromIndex(path);
    const keys: string[] = [];
    for (const page of pages) {
      const key = `${path}#${page.page}`;
      pdfPageIndex.upsert(key, { path, page: page.page }, page.text, signature);
      keys.push(key);
    }
    pdfIndexedPages.set(path, keys);
  };

  const readPdfPages = async (file: TFile): Promise<PdfPageText[]> => {
    const signature = fileStamp(file);
    const cached = pdfCache.get(file.path);
    if (cached && cached.signature === signature) return cached.promise;
    const promise = (async () => {
      let doc: PdfDocument | null = null;
      try {
        const pdfjs = await loadPdfJs();
        const buffer = await app.vault.readBinary(file);
        const task = pdfjs.getDocument({ data: new Uint8Array(buffer) });
        doc = await task.promise;
        const pages: PdfPageText[] = [];
        for (let page = 1; page <= doc.numPages; page++) {
          const pdfPage = await doc.getPage(page);
          const content = await pdfPage.getTextContent();
          const text = normalizePdfText(pdfItemsToText(content.items));
          if (text) pages.push({ page, text });
          if (pdfPage.cleanup) pdfPage.cleanup();
        }
        indexPdfPages(file.path, pages, signature);
        return pages;
      } catch (error) {
        console.warn(`[Lexis] PDF 出处扫描失败: ${file.path}`, error);
        return [];
      } finally {
        if (doc?.destroy) {
          try { await doc.destroy(); } catch { /* PDF.js cleanup is best-effort. */ }
        }
      }
    })();
    pdfCache.set(file.path, { signature, promise });
    return promise;
  };

  const indexMarkdownFile = async (file: TFile): Promise<void> => {
    const stamp = fileStamp(file);
    if (!dirtyMarkdown.has(file.path) && markdownIndex.getStamp(file.path) === stamp) return;
    dirtyMarkdown.delete(file.path);
    try {
      const content = await app.vault.cachedRead(file);
      markdownIndex.upsert(file.path, file.path, content, stamp);
    } catch {
      markdownIndex.remove(file.path);
    }
  };

  const syncMarkdownIndex = async (files: TFile[], signal?: AbortSignal): Promise<boolean> => {
    if (!markdownPrimed) {
      if (primingTask === null) {
        primingTask = (async () => {
          const allFiles = app.vault.getMarkdownFiles();
          for (let i = 0; i < allFiles.length; i += 32) {
            await Promise.all(allFiles.slice(i, i + 32).map((file) => indexMarkdownFile(file)));
            if (i + 32 < allFiles.length) await yieldControl();
          }
          markdownPrimed = true;
        })().finally(() => { primingTask = null; });
      }
      await primingTask;
      if (signal?.aborted) return false;
    }

    const livePaths = new Set<string>();
    const toUpdate: TFile[] = [];
    for (const file of files) {
      livePaths.add(file.path);
      if (dirtyMarkdown.has(file.path) || !markdownIndex.has(file.path) || markdownIndex.getStamp(file.path) !== fileStamp(file)) {
        toUpdate.push(file);
      }
    }
    for (const indexedPath of [...markdownIndex.keys()]) {
      if (!livePaths.has(indexedPath)) {
        markdownIndex.remove(indexedPath);
        dirtyMarkdown.delete(indexedPath);
      }
    }
    for (let i = 0; i < toUpdate.length; i += 32) {
      if (signal?.aborted) return false;
      await Promise.all(toUpdate.slice(i, i + 32).map((file) => indexMarkdownFile(file)));
      if (i + 32 < toUpdate.length) await yieldControl();
    }
    return !signal?.aborted;
  };

  const searchMarkdown = async (word: string, limit: number, scope: string[], signal?: AbortSignal): Promise<Occurrence[]> => {
    const allMarkdown = app.vault.getMarkdownFiles();
    const ready = await syncMarkdownIndex(allMarkdown, signal);
    if (!ready) return [];

    const byPath = new Map(allMarkdown.map((file) => [file.path, file]));
    const candidatePaths = markdownIndex.candidates(word);
    const candidateFiles: TFile[] = [];
    if (candidatePaths === null) {
      for (const file of allMarkdown) {
        if (markdownAllowed(file) && inScope(file.path, scope)) candidateFiles.push(file);
      }
    } else {
      for (const path of candidatePaths) {
        const file = byPath.get(path);
        if (file && markdownAllowed(file) && inScope(file.path, scope)) candidateFiles.push(file);
      }
    }

    const re = new RegExp(boundedSource(word), "i");
    const results: Occurrence[] = [];
    for (const file of candidateFiles) {
      if (signal?.aborted || results.length >= limit) break;
      let content: string;
      try { content = await app.vault.cachedRead(file); } catch { continue; }
      const index = content.search(re);
      if (index >= 0) results.push({ file, sentence: extractSentence(content, index) });
    }
    return results;
  };

  const searchPdf = async (word: string, limit: number, scope: string[], signal?: AbortSignal): Promise<Occurrence[]> => {
    const re = new RegExp(boundedSource(word), "i");
    const results: Occurrence[] = [];
    const seenFiles = new Set<string>();
    const files = app.vault.getFiles().filter((file) => file.extension === "pdf" && inScope(file.path, scope));
    if (!files.length) return results;

    const byPath = new Map(files.map((file) => [file.path, file]));
    const uncached: TFile[] = [];

    // Phase 1: Instant lookup across already-indexed PDF pages via inverted index.
    const indexedCandidates = pdfPageIndex.candidates(word);
    const candidateByPdf = new Map<string, number[]>();
    if (indexedCandidates) {
      for (const hit of indexedCandidates) {
        const list = candidateByPdf.get(hit.path);
        if (list) list.push(hit.page);
        else candidateByPdf.set(hit.path, [hit.page]);
      }
    }

    for (const file of files) {
      if (signal?.aborted || results.length >= limit) return results;
      const cached = pdfCache.get(file.path);
      if (!cached || cached.signature !== fileStamp(file)) {
        uncached.push(file);
        continue;
      }
      if (indexedCandidates !== null && pdfIndexedPages.has(file.path) && !candidateByPdf.has(file.path)) {
        continue;
      }
      const pages = await cached.promise;
      if (signal?.aborted) return results;
      const targetPages = candidateByPdf.get(file.path);
      const pageSet = targetPages ? new Set(targetPages) : null;
      for (const page of pages) {
        if (pageSet && !pageSet.has(page.page)) continue;
        const index = page.text.search(re);
        if (index < 0) continue;
        results.push({ file, page: page.page, sentence: extractSentence(page.text, index) });
        seenFiles.add(file.path);
        break;
      }
    }

    // Phase 2: Parse remaining uncached PDFs only if limit not yet satisfied.
    for (const file of uncached) {
      if (signal?.aborted || results.length >= limit || seenFiles.has(file.path)) break;
      if (!byPath.has(file.path)) continue;
      const pages = await readPdfPages(file);
      if (signal?.aborted) break;
      for (const page of pages) {
        const index = page.text.search(re);
        if (index < 0) continue;
        results.push({ file, page: page.page, sentence: extractSentence(page.text, index) });
        seenFiles.add(file.path);
        break;
      }
    }
    return results;
  };

  return {
    clearResults() { return; },
    invalidateFile(path?: string) {
      if (path) dirtyMarkdown.add(path);
      else {
        markdownIndex.clear();
        dirtyMarkdown.clear();
        markdownPrimed = false;
      }
    },
    invalidatePdf(path?: string) {
      if (path) {
        pdfCache.delete(path);
        removePdfFromIndex(path);
      } else {
        pdfCache.clear();
        pdfPageIndex.clear();
        pdfIndexedPages.clear();
      }
    },
    async find(word, { limit = 6, scope = [], includePdf = true, signal } = {}) {
      if (signal?.aborted) return [];
      const markdownPromise = searchMarkdown(word, limit, scope, signal);
      const pdfPromise = includePdf ? searchPdf(word, limit, scope, signal) : Promise.resolve<Occurrence[]>([]);
      const [markdown, pdf] = await Promise.all([markdownPromise, pdfPromise]);
      return mergeOccurrences(markdown, pdf, limit);
    },
  };
}

export { createOccurrenceSearch, pdfItemsToText, normalizePdfText, mergeOccurrences };
