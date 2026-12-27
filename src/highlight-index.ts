"use strict";

import type { App, CachedMetadata, Notice as ObsidianNotice, TFile } from "obsidian";
import type { OccurrenceSearch } from "./occurrence-search";
import type { InlineCategoryOccurrence, InlineColorTokenUsage, LexisEntry, LexisSettings, LexisStats } from "./types";
import { DEFAULT_INLINE_ENTRY_DELIMITER, parseInlineEntries } from "./inline-entry-parser";
import { inlineClassificationHeading, inlineClassificationPath } from "./inline-category";
import { collectInlineColorTokenUsages } from "./entry-colors";
import { dictionarySources, dictionarySourceScore, sourcePath, type resolveDictionaries } from "./dictionary-sources";
import { createEntryIndex } from "./entry-index";
import { noteSchedule, renameNoteSchedule } from "./note-review-storage";
import { createTermMatcher, type TermMatcher } from "./term-matcher";

type TranslationVars = Record<string, string | number | boolean>;

interface HighlightIndexDependencies {
  Notice: typeof ObsidianNotice;
  boundedSource: (value: string) => string;
  compactMixedScriptSpacing: (value: string) => string;
  todayStr: () => string;
}

function normalizeLinkTargetKey(link: string): string {
  return String(link || "").split("#")[0].split("|")[0].trim().replace(/\.md$/i, "").toLowerCase();
}

function tagsFromMetadata(cache: CachedMetadata | null | undefined): Set<string> {
  const tags = new Set<string>();
  const frontmatter = cache?.frontmatter as Record<string, unknown> | undefined;
  if (frontmatter) {
    const raw = frontmatter.tags ?? frontmatter.tag ?? [];
    const values: unknown[] = typeof raw === "string" ? raw.split(/[,，;；\s]+/) : Array.isArray(raw) ? raw : [raw];
    for (const value of values) {
      const tag = typeof value === "string" || typeof value === "number" ? String(value).trim().replace(/^#/, "") : "";
      if (tag && tag.toLowerCase() !== "null") tags.add(tag.toLowerCase());
    }
  }
  if (cache?.tags) {
    for (const item of cache.tags) {
      const tag = (item.tag || "").replace(/^#/, "");
      if (tag) tags.add(tag.toLowerCase());
    }
  }
  return tags;
}

function aliasesFromMetadata(cache: CachedMetadata | null | undefined, aliasSources: string | undefined): string[] {
  const frontmatter = cache?.frontmatter as Record<string, unknown> | undefined;
  if (!frontmatter) return [];
  const extra = (aliasSources || "").split(/[,，\s]+/).map((value) => value.trim()).filter(Boolean);
  const sources = [...new Set(["aliases", "alias", ...extra])];
  const seen = new Set<string>();
  const results: string[] = [];
  for (const source of sources) {
    const raw = frontmatter[source];
    if (raw == null || raw === "") continue;
    const values: unknown[] = typeof raw === "string" ? raw.split(/[,，;；]/) : Array.isArray(raw) ? raw : [raw];
    for (const value of values) {
      const alias = typeof value === "string" || typeof value === "number" ? String(value).trim() : "";
      if (!alias || alias.toLowerCase() === "null" || seen.has(alias)) continue;
      seen.add(alias);
      results.push(alias);
    }
  }
  return results;
}

function isInlineMetadata(cache: CachedMetadata | null | undefined, tags?: Set<string>): boolean {
  const frontmatter = (cache?.frontmatter || {}) as Record<string, unknown>;
  const marker = frontmatter["lexis-inline"];
  if (marker === true || marker === 1 || (typeof marker === "string" && /^(true|yes|1)$/i.test(marker))) return true;
  return (tags || tagsFromMetadata(cache)).has("lexis-inline");
}

function createHighlightIndex({ Notice, boundedSource, compactMixedScriptSpacing, todayStr }: HighlightIndexDependencies): PropertyDescriptorMap {
  class HighlightIndex {
    declare app: App;
    declare settings: LexisSettings;
    declare index: Map<string, LexisEntry>;
    declare stats: LexisStats;
    declare inlineCategoryOccurrences: InlineCategoryOccurrence[];
    declare inlineColorTokenUsages: InlineColorTokenUsage[];
    declare inlineCategories: { name: string; count: number }[];
    declare vocabPaths: Set<string>;
    declare inlineSourcePaths: Set<string>;
    declare _selfKeysByPath: Map<string, Set<string>>;
    declare _occCache: Map<string, unknown>;
    declare _indexBuildId: number;
    declare _rebuildTimer: number;
    declare _pattern: string | null;
    declare _matcher: TermMatcher | null;
    declare _hubPaths: Set<string> | null;
    declare _unresolvedLinkTargets: Set<string> | null;
    declare _vocabSignatures: Map<string, string> | null;
    declare _dictionaryScopes: unknown;
    declare _indexKeysByCompact: Map<string, string>;
    declare _matchKeysByCompact: Map<string, string>;
    declare statusBar: { update(): void };
    declare reviewDashboard: { refresh(): void };
    declare marginNoteExport: { schedule(): void };
    declare bridge: { running: boolean } | null;
    declare bridgeCardCache?: { invalidate(path?: string): void };
    declare relationGraph?: { invalidate(path?: string): void };
    declare occurrenceSearch: OccurrenceSearch;
    declare saveSettings: () => Promise<void>;
    declare dictionaryScopes: () => ReturnType<typeof resolveDictionaries>;
    declare inFolderScope: (path: string) => boolean;
    declare excludeTagSet: () => Set<string>;
    declare dictFolders: () => string[];
    declare vocabTagSet: () => Set<string>;
    declare t: (key: string, vars?: TranslationVars) => string;
    declare refreshAllViews: () => void;

    normalizeFolder(path: string): string { return (path || "").trim().replace(/^\/+|\/+$/g, ""); }
    inVocabFolder(path: string): boolean { return this.vocabPaths ? this.vocabPaths.has(path) : false; }
    selfKeysFor(path: string): Set<string> | null { return (this._selfKeysByPath && this._selfKeysByPath.get(path)) || null; }

    vocabFingerprint(file: TFile, cache: CachedMetadata | null | undefined, tags: Set<string>): string {
      const frontmatter = (cache?.frontmatter || {}) as Record<string, unknown>;
      const aliases = this.settings.includeAliases ? aliasesFromMetadata(cache, this.settings.aliasSources) : [];
      const schedule = noteSchedule(this.settings, file.path, frontmatter);
      return JSON.stringify([
        file.basename,
        aliases,
        [...tags].sort(),
        frontmatter["lexis-status"] ?? "",
        !!frontmatter["lexis-pinned"],
        typeof frontmatter["lexis-color"] === "string" ? frontmatter["lexis-color"].trim() : "",
        schedule.s ?? null,
        schedule.due ?? null,
      ]);
    }

    maybeRebuild(file: TFile | null, oldPath?: string) {
      const path = file?.path || "";
      this._occCache.clear();
      if (file?.extension === "md") this.occurrenceSearch?.invalidateFile?.(file.path);
      if (oldPath && /\.md$/i.test(oldPath)) this.occurrenceSearch?.invalidateFile?.(oldPath);
      if (file?.extension === "pdf") this.occurrenceSearch?.invalidatePdf(file.path);
      if (oldPath && /\.pdf$/i.test(oldPath)) this.occurrenceSearch?.invalidatePdf(oldPath);
      if (path) {
        this.bridgeCardCache?.invalidate(path);
        this.relationGraph?.invalidate(path);
      }
      if (oldPath) {
        this.bridgeCardCache?.invalidate(oldPath);
        this.relationGraph?.invalidate(oldPath);
      }
      if (oldPath && path) {
        let reviewChanged = renameNoteSchedule(this.settings, oldPath, path);
        if (this.settings.reviewHistory?.[oldPath]) {
          this.settings.reviewHistory[path] = this.settings.reviewHistory[oldPath];
          delete this.settings.reviewHistory[oldPath];
          reviewChanged = true;
        }
        if (this.settings.reviewAddedAt?.[oldPath]) {
          this.settings.reviewAddedAt[path] = this.settings.reviewAddedAt[oldPath];
          delete this.settings.reviewAddedAt[oldPath];
          reviewChanged = true;
        }
        for (const event of this.settings.reviewEvents || []) {
          if (event.filePath === oldPath) { event.filePath = path; reviewChanged = true; }
          if (event.type === "note" && event.memberKeys.includes(oldPath)) {
            event.memberKeys = event.memberKeys.map((key) => key === oldPath ? path : key);
            event.label = file?.basename || event.label;
            reviewChanged = true;
          }
        }
        if (reviewChanged) void this.saveSettings();
      }
      if (!file || file.extension !== "md") {
        if (oldPath && (this.inFolderScope(oldPath) || this.vocabPaths.has(oldPath) || this.inlineSourcePaths?.has(oldPath))) {
          this.scheduleRebuild();
        }
        return;
      }

      const sources = (this.settings.dicts || []).flatMap(dictionarySources);
      const hasLinksSource = sources.some((source) => source.kind === "links");
      const hasTagSource = sources.some((source) => source.kind === "tag");
      const isHub = hasLinksSource && (!this._hubPaths || this._hubPaths.has(path.normalize("NFC")));
      const wasVocab = this.vocabPaths.has(path);
      const wasInline = !!this.inlineSourcePaths?.has(path);
      const stillExists = this.app.vault.getFileByPath ? this.app.vault.getFileByPath(path) === file : true;

      // Single metadata lookup per event to avoid multiplying startup/cache reads.
      let cacheLoaded = false;
      let cache: CachedMetadata | null | undefined;
      let tags: Set<string> | undefined;
      const readCache = () => {
        if (!cacheLoaded) {
          cacheLoaded = true;
          cache = this.app.metadataCache.getFileCache(file);
        }
        return cache;
      };
      const readTags = () => {
        if (!tags) tags = tagsFromMetadata(readCache());
        return tags;
      };

      // Body-only edits to an existing atomic vocab note do not change the term matcher.
      if (!oldPath && stillExists && wasVocab && !wasInline && !isHub && this._vocabSignatures?.has(path)) {
        const currentCache = readCache();
        const currentTags = readTags();
        const becameInline = !!(this.settings.inlineEntriesEnabled && isInlineMetadata(currentCache, currentTags));
        if (!becameInline && this._vocabSignatures.get(path) === this.vocabFingerprint(file, currentCache, currentTags)) {
          return;
        }
        this.scheduleRebuild();
        return;
      }

      if (isHub || wasVocab || wasInline || (oldPath && (this.inFolderScope(oldPath) || this.vocabPaths.has(oldPath) || this.inlineSourcePaths?.has(oldPath)))) {
        this.scheduleRebuild();
        return;
      }

      const directFolderOrFile = sources.some((source) => (source.kind === "folder" || source.kind === "file") && dictionarySourceScore(source, path) > 0);
      if (directFolderOrFile) {
        this.scheduleRebuild();
        return;
      }

      if (hasTagSource && sources.some((source) => source.kind === "tag" && dictionarySourceScore(source, path, readTags()) > 0)) {
        this.scheduleRebuild();
        return;
      }

      if (hasLinksSource && this._unresolvedLinkTargets?.size) {
        const baseKey = file.basename.toLowerCase();
        const pathKey = path.replace(/\.md$/i, "").toLowerCase();
        if (this._unresolvedLinkTargets.has(baseKey) || this._unresolvedLinkTargets.has(pathKey)) {
          this.scheduleRebuild();
          return;
        }
        if (this.settings.includeAliases && aliasesFromMetadata(readCache(), this.settings.aliasSources)
          .some((alias) => this._unresolvedLinkTargets?.has(alias.toLowerCase()))) {
          this.scheduleRebuild();
          return;
        }
      }

      if (this.settings.inlineEntriesEnabled && isInlineMetadata(readCache())) {
        this.scheduleRebuild();
      }
    }

    scheduleRebuild() {
      window.clearTimeout(this._rebuildTimer);
      this._rebuildTimer = window.setTimeout(() => { void this.rebuildIndex(false); }, 800);
    }

    inlineDelimiter() { return String(this.settings.inlineEntryDelimiter || DEFAULT_INLINE_ENTRY_DELIMITER).trim() || DEFAULT_INLINE_ENTRY_DELIMITER; }
    inlineAliasDelimiter() { return String(this.settings.inlineAliasDelimiter || "/").trim() || "/"; }

    isInlineSourceFile(file: TFile | null | undefined): boolean {
      if (!this.settings.inlineEntriesEnabled || !file?.path) return false;
      return isInlineMetadata(this.app.metadataCache.getFileCache(file));
    }

    parseInlineEntries(content: string, file: TFile): LexisEntry[] {
      return parseInlineEntries(content, file, {
        entryDelimiter: this.inlineDelimiter(),
        aliasDelimiter: this.inlineAliasDelimiter(),
      });
    }

    extractAliases(file: TFile): string[] {
      return aliasesFromMetadata(this.app.metadataCache.getFileCache(file), this.settings.aliasSources);
    }

    getTags(file: TFile): Set<string> {
      return tagsFromMetadata(this.app.metadataCache.getFileCache(file));
    }

    async rebuildIndex(notify: boolean): Promise<LexisStats> {
      this._dictionaryScopes = null;
      const buildId = (this._indexBuildId || 0) + 1;
      this._indexBuildId = buildId;
      const selfKeysByPath = new Map<string, Set<string>>();
      const vocabSignatures = new Map<string, string>();
      const hubPaths = new Set<string>();
      const unresolvedLinkTargets = new Set<string>();
      const today = todayStr();
      let words = 0, aliases = 0, inlineEntries = 0, due = 0;
      const categoryOccurrences = new Map<string, InlineCategoryOccurrence>();
      const scopes = this.dictionaryScopes();
      const { index, add } = createEntryIndex(this.settings.dicts || [], scopes);

      for (const dict of this.settings.dicts || []) {
        for (const source of dictionarySources(dict)) {
          if (source.kind !== "links") continue;
          const hubPath = sourcePath(source.value);
          hubPaths.add(hubPath);
          const hubFile = this.app.vault.getFileByPath?.(hubPath);
          if (!hubFile) continue;
          const links = this.app.metadataCache.getFileCache(hubFile)?.links || [];
          for (const link of links) {
            const resolved = this.app.metadataCache.getFirstLinkpathDest(link.link, hubFile.path);
            if (!resolved) {
              const targetKey = normalizeLinkTargetKey(link.link);
              if (targetKey) unresolvedLinkTargets.add(targetKey);
            }
          }
        }
      }

      const files = scopes.files.filter((file) => scopes.byFile.has(file.path));
      const vocabPaths = new Set(files.map((file) => file.path));
      for (const file of files) {
        const cache = this.app.metadataCache.getFileCache(file);
        const frontmatter = cache?.frontmatter || {};
        const tags = tagsFromMetadata(cache);
        const display = file.basename;
        const key = display.toLowerCase();
        const own = new Set([key]);
        const archived = frontmatter["lexis-status"] === "archived";
        const retired = frontmatter["lexis-status"] === "retired";
        const pinned = !!frontmatter["lexis-pinned"];
        const colorToken = typeof frontmatter["lexis-color"] === "string" ? frontmatter["lexis-color"].trim() : "";
        const schedule = noteSchedule(this.settings, file.path, frontmatter);
        const cardS = schedule.s ?? null;
        add({ display, file, isAlias: false, tags, archived, retired, pinned, cardS, colorToken });
        if (this.settings.includeAliases) {
          for (const alias of aliasesFromMetadata(cache, this.settings.aliasSources)) {
            const aliasKey = alias.toLowerCase();
            own.add(aliasKey);
            add({ display: alias, file, isAlias: true, tags, archived, retired, pinned, cardS, colorToken });
          }
        }
        selfKeysByPath.set(file.path, own);
        vocabSignatures.set(file.path, this.vocabFingerprint(file, cache, tags));
        if (!archived && !retired && (schedule.s == null || !schedule.due || schedule.due.slice(0, 10) <= today)) due++;
      }
      const inlineFiles = scopes.files.filter((file) => this.isInlineSourceFile(file));
      const inlineSourcePaths = new Set(inlineFiles.map((file) => file.path));
      const parsed = await Promise.all(inlineFiles.map(async (file) => {
        try { return this.parseInlineEntries(await this.app.vault.cachedRead(file), file); }
        catch { return []; }
      }));
      if (buildId !== this._indexBuildId) return this.stats;
      this.inlineColorTokenUsages = collectInlineColorTokenUsages(parsed.flat());
      for (const entries of parsed) {
        const own = new Set<string>(entries.length ? selfKeysByPath.get(entries[0].file.path) : []);
        for (const entry of entries) {
          const key = entry.display.toLowerCase();
          own.add(key);
          const heading = inlineClassificationHeading(entry, this.settings.inlineHeadingLevel);
          entry.category = heading?.name || "";
          entry.categoryPath = inlineClassificationPath(entry, this.settings.inlineHeadingLevel).map(({ name }) => name);
          if (heading) {
            const id = `${entry.file.path}::${heading.name}`;
            const node = categoryOccurrences.get(id) || { id, name: heading.name, level: heading.level, line: heading.line, file: entry.file, count: 0 };
            node.count++;
            categoryOccurrences.set(id, node);
          }
          add(entry);
          if (this.settings.includeAliases) {
            for (const alias of entry.aliases || []) {
              const aliasKey = alias.toLowerCase();
              own.add(aliasKey);
              add({ ...entry, display: alias, canonical: entry.display, isAlias: true });
            }
          }
        }
        if (entries.length) selfKeysByPath.set(entries[0].file.path, own);
      }
      this.vocabPaths = vocabPaths;
      this.inlineSourcePaths = inlineSourcePaths;
      this._hubPaths = hubPaths;
      this._unresolvedLinkTargets = unresolvedLinkTargets;
      this._vocabSignatures = vocabSignatures;
      const legacyRank = new Map((this.settings.inlineCategoryOrder || []).map((name, rank) => [name, rank]));
      this.inlineCategoryOccurrences = [...categoryOccurrences.values()].sort((left, right) => {
        const leftRank = legacyRank.get(left.name) ?? Number.MAX_SAFE_INTEGER;
        const rightRank = legacyRank.get(right.name) ?? Number.MAX_SAFE_INTEGER;
        return leftRank - rightRank || left.name.localeCompare(right.name) || left.file.path.localeCompare(right.file.path) || left.line - right.line;
      });
      const categories = new Map<string, { name: string; count: number }>();
      for (const node of this.inlineCategoryOccurrences) {
        const current = categories.get(node.name) || { name: node.name, count: 0 };
        current.count += node.count;
        categories.set(node.name, current);
      }
      this.inlineCategories = [...categories.values()].sort((left, right) => {
        const leftRank = legacyRank.get(left.name) ?? Number.MAX_SAFE_INTEGER;
        const rightRank = legacyRank.get(right.name) ?? Number.MAX_SAFE_INTEGER;
        return leftRank - rightRank || left.name.localeCompare(right.name);
      });
      this.index = index;
      this._selfKeysByPath = selfKeysByPath;
      for (const entry of index.values()) {
        if (entry.isAlias) aliases++;
        else if (entry.inline) inlineEntries++;
        else words++;
      }
      this.stats = { words, aliases, inlineEntries, due };
      this._occCache.clear();
      this.bridgeCardCache?.invalidate();
      this.buildMatcher();
      this.updateStatusBar();
      this.reviewDashboard?.refresh();
      this.marginNoteExport?.schedule();
      this.refreshAllViews();
      if (notify) {
        const aliasPart = this.settings.includeAliases ? this.t("notice.aliasCount", { count: aliases }) : "";
        const folderCount = this.dictFolders().length;
        const tagCount = this.vocabTagSet().size;
        const scope = [folderCount ? this.t("notice.scopeFolders", { count: folderCount }) : "", tagCount ? this.t("notice.scopeTags", { count: tagCount }) : ""].filter(Boolean).join(" + ") || this.t("notice.scopeEmpty");
        const inlinePart = inlineEntries ? this.t("notice.inlineCount", { count: inlineEntries }) : "";
        new Notice(this.t("notice.indexBuilt", { scope, words, aliases: aliasPart, inline: inlinePart }));
      }
      return this.stats;
    }

    buildMatcher() {
      let keys = [...this.index.keys()].filter((key) => key.length >= 2 || [...key].some((character) => (character.codePointAt(0) || 0) > 127));
      const excluded = this.excludeTagSet();
      if (excluded.size) {
        keys = keys.filter((key) => {
          const entry = this.index.get(key);
          return !(entry?.tags && [...entry.tags].some((tag) => excluded.has(tag)));
        });
      }
      keys = keys.filter((key) => !this.index.get(key)?.retired);
      keys.sort((left, right) => right.length - left.length);
      this._indexKeysByCompact = new Map();
      for (const key of this.index.keys()) {
        this._indexKeysByCompact.set(key, key);
        const compact = compactMixedScriptSpacing(key);
        if (!this._indexKeysByCompact.has(compact)) this._indexKeysByCompact.set(compact, key);
      }
      this._matchKeysByCompact = new Map();
      for (const key of keys) {
        this._matchKeysByCompact.set(key, key);
        const compact = compactMixedScriptSpacing(key);
        if (!this._matchKeysByCompact.has(compact)) this._matchKeysByCompact.set(compact, key);
      }
      this._matcher = keys.length ? createTermMatcher(keys) : null;
      this._pattern = keys.length ? keys.map(boundedSource).join("|") : null;
    }

    resolveIndexKey(value: string): string {
      const key = String(value || "").toLowerCase();
      return this._indexKeysByCompact.get(key) || this._indexKeysByCompact.get(compactMixedScriptSpacing(key)) || key;
    }

    resolveMatchKey(value: string): string {
      const key = String(value || "").toLowerCase();
      return this._matchKeysByCompact.get(key) || this._matchKeysByCompact.get(compactMixedScriptSpacing(key)) || key;
    }

    updateStatusBar() {
      this.statusBar?.update();
    }
  }
  const { constructor: _constructor, ...descriptors } = Object.getOwnPropertyDescriptors(HighlightIndex.prototype);
  return descriptors;
}

export { createHighlightIndex };
