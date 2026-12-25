import { Modal, Notice, type App } from "obsidian";
import { LEARNING_FIELDS } from "./learning-data";
import { prepareReviewRevision, rebindReviewRevision, revisionHasHistory, reviewRevisionTemplates, type RevisionPair } from "./review-revision";
import type { LexisSettings, ReviewItem } from "./types";

type RevisionHost = { settings: LexisSettings; t(key: string): string; saveSettings(): Promise<void> };

export class ReviewRevisionModal extends Modal {
  private pending = false;
  constructor(app: App, private host: RevisionHost, private item: ReviewItem,
    private inlineEntryDelimiter: string | undefined, private onSaved: (pairs: RevisionPair[] | null) => Promise<void>) { super(app); }

  onOpen(): void {
    this.setTitle(this.host.t("review.revise"));
    void this.load();
  }

  private async load(): Promise<void> {
    const root = this.contentEl;
    const tr = (key: string) => this.host.t(key);
    const hint = root.createDiv({ text: tr("common.loading") });
    const file = this.item.file;
    const path = file.path;
    const ids = this.item.syntax?.memberIds || [];
    const templates = reviewRevisionTemplates(this.host.settings);
    try {
      const baseline = await this.app.vault.read(file);
      if (!hint.isConnected) return;
      const prepared = prepareReviewRevision(baseline, path, ids, templates, { inlineEntryDelimiter: this.inlineEntryDelimiter });
      if (!prepared) { hint.setText(tr("review.reviseAmbiguous")); return; }
      hint.setText(tr("review.reviseHint"));
      this.modalEl.addClass("lexis-quick-edit-modal");
      const text = root.createEl("textarea", { cls: "lexis-quick-edit-textarea", attr: { "aria-label": tr("review.revise") } });
      text.value = prepared.source;
      const row = root.createDiv({ cls: "modal-button-container" });
      row.createEl("button", { text: tr("common.cancel") }).onclick = () => this.close();
      const keep = row.createEl("button", { text: tr("review.reviseKeep"), cls: "mod-cta" });
      const fresh = row.createEl("button", { text: tr("review.reviseFresh") });
      const update = () => {
        keep.disabled = fresh.disabled = this.pending || !text.value.trim() || text.value === prepared.source;
      };
      const save = async (inherit: boolean) => {
        if (this.pending) return;
        const next = prepared.revise(text.value);
        if (!next || (inherit && !next.pairs)) { hint.setText(tr("review.reviseAmbiguous")); return; }
        const retained = new Set(next.pairs?.filter(pair => pair.oldId === pair.newId).map(pair => pair.newId) || []);
        if (next.ids.some(id => !retained.has(id) && revisionHasHistory(this.host.settings, id))) {
          hint.setText(tr("review.reviseCollision")); return;
        }
        this.pending = text.disabled = true; update();
        let written = false;
        let committed = false;
        try {
          await this.app.vault.process(file, (current) => {
            if (file.path !== path || current !== baseline || JSON.stringify(reviewRevisionTemplates(this.host.settings)) !== JSON.stringify(templates)) return current;
            written = true;
            return next.markdown;
          });
          if (!written) { hint.setText(tr("popover.editConflict")); return; }
          if (inherit && next.pairs) {
            const draft = rebindReviewRevision(this.host.settings, next.pairs, path);
            if (!draft) throw new Error("Review state changed during editing");
            const prior = Object.fromEntries(LEARNING_FIELDS.map(field => [field, this.host.settings[field]]));
            Object.assign(this.host.settings, draft);
            try { await this.host.saveSettings(); }
            catch (error) {
              for (const field of LEARNING_FIELDS) if (this.host.settings[field] === draft[field])
                Object.assign(this.host.settings, { [field]: prior[field] });
              throw error;
            }
          }
          committed = true;
          this.close();
          await this.onSaved(next.pairs);
        } catch {
          new Notice(tr(committed ? "review.reviseRefreshFailed" : written ? "review.revisePartial" : "review.reviseFailed"));
          if (written) this.close();
        } finally {
          this.pending = text.disabled = false; update();
        }
      };
      text.addEventListener("input", update);
      keep.onclick = () => { void save(true); };
      fresh.onclick = () => { void save(false); };
      update();
      text.focus();
    } catch {
      hint.setText(tr("review.reviseFailed"));
    }
  }
}
