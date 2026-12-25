import type { App } from "obsidian";
import { reviewItemSuspensionKeys } from "./review-item";
import type { LexisSettings, ReviewCardState, ReviewItem, ReviewStateSnapshot } from "./types";
import { saveNoteSchedule } from "./note-review-storage";

interface ReviewSchedule {
  s: number;
  d: number;
  due: string;
  reps: number;
  lapses: number;
}

interface ReviewStateDependencies {
  todayStr: () => string;
  round2: (value: number) => number;
}

interface ReviewStateHost {
  app: App;
  settings: LexisSettings;
  saveSettings(): Promise<void>;
  scheduleRebuild?(): void;
  reviewDashboard?: { refresh(): void };
}

const cloneState = (state: ReviewCardState | null | undefined): ReviewCardState | null => state ? { ...state } : null;

function persistedSchedule(schedule: ReviewSchedule, round2: (value: number) => number): Pick<ReviewCardState, "s" | "d"> {
  const s = round2(schedule.s);
  const d = round2(schedule.d);
  if (!Number.isFinite(s) || s <= 0 || !Number.isFinite(d) || d < 1 || d > 10) throw new Error("Invalid review schedule");
  return { s, d };
}

export function createReviewState({ todayStr, round2 }: ReviewStateDependencies): PropertyDescriptorMap {
  class ReviewState {
    declare app: ReviewStateHost["app"];
    declare settings: ReviewStateHost["settings"];
    declare saveSettings: ReviewStateHost["saveSettings"];
    declare scheduleRebuild: ReviewStateHost["scheduleRebuild"];
    declare reviewDashboard: ReviewStateHost["reviewDashboard"];

    readSyntaxCardState(id: string): ReviewCardState {
      const state = this.settings.syntaxCardStates?.[id] || {};
      return {
        ...state,
        history: Array.isArray(this.settings.reviewHistory?.[`syntax:${id}`]) ? this.settings.reviewHistory[`syntax:${id}`] : [],
      };
    }

    snapshotReviewItem(item: ReviewItem): ReviewStateSnapshot {
      if (item.type === "note") return { note: cloneState(item.card) };
      const syntax: Record<string, ReviewCardState | null> = {};
      for (const id of item.syntax?.memberIds || []) syntax[id] = cloneState(this.settings.syntaxCardStates?.[id]);
      return { syntax };
    }

    async applyReviewItemSchedule(item: ReviewItem, schedule: ReviewSchedule): Promise<void> {
      const { s, d } = persistedSchedule(schedule, round2);
      const state: ReviewCardState = {
        s,
        d,
        due: schedule.due,
        last: todayStr(),
        reps: schedule.reps,
        lapses: schedule.lapses,
      };
      if (item.type === "note") {
        await saveNoteSchedule(this, item.file.path, state);
        return;
      }
      for (const id of item.syntax?.memberIds || []) this.settings.syntaxCardStates[id] = { ...state };
      await this.saveSettings();
    }

    async suspendReviewItem(item: ReviewItem): Promise<void> {
      for (const key of reviewItemSuspensionKeys(item)) this.settings.suspendedReviewItems[key] = true;
      await this.saveSettings();
      this.reviewDashboard?.refresh();
    }

    async restoreReviewItem(item: ReviewItem, snapshot: ReviewStateSnapshot): Promise<void> {
      if (item.type === "note") {
        const previous = snapshot.note;
        await saveNoteSchedule(this, item.file.path, previous?.s == null || Number.isNaN(Number(previous.s)) ? {} : previous);
        return;
      }
      for (const [id, state] of Object.entries(snapshot.syntax || {})) {
        if (state) this.settings.syntaxCardStates[id] = { ...state };
        else delete this.settings.syntaxCardStates[id];
      }
      await this.saveSettings();
    }

    async logReviewItem(item: ReviewItem, schedule: ReviewSchedule, grade: number, retentionBefore: number): Promise<string> {
      const { s } = persistedSchedule(schedule, round2);
      const today = todayStr();
      this.settings.reviewLog[today] = (this.settings.reviewLog[today] || 0) + 1;
      const keys = item.type === "note" ? [item.file.path] : (item.syntax?.memberIds || []).map((id) => `syntax:${id}`);
      const id = `${Date.now()}:${Math.random().toString(36).slice(2)}`;
      this.settings.reviewEvents.push({
        id,
        date: today,
        timestamp: new Date().toISOString(),
        precision: "time",
        type: item.type,
        filePath: item.file.path,
        label: item.type === "note" ? item.file.basename : item.syntax?.front || item.file.basename,
        line: item.syntax?.line,
        memberKeys: keys,
        grade,
        retention: Math.round(Math.max(0, Math.min(1, retentionBefore)) * 100),
      });
      for (const key of keys) {
        const history = Array.isArray(this.settings.reviewHistory[key]) ? this.settings.reviewHistory[key] : [];
        history.push({ date: today, s, grade, retention: Math.round(Math.max(0, Math.min(1, retentionBefore)) * 100) });
        this.settings.reviewHistory[key] = history.slice(-64);
      }
      await this.saveSettings();
      this.reviewDashboard?.refresh();
      return id;
    }

    async undoReviewItemLog(item: ReviewItem, eventId: string): Promise<void> {
      const event = this.settings.reviewEvents.find((entry) => entry.id === eventId);
      const day = event?.date || todayStr();
      if (this.settings.reviewLog[day]) {
        this.settings.reviewLog[day]--;
        if (this.settings.reviewLog[day] <= 0) delete this.settings.reviewLog[day];
      }
      const keys = item.type === "note" ? [item.file.path] : (item.syntax?.memberIds || []).map((id) => `syntax:${id}`);
      for (const key of keys) {
        const history = this.settings.reviewHistory[key];
        if (Array.isArray(history) && history.length) history.pop();
      }
      this.settings.reviewEvents = this.settings.reviewEvents.filter((event) => event.id !== eventId);
      await this.saveSettings();
      this.reviewDashboard?.refresh();
    }
  }

  const descriptors = Object.getOwnPropertyDescriptors(ReviewState.prototype);
  delete descriptors.constructor;
  return descriptors;
}
