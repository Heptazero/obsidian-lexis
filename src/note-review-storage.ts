import type { App, TFile } from "obsidian";
import type { LexisSettings, ReviewCardState } from "./types";

const number = (value: unknown): number | null => typeof value === "number" && Number.isFinite(value) ? value : null;
const text = (value: unknown): string | null => typeof value === "string" ? value : null;
const owns = (records: object, key: string): boolean => Object.prototype.hasOwnProperty.call(records, key);

export function legacyNoteSchedule(frontmatter: Record<string, unknown> = {}): ReviewCardState {
  return {
    s: number(frontmatter["lexis-s"]), d: number(frontmatter["lexis-d"]), due: text(frontmatter["lexis-due"]),
    last: text(frontmatter["lexis-last"]), reps: number(frontmatter["lexis-reps"]), lapses: number(frontmatter["lexis-lapses"]),
  };
}

export function noteSchedule(settings: Pick<LexisSettings, "noteCardStates">, path: string, legacy?: Record<string, unknown>): ReviewCardState {
  const schedules = settings.noteCardStates;
  return schedules && owns(schedules, path) ? schedules[path] : legacyNoteSchedule(legacy);
}

type Host = { settings: LexisSettings; saveSettings(): Promise<void>; scheduleRebuild?(): void };
export async function saveNoteSchedule(host: Host, path: string, value: ReviewCardState): Promise<void> {
  const records = host.settings.noteCardStates ||= {};
  const prior = records[path];
  // Keep an explicit blank record after reset, so old YAML cannot silently resurrect progress.
  const { history: _history, ...schedule } = value;
  records[path] = schedule;
  try { await host.saveSettings(); }
  catch (error) {
    const current = host.settings.noteCardStates;
    if (current[path] === schedule) { if (prior) current[path] = prior; else delete current[path]; }
    throw error;
  }
  host.scheduleRebuild?.();
}

export function renameNoteSchedule(settings: Pick<LexisSettings, "noteCardStates">, oldPath: string, newPath: string): boolean {
  const records = settings.noteCardStates;
  if (!records || oldPath === newPath || !owns(records, oldPath)) return false;
  // Do not erase either schedule on a collision.
  if (owns(records, newPath)) return false;
  records[newPath] = records[oldPath];
  delete records[oldPath];
  return true;
}

export async function copyLegacyNoteSchedules(host: Host & { app: App }): Promise<number> {
  const records = host.settings.noteCardStates ||= {};
  const copied = new Map<string, ReviewCardState>();
  for (const file of host.app.vault.getMarkdownFiles()) {
    if (owns(records, file.path)) continue;
    const schedule = legacyNoteSchedule(host.app.metadataCache.getFileCache(file)?.frontmatter);
    if (schedule.s == null || schedule.s <= 0) continue;
    records[file.path] = schedule;
    copied.set(file.path, schedule);
  }
  if (!copied.size) return 0;
  try { await host.saveSettings(); }
  catch (error) {
    for (const [path, value] of copied) if (host.settings.noteCardStates[path] === value) delete host.settings.noteCardStates[path];
    throw error;
  }
  host.scheduleRebuild?.();
  return copied.size;
}

export function noteScheduleForFile(host: { app: App; settings: Pick<LexisSettings, "noteCardStates"> }, file: TFile): ReviewCardState {
  return noteSchedule(host.settings, file.path, host.app.metadataCache.getFileCache(file)?.frontmatter);
}
