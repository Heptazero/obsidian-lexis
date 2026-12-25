import { TFile, type App } from "obsidian";
import { parseSectionLinks, type SectionLink } from "./relation-sections";
import type { RelationBag } from "./plugin-base";

export interface RelationGraphHost {
  app: App;
  inVocabFolder(path: string): boolean;
}

interface ParsedFileCache {
  stamp: string;
  links: SectionLink[];
}

function fileStamp(file: TFile): string {
  return `${file.stat?.mtime || 0}:${file.stat?.size || 0}`;
}

/**
 * Caches parsed section links per vocabulary note and resolves typed
 * bidirectional relations in parallel without rereading unchanged files.
 */
export class RelationGraph {
  private readonly parsed = new Map<string, ParsedFileCache>();
  private _revision = 0;

  constructor(private readonly host: RelationGraphHost) {}

  get revision(): number {
    return this._revision;
  }

  invalidate(path?: string): void {
    if (path) {
      this.parsed.delete(path);
    } else {
      this.parsed.clear();
    }
    this._revision++;
  }

  clear(): void {
    this.parsed.clear();
    this._revision++;
  }

  private async sectionLinks(file: TFile): Promise<SectionLink[]> {
    const stamp = fileStamp(file);
    const cached = this.parsed.get(file.path);
    if (cached && cached.stamp === stamp) return cached.links;
    try {
      const raw = await this.host.app.vault.cachedRead(file);
      const links = parseSectionLinks(raw);
      this.parsed.set(file.path, { stamp, links });
      return links;
    } catch {
      return [];
    }
  }

  async findTypedRelations(file: TFile): Promise<{ out: RelationBag; inc: RelationBag }> {
    const out: Record<string, Map<string, string>> = {};
    const inc: Record<string, Map<string, string>> = {};
    const put = (bag: Record<string, Map<string, string>>, type: string, target: TFile | null) => {
      if (!target || target.path === file.path) return;
      (bag[type] = bag[type] || new Map<string, string>()).set(target.path, target.basename);
    };

    const resolved = this.host.app.metadataCache.resolvedLinks || {};
    const incomingFiles: TFile[] = [];
    for (const src in resolved) {
      if (!this.host.inVocabFolder(src) || src === file.path || !resolved[src]?.[file.path]) continue;
      const srcFile = this.host.app.vault.getAbstractFileByPath(src);
      if (srcFile instanceof TFile) incomingFiles.push(srcFile);
    }

    const [outLinks, incomingParsed] = await Promise.all([
      this.sectionLinks(file),
      Promise.all(incomingFiles.map(async (srcFile) => ({ srcFile, links: await this.sectionLinks(srcFile) }))),
    ]);

    for (const { type, target } of outLinks) {
      const dest = this.host.app.metadataCache.getFirstLinkpathDest(target, file.path);
      if (dest && this.host.inVocabFolder(dest.path)) put(out, type, dest);
    }

    for (const { srcFile, links } of incomingParsed) {
      let matched = false;
      for (const { type, target } of links) {
        const dest = this.host.app.metadataCache.getFirstLinkpathDest(target, srcFile.path);
        if (dest && dest.path === file.path) {
          put(inc, type, srcFile);
          matched = true;
        }
      }
      if (!matched) put(inc, "相关", srcFile);
    }

    const toArr = (bag: Record<string, Map<string, string>>): RelationBag => {
      const result: RelationBag = {};
      for (const type in bag) {
        result[type] = [...bag[type].entries()].map(([path, basename]) => ({ path, basename }));
      }
      return result;
    };
    return { out: toArr(out), inc: toArr(inc) };
  }
}
