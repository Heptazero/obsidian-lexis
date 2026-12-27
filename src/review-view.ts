"use strict";

import { ItemView, Component, MarkdownView, Notice } from "obsidian";
import type { App, TFile, WorkspaceLeaf } from "obsidian";
import type { TranslationVars } from "./i18n";
import { chooseClozeRevealMode, type ClozeRevealMode } from "./review-item";
import { findClozeAnswerRanges, maskClozeAnswers } from "./flashcard-syntax";
import { displayedSyntaxFront } from "./review-card-display";
import { sessionReviewProgress } from "./review-progress";
import { renderReviewProgressBar } from "./review-progress-bar";
import { ReviewMobileLayout, isMobileReview } from "./review-mobile-layout";
import { ReviewNavigation } from "./review-navigation";
import { renderReviewActions } from "./review-actions";
import { createReviewImagePreview } from "./review-image-preview";
import { ReviewBatch, practiceCounts, restorePracticeStore, type PracticeUndo } from "./review-batch";
import { renderBatchContinuation } from "./review-batch-controls";
import { renderReviewPeek } from "./review-peek";
import { spreadSplitSiblings } from "./review-siblings";
import { needsReviewRewrite, renderRewriteHint } from "./review-rewrite";
import { ReviewRevisionModal } from "./review-revision-modal";
import { reviseSessionKeys } from "./review-revision";
import type { LexisSettings, ReviewCardState, ReviewItem, ReviewOptions, ReviewStateSnapshot } from "./types";

interface ReviewSchedule {
  s: number;
  d: number;
  due: string;
  reps: number;
  lapses: number;
  interval: number;
}

interface ReviewUndo {
  item: ReviewItem;
  snapshot: ReviewStateSnapshot;
  previousCard: ReviewCardState;
  pos: number;
  requeued: boolean;
  eventId: string;
  practice?: PracticeUndo;
}

interface ReviewSession {
  queue: ReviewItem[];
  pos: number;
  reviewed: number;
  revealed: boolean;
  assisted?: boolean;
  undoStack: ReviewUndo[];
  options: ReviewOptions;
  batch?: ReviewBatch;
}

interface ReviewRuntime {
  saveSettings(): Promise<void>;
  app: App;
  settings: LexisSettings;
  t(key: string, vars?: TranslationVars): string;
  takeReviewSession(leaf: WorkspaceLeaf): ReviewSession | null;
  saveReviewSession(leaf: WorkspaceLeaf, session: ReviewSession): void;
  buildQueue(options: ReviewOptions): Promise<ReviewItem[]>;
  getTags(file: TFile): Set<string>;
  isInlineSourceFile?(file: TFile): boolean;
  openReview(options?: ReviewOptions): Promise<void>;
  configureReview(options: ReviewOptions): void;
  reviewDashboard?: {refresh():void};
  scheduleCard(card: ReviewCardState, grade: number): ReviewSchedule;
  humanInterval(days: number): string;
  renderNoteInto(container: HTMLElement, file: TFile, component: Component, reviewMode?: boolean, maskAnswers?: boolean): Promise<void>;
  cardRetrievability(card: ReviewCardState): number;
  snapshotReviewItem(item: ReviewItem): ReviewStateSnapshot;
  applyReviewItemSchedule(item: ReviewItem, schedule: ReviewSchedule): Promise<void>;
  suspendReviewItem(item: ReviewItem): Promise<void>;
  restoreReviewItem(item: ReviewItem, snapshot: ReviewStateSnapshot): Promise<void>;
  logReviewItem(item: ReviewItem, schedule: ReviewSchedule, grade: number, retentionBefore: number): Promise<string>;
  undoReviewItemLog(item: ReviewItem, eventId: string): Promise<void>;
  getFirstExample(file: TFile): Promise<string>;
  buildCloze(example: string, word: string): string;
  rebuildIndex(notify?: boolean): Promise<void>;
  renderHeatmap(container: HTMLElement): void;
}

interface ReviewViewDependencies {
  reviewViewType: string;
  todayStr: () => string;
  renderLexisMarkdown: (app: App, markdown: string, element: HTMLElement, sourcePath: string, component: Component) => Promise<void>;
}

const errorMessage = (error: unknown): string => error instanceof Error ? error.message : typeof error === "string" ? error : "Unknown error";

// 复习会话只负责界面与用户操作；排期、词库读写仍由 LexisPlugin 提供。
const createReviewView = ({ reviewViewType, todayStr, renderLexisMarkdown }: ReviewViewDependencies) => class LexisReviewView extends ItemView {
  plugin: ReviewRuntime;
  queue: ReviewItem[];
  pos: number;
  reviewed: number;
  revealed: boolean;
  undoStack: ReviewUndo[];
  options: ReviewOptions;
  batch: ReviewBatch | null = null;
  currentItem: ReviewItem | null = null;
  wordEl: HTMLElement | null = null;
  backEl: HTMLElement | null = null;
  showBtn: HTMLElement | null = null;
  rateBar: HTMLElement | null = null;
  _comp: Component | null = null;
  _frontComp: Component | null = null;
  _imagePreview: HTMLElement | null = null;
  private grading = false;
  private assisted = false;
  private disposePeek?: () => void;
  private reviewNavigation: ReviewNavigation;
  private mobileLayout: ReviewMobileLayout | null = null;

  isContextCard(item: ReviewItem | null): boolean {
    return !!item && item.type === "note" && this.options.content === "context";
  }

  constructor(leaf: WorkspaceLeaf, plugin: ReviewRuntime) { super(leaf); this.navigation = true; this.plugin = plugin; this.queue = []; this.pos = 0; this.reviewed = 0; this.revealed = false; this.undoStack = []; this.options = {}; }
  getViewType() { return reviewViewType; }
  getDisplayText() { return this.plugin.t("review.title"); }
  getIcon() { return "brain"; }
  async onOpen() {
    this.registerDomEvent(window, "keydown", (event) => this.onKey(event));
    this.mobileLayout = new ReviewMobileLayout(this, this.containerEl, this.contentEl, () => this.rateBar);
    this.reviewNavigation = new ReviewNavigation({ app: this.app, leaf: this.leaf,
      mode: () => this.plugin.settings.reviewLinkMode || "current", sourcePath: () => this.currentItem?.file.path || "",
      saveSession: () => this.saveSession(), failed: (error) => new Notice(this.plugin.t("review.openLinkFailed", { error: errorMessage(error) })),
    }, this, this.contentEl);
    const saved = this.plugin.takeReviewSession(this.leaf);
    if (!saved) { await this.refresh(); return; }
    this.queue = saved.queue; this.pos = saved.pos; this.reviewed = saved.reviewed;
    this.undoStack = saved.undoStack; this.options = saved.options;
    this.batch = saved.batch || null;
    this.render();
    this.assisted = !!saved.assisted;
    if (this.assisted && this.currentItem && this.rateBar) this.renderRateButtons(this.currentItem);
    if (saved.revealed) await this.reveal();
  }
  async onClose() { this.saveSession(); this.disposePeek?.(); this.mobileLayout?.dispose(); if (this._comp) this._comp.unload(); if (this._frontComp) this._frontComp.unload(); this.closeImagePreview(); }
  async refresh() {
    this.disposePeek?.();
    this.contentEl.empty();
    this.contentEl.createDiv({ cls: "lexis-rv-loading", text: this.plugin.t("common.loading") });
    const pool = await this.plugin.buildQueue({...this.options,batchSize:null,targetKeys:undefined,dailyCardLimit:undefined});
    const options = {...this.options,batchSize:this.options.batchSize !== undefined ? this.options.batchSize : this.options.mode === "cram" ? null : this.plugin.settings.maxReviewsPerSession || 200};
    this.batch = new ReviewBatch(pool,options,this.options.mode === "cram" ? practiceCounts(this.plugin.settings,this.options.planId,todayStr()) : {});
    this.queue = this.batch.queue();
    this.pos = 0; this.reviewed = 0; this.revealed = false; this.undoStack = [];
    this.render();
  }

  render() {
    this.disposePeek?.(); this.disposePeek = undefined;
    const c = this.contentEl;
    c.empty(); this.rateBar = null; c.addClass("lexis-review"); c.setCssStyles({ paddingBottom: "" });
    if (this.pos >= this.queue.length && this.options.mode === "cram" && this.batch) {
      const next = this.batch.nextRound(this.plugin.settings.suspendedReviewItems);
      if (next.length) {this.queue=next;this.pos=0;this.undoStack=[];}
    }
    if (this.pos >= this.queue.length) { this.renderDone(c); return; }
    if (this._frontComp) { this._frontComp.unload(); this._frontComp = null; }
    this.revealed = false;
    this.assisted = false;
    const item = this.currentItem = this.queue[this.pos];
    const topbar = c.createDiv({ cls: "lexis-rv-topbar" });
    if (this.options.mode === "cram" && this.batch) topbar.createDiv({cls:"lexis-dim",text:this.plugin.t("setup.round",{round:this.batch.round,rounds:this.batch.rounds})});
    renderReviewProgressBar(topbar, this.sessionProgress(), (key, vars) => this.plugin.t(key, vars));
    const topbtns = topbar.createDiv({ cls: "lexis-rv-topbtns" });
    if (this.undoStack.length) {
      const ub = topbtns.createEl("button", { cls: "lexis-rv-undo", text: `↩ ${this.plugin.t("review.undo")}` });
      ub.addEventListener("click", () => { void this.undo(); });
    }
    renderReviewActions(topbtns, this.plugin, this);
    const card = c.createDiv({ cls: "lexis-rv-card" });
    card.addEventListener("click", (event) => {
      const image = event.composedPath().find((node): node is HTMLImageElement => (node as HTMLElement)?.tagName === "IMG");
      if (!image || !card.contains(image)) return;
      event.preventDefault();
      event.stopPropagation();
      this.openImagePreview(image);
    }, { capture: true });
    let wordEl: HTMLElement;
    if (this.isContextCard(item)) {
      const source = card.createEl("button", { cls: "lexis-rv-source", text: item.file.basename, attr: { type: "button" } });
      source.setAttribute("title", this.plugin.t("review.openSource"));
      source.addEventListener("click", () => { void this.openSource(item); });
      wordEl = card.createDiv({ cls: "lexis-rv-word is-context is-masked" });
      void this.renderContextFront(wordEl, item);
    } else if (item.type === "syntax" && item.syntax) {
      const source = card.createEl("button", { cls: "lexis-rv-source", text: `${item.file.basename} · L${item.syntax.line + 1}`, attr: { type: "button" } });
      source.setAttribute("title", this.plugin.t("review.openSource"));
      source.addEventListener("click", () => { void this.openSource(item); });
      if (item.syntax.headingPath?.length) card.createDiv({ cls: "lexis-log-row-meta", text: item.syntax.headingPath.join(" / ") });
      wordEl = card.createDiv({ cls: "lexis-rv-word is-syntax" });
      void this.renderSyntaxFront(wordEl, item);
    } else {
      wordEl = card.createDiv({ cls: "lexis-rv-word" });
      wordEl.setText(item.file.basename);
      wordEl.setAttribute("title", this.plugin.t("review.openSource"));
      wordEl.addEventListener("click", () => { void this.openSource(item); });
      if (this.plugin.settings.cardFront === "cloze") void this.applyClozeFront(wordEl, item);
    }
    this.wordEl = wordEl;
    const tagsSet = this.plugin.getTags(item.file);
    if (tagsSet.size) {
      const tw = card.createDiv({ cls: "lexis-rv-tags" });
      for (const t of tagsSet) {
        const pill = tw.createSpan({ cls: "lexis-tag", text: "#" + t });
        pill.setAttribute("title", this.plugin.t("review.onlyTag", { tag: t }));
        pill.addEventListener("click", () => { this.plugin.configureReview({ content:this.options.content,mode:this.options.mode,scope:"tag",tag:t,batchSize:null,rounds:1 }); });
      }
    }
    this.backEl = card.createDiv({ cls: "lexis-rv-back" });
    this.backEl.setCssStyles({ display: "none" });
    if (this.options.mode !== "cram" && !this.isMultiCloze(item) && needsReviewRewrite(item.card.history)) renderRewriteHint(
      card, (key) => this.plugin.t(key), () => { void this.openSource(item); }, () => { void this.suspend(); });
    this.disposePeek = renderReviewPeek(card, item, this.app, (key) => this.plugin.t(key), renderLexisMarkdown, () => {
      if (!this.revealed) this.assisted = true;
      return this.assisted;
    }, () => this.skip(), () => { void this.openSource(item); });
    if (this.isMultiCloze(item)) {
      this.showBtn = c.createDiv({ cls: "lexis-rv-show-actions" });
      const one = this.showBtn.createEl("button", { cls: "mod-cta lexis-rv-show", text: this.plugin.t("review.showOne") });
      one.addEventListener("click", () => { void this.showAnswer("one"); });
      const all = this.showBtn.createEl("button", { cls: "lexis-rv-show", text: this.plugin.t("review.showAll") });
      all.addEventListener("click", () => { void this.showAnswer("all"); });
    } else {
      this.showBtn = c.createEl("button", { cls: "mod-cta lexis-rv-show", text: this.plugin.t("review.show") });
      this.showBtn.addEventListener("click", () => { void this.showAnswer("one"); });
    }
    this.rateBar = c.createDiv({ cls: "lexis-rv-rate" });
    this.rateBar.setCssStyles({ display: "none" });
    const bs = this.plugin.settings.reviewBottomSpace ?? 70;
    this.containerEl.setCssProps({ "--lexis-review-bottom-space": `${bs}px` });
    const isPhone = isMobileReview(this.containerEl.doc);
    this.rateBar.setCssStyles({ marginBottom: isPhone ? "" : bs + "px" });
    this.renderRateButtons(item);
    this.updateMobileReviewLayout();
  }
  renderRateButtons(item: ReviewItem) {
    this.rateBar.empty();
    if (this.assisted) {
      this.rateBar.createEl("button", { cls: "lexis-rv-btn", text: this.plugin.t("review.peekSkip") }).onclick = () => this.skip();
      return;
    }
    const grades: Array<[number, string]> = [[1, "review.again"], [2, "review.hard"], [3, "review.good"], [4, "review.easy"]];
    for (const [g, key] of grades) {
      const ivl = this.options.mode === "cram" ? null : this.plugin.scheduleCard(item.card, g).interval;
      const b = this.rateBar.createEl("button", { cls: "lexis-rv-btn lexis-rv-g" + g });
      b.createSpan({ cls: "lexis-rv-label", text: `${this.plugin.t(key)} (${g})` });
      if (ivl != null) b.createSpan({ cls: "lexis-rv-ivl", text: this.plugin.humanInterval(ivl) });
      b.addEventListener("click", () => { void this.grade(g); });
    }
  }
  isMultiCloze(item: ReviewItem | null): boolean {
    return !!item && item.type === "syntax" && item.syntax?.kind === "cloze" && (item.syntax.members?.length || 0) > 1;
  }
  async showAnswer(mode: ClozeRevealMode) {
    const item = this.currentItem;
    if (item && this.isMultiCloze(item)) {
      const selected = chooseClozeRevealMode(item, mode);
      if (this.options.mode === "cram") this.queue.splice(this.pos, 1, selected.current, ...selected.remaining);
      else spreadSplitSiblings(this.queue, this.pos, selected.current, selected.remaining);
      this.currentItem = selected.current;
      this.renderRateButtons(selected.current);
      if (this.wordEl) await this.renderSyntaxFront(this.wordEl, selected.current);
    }
    await this.reveal();
  }
  async reveal() {
    if (this.revealed) return;
    if (this.assisted && this.currentItem) this.renderRateButtons(this.currentItem);
    this.revealed = true;
    this.showBtn.setCssStyles({ display: "none" });
    this.backEl.setCssStyles({ display: "" });
    this.rateBar.setCssStyles({ display: "" });
    this.updateMobileReviewLayout();
    try {
      if (this._comp) this._comp.unload();
      this._comp = new Component(); this._comp.load();
      const item = this.currentItem;
      if (!item) return;
      if (this.isContextCard(item)) {
        this.wordEl?.removeClass("is-masked");
        this.backEl.empty();
        this.backEl.setCssStyles({ display: "none" });
      } else if (item.type === "syntax" && item.syntax) {
        if (item.syntax.kind === "cloze") {
          this.backEl.empty();
          this.backEl.setCssStyles({ display: "none" });
          if (this.wordEl) await this.renderSyntaxFront(this.wordEl, item, true);
        } else {
          this.backEl.empty();
          await renderLexisMarkdown(this.app, item.syntax.back, this.backEl, item.file.path, this._comp);
        }
      } else {
        await this.plugin.renderNoteInto(this.backEl, item.file, this._comp, true);
        const openOcc = () => this.backEl.querySelectorAll<HTMLDetailsElement>("details.lexis-occ-details").forEach((details) => { details.open = true; });
        openOcc(); window.setTimeout(openOcc, 60);
      }
    } catch (err) {
      this.backEl.setText(this.plugin.t("review.renderFailed", { error: errorMessage(err) }));
      console.error("[Lexis] reveal error", err);
    }
  }
  updateMobileReviewLayout() {
    this.mobileLayout?.update();
  }
  async grade(g: number) {
    if (this.grading || this.assisted) return;
    if (!this.revealed) { new Notice(this.plugin.t("review.revealFirst")); return; }
    const item = this.currentItem;
    this.grading = true;
    try {
      if (this.options.mode === "cram" && this.batch) {
        const practice = await this.batch.grade(item,g,this.plugin,this.options,todayStr());
        this.undoStack.push({item,practice,snapshot:{},previousCard:{...item.card},pos:this.pos,requeued:g===1,eventId:""});
        this.reviewed++;if(g===1) this.queue.push(item);this.pos++;this.render();return;
      }
      const snapshot = this.plugin.snapshotReviewItem(item);
      const previousCard = { ...item.card };
      const retentionBefore = this.plugin.cardRetrievability(item.card);
      const sched = this.plugin.scheduleCard(item.card, g);
      await this.plugin.applyReviewItemSchedule(item, sched);
      const eventId = await this.plugin.logReviewItem(item, sched, g, retentionBefore);
      this.undoStack.push({ item, snapshot, previousCard, pos: this.pos, requeued: g === 1, eventId });
      this.reviewed++;
      const updated = { s: sched.s, d: sched.d, due: sched.due, last: todayStr(), reps: sched.reps, lapses: sched.lapses };
      item.card = updated;
      if (g === 1) this.queue.push({ ...item, card: { ...updated } });
      this.pos++;
      this.render();
    } catch (err) {
      new Notice(this.plugin.t("review.gradeFailed", { error: errorMessage(err) }));
      console.error("[Lexis] grade error", err);
    } finally { this.grading = false; }
  }
  async undo() {
    const u = this.undoStack.pop();
    if (!u) { new Notice(this.plugin.t("review.nothingUndo")); return; }
    try {
      if (u.practice && this.batch) {
        const id = this.options.planId;
        if (id) {
          const store = this.plugin.settings.reviewPracticeProgress ||= {}, previous=store[id];
          restorePracticeStore(store,id,u.practice);
          try {await this.plugin.saveSettings();} catch(error) {if(previous)store[id]=previous;else delete store[id];this.undoStack.push(u);throw error;}
        }
        this.batch.restore(u.practice);
        this.plugin.reviewDashboard?.refresh();
      } else {
        await this.plugin.restoreReviewItem(u.item, u.snapshot);
        await this.plugin.undoReviewItemLog(u.item, u.eventId);
      }
      u.item.card = { ...u.previousCard };
      if (u.requeued && this.queue.length) this.queue.pop();
      this.pos = u.pos;
      this.reviewed = Math.max(0, this.reviewed - 1);
      this.render();
    } catch (err) { new Notice(this.plugin.t("review.undoFailed", { error: errorMessage(err) })); }
  }
  saveSession(): void {
    this.plugin.saveReviewSession(this.leaf, {
      queue: this.queue, pos: this.pos, reviewed: this.reviewed, revealed: this.revealed,
      assisted: this.assisted,
      undoStack: this.undoStack, options: this.options, batch:this.batch || undefined,
    });
  }
  async openSource(item: ReviewItem) {
    if (!this.revealed) this.assisted = true;
    const leaf = await this.reviewNavigation.openFile(item.file);
    if (item.syntax && leaf.view instanceof MarkdownView) {
      const position = { line: item.syntax.line, ch: 0 };
      leaf.view.editor.setCursor(position);
      leaf.view.editor.scrollIntoView({ from: position, to: position }, true);
    }
  }
  reviseCurrent(): void {
    const item = this.currentItem;
    if (!item?.syntax || this.grading) return;
    const delimiter = this.plugin.isInlineSourceFile?.(item.file) ? this.plugin.settings.inlineEntryDelimiter : undefined;
    new ReviewRevisionModal(this.app, this.plugin, item, delimiter, (pairs) => {
      this.options = { ...this.options, targetKeys: reviseSessionKeys(this.options.targetKeys, pairs) };
      return this.refresh();
    }).open();
  }
  onKey(e: KeyboardEvent) {
    if (this.app.workspace.getMostRecentLeaf() !== this.leaf) return;
    if (e.key === "Escape" && this._imagePreview) { e.preventDefault(); this.closeImagePreview(); return; }
    const target = e.targetNode;
    const element = target?.instanceOf(HTMLElement) ? target : null;
    const tag = element?.tagName || "";
    if (/INPUT|TEXTAREA/.test(tag) || element?.isContentEditable) return;
    if (e.key === "z" || e.key === "Z") { e.preventDefault(); void this.undo(); return; }
    if (e.key === "s" || e.key === "S") { e.preventDefault(); this.skip(); return; }
    if (this.pos >= this.queue.length) return;
    if (e.key.toLowerCase() === "c" && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const peek = this.contentEl.querySelector<HTMLDetailsElement>(".lexis-rv-peek");
      if (peek) { e.preventDefault(); peek.open = !peek.open; }
      return;
    }
    if (e.code === "Space") { e.preventDefault(); if (!this.revealed) void this.showAnswer("one"); return; }
    if (this.revealed && ["1", "2", "3", "4"].includes(e.key)) { e.preventDefault(); void this.grade(Number(e.key)); }
  }
  async applyClozeFront(wordEl: HTMLElement, item: ReviewItem) {
    const ex = await this.plugin.getFirstExample(item.file);
    if (!ex || this.currentItem !== item) return;
    wordEl.addClass("lexis-rv-cloze");
    wordEl.empty();
    if (this._frontComp) this._frontComp.unload();
    this._frontComp = new Component(); this._frontComp.load();
    const cloze = this.plugin.buildCloze(ex, item.file.basename);
    await renderLexisMarkdown(this.app, cloze, wordEl, item.file.path, this._frontComp);
  }
  async renderSyntaxFront(wordEl: HTMLElement, item: ReviewItem, reveal = false) {
    if (!item.syntax || this.currentItem !== item) return;
    wordEl.empty();
    wordEl.removeClass("is-cloze");
    if (this._frontComp) this._frontComp.unload();
    this._frontComp = new Component(); this._frontComp.load();
    let markdown = displayedSyntaxFront(item.syntax.front, item.syntax.kind);
    if (item.syntax.kind === "cloze") {
      wordEl.addClass("is-cloze");
      const templates = {
        inline: this.plugin.settings.flashcardInlineTemplate,
        bidirectional: this.plugin.settings.flashcardBidirectionalTemplate,
        block: this.plugin.settings.flashcardBlockTemplate,
        cloze: this.plugin.settings.flashcardClozeTemplate,
      };
      const ranges = findClozeAnswerRanges(item.syntax.back, templates);
      const revealIndexes = new Set<number>();
      if (reveal) {
        if (item.syntax.memberIds.length > 1) ranges.forEach((_, index) => revealIndexes.add(index));
        else if (item.syntax.clozeIndex != null) revealIndexes.add(item.syntax.clozeIndex);
      }
      markdown = maskClozeAnswers(item.syntax.back, templates, revealIndexes);
    }
    await renderLexisMarkdown(this.app, markdown, wordEl, item.file.path, this._frontComp);
  }
  async renderContextFront(wordEl: HTMLElement, item: ReviewItem) {
    if (!this.isContextCard(item) || this.currentItem !== item) return;
    wordEl.empty();
    if (this._frontComp) this._frontComp.unload();
    this._frontComp = new Component(); this._frontComp.load();
    await this.plugin.renderNoteInto(wordEl, item.file, this._frontComp, true, true);
  }
  openImagePreview(source: HTMLImageElement) {
    this.closeImagePreview();
    this._imagePreview = createReviewImagePreview(this.containerEl.doc, source, this.plugin.t("review.closeImage"), () => this.closeImagePreview());
  }
  closeImagePreview() {
    if (this._imagePreview) this._imagePreview.remove();
    this._imagePreview = null;
  }
  skip() {
    if (this.pos >= this.queue.length) return;
    if (this.assisted) this.batch?.deferWithoutGrading(this.queue[this.pos]);
    else this.queue.push(this.queue[this.pos]);
    this.pos++;
    this.render();
  }
  async suspend() {
    if (this.pos >= this.queue.length) return;
    try {
      await this.plugin.suspendReviewItem(this.queue[this.pos]);
      this.pos++;
      this.render();
    } catch (err) {
      new Notice(this.plugin.t("review.suspendFailed", { error: errorMessage(err) }));
    }
  }
  renderDone(c: HTMLElement) {
    const progress = this.sessionProgress();
    renderReviewProgressBar(c, progress, (key, vars) => this.plugin.t(key, vars));
    const d = c.createDiv({ cls: "lexis-rv-done" });
    d.createDiv({ cls: "lexis-rv-done-emoji", text: "🎉" });
    d.createDiv({ text: progress.completed ? this.plugin.t("review.done", { count: progress.completed }) : this.plugin.t("review.noneDue") });
    if (this.options.mode !== "cram") {
      const b = d.createEl("button", { cls: "mod-cta", text: this.plugin.t("review.checkAgain") });
      b.onclick = () => { void this.plugin.rebuildIndex(false); void this.refresh(); };
    }
    renderBatchContinuation(d,this.options,this.batch,(key,vars)=>this.plugin.t(key,vars),options=>this.plugin.configureReview(options));
    this.plugin.renderHeatmap(d.createDiv({ cls: "lexis-hm-wrap" }));
    const isPhone = isMobileReview(this.containerEl.doc);
    c.setCssStyles({ paddingBottom: isPhone ? "" : `${this.plugin.settings.reviewBottomSpace ?? 70}px` });
    this.updateMobileReviewLayout();
  }
  sessionProgress() {
    return sessionReviewProgress(this.queue,this.pos,this.plugin.settings.reviewEvents,todayStr(),this.plugin.settings.suspendedReviewItems,this.options.mode === "cram" ? new Map(Object.entries(this.batch?.grades || {})) : undefined);
  }
};

export { createReviewView };
