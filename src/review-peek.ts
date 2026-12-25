import { Component, type App } from "obsidian";
import { maskExcludedLines } from "./flashcard-code-mask";
import type { ReviewItem } from "./types";

/** Find the current Markdown paragraph without mistaking headings inside code for boundaries. */
export function reviewPeekSection(markdown: string, line: number): string {
  const rows = markdown.replace(/\r\n?/g, "\n").split("\n");
  if (!Number.isInteger(line) || line < 0 || line >= rows.length) return "";
  const codeMasked = maskExcludedLines(rows.join("\n"));
  const boundary = (index: number) => !rows[index]?.trim() || /^ {0,3}#{1,6}(?:\s|$)/.test(codeMasked[index]);
  let start = line, end = line + 1;
  while (start > 0 && !boundary(start - 1)) start--;
  while (end < rows.length && !boundary(end)) end++;
  return rows.slice(start, end).join("\n");
}

type Renderer = (app: App, markdown: string, element: HTMLElement, path: string, component: Component) => Promise<void>;

export function renderReviewPeek(
  parent: HTMLElement, item: ReviewItem, app: App, t: (key: string) => string,
  render: Renderer, onPeek: () => boolean, skip: () => void, openSource: () => void,
): () => void {
  const details = parent.createEl("details", { cls: "lexis-rv-peek" });
  details.createEl("summary", { text: t("review.peek"), attr: { "aria-keyshortcuts": "C" } });
  const controls = details.createDiv({ cls: "lexis-rv-peek-controls" });
  const whole = controls.createEl("button", { text: t("review.peekWhole"), attr: { type: "button" } });
  const nearby = item.syntax ? controls.createEl("button", { text: t("review.peekNearby"), attr: { type: "button" } }) : null;
  controls.createEl("button", { text: t("review.openSource"), attr: { type: "button" } }).onclick = openSource;
  const assisted = details.createDiv({ cls: "lexis-dim lexis-rv-peek-controls" });
  assisted.hidden = true;
  assisted.createSpan({ text: t("review.peekAssisted") });
  assisted.createEl("button", { text: t("review.peekSkip"), attr: { type: "button" } }).onclick = skip;
  const content = details.createDiv({ cls: "markdown-rendered lexis-rv-peek-content" });
  let source: Promise<string> | null = null;
  let component: Component | null = null;
  let request = 0;
  const release = () => { request++; if (component) component.unload(); component = null; };
  const load = async (paragraph: boolean) => {
    release();
    const id = request;
    whole.setAttribute("aria-pressed", String(!paragraph));
    nearby?.setAttribute("aria-pressed", String(paragraph));
    content.setText(t("common.loading"));
    try {
      source ||= app.vault.cachedRead(item.file);
      const markdown = await source;
      if (id !== request || !details.isConnected || !details.open) return;
      const wholeNote = markdown.replace(/^---[ \t]*\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/, "");
      const excerpt = paragraph && item.syntax ? reviewPeekSection(markdown, item.syntax.line) : wholeNote;
      if (!excerpt.trim()) { content.setText(t("common.empty")); return; }
      const output = content.createDiv();
      content.replaceChildren(output);
      component = new Component();
      component.load();
      await render(app, excerpt, output, item.file.path, component);
    } catch {
      source = null;
      if (id === request) content.setText(t("review.peekFailed"));
    }
  };
  details.addEventListener("toggle", () => {
    if (details.open) { assisted.hidden = !onPeek(); void load(false); }
    else release();
  });
  whole.onclick = () => { void load(false); };
  if (nearby) nearby.onclick = () => { void load(true); };
  return release;
}
