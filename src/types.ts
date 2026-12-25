import type { TFile } from "obsidian";

export type Language = "zh" | "en";
export type HighlightStyle = "wavy" | "underline" | "background";
export type HighlightMode = "automatic" | "manual";
export type InlineClassificationMode = "heading" | "file";
export type InlineHeadingLevel = 0 | 1 | 2 | 3 | 4 | 5 | 6;
export type EmptyNotePreset = "blank" | "occ";
export type CardFront = "note" | "cloze";
export type AnnotationImageLocation = "obsidian" | "custom";
export type ReviewContentMode = "notes" | "context" | "syntax" | "both";
export type ReviewMode = "scheduled" | "cram";
export type ReviewScopeMode = "vocab" | "folder" | "links" | "tag" | "current";
export type ReviewSortKey = "due" | "wordCount" | "modified" | "created" | "frequency" | "random";
export type ReviewSortDirection = "asc" | "desc";
export type SelectionPillAction = "add" | "dictionary" | "alias";
export type SelectionPillOrder =
  | "add-dictionary-alias"
  | "add-alias-dictionary"
  | "dictionary-add-alias"
  | "dictionary-alias-add"
  | "alias-add-dictionary"
  | "alias-dictionary-add";

export interface ReviewCardState {
  s?: number | null;
  d?: number | null;
  due?: string | null;
  last?: string | null;
  reps?: number | null;
  lapses?: number | null;
  history?: ReviewHistoryEvent[];
}

export interface ReviewRange {
  dictionaryIds?: string[] | null;
  scope?: ReviewScopeMode;
  folder?: string;
  linkSource?: string;
  tag?: string;
  file?: string;
  sources?: ReviewSource[];
}

export interface ReviewOptions extends ReviewRange {
  content?: ReviewContentMode;
  mode?: ReviewMode;
  batchSize?: number | null;
  rounds?: number;
  planId?: string;
  excludedKeys?: string[];
  sortBy?: ReviewSortKey;
  sortDirection?: ReviewSortDirection;
  targetKeys?: string[];
  dailyCardLimit?: number;
}

export interface ReviewSource {
  scope: "vocab" | "folder" | "links" | "tag" | "file";
  value: string;
}

export interface ReviewPlan extends ReviewRange {
  id: string;
  name: string;
  content: ReviewContentMode;
  mode?: ReviewMode;
  batchSize?: number | null;
  rounds?: number;
  deadline?: string;
  focusUntil?: string;
  sortBy?: ReviewSortKey;
  sortDirection?: ReviewSortDirection;
}

export interface ReviewPracticeProgress { date: string; counts: Record<string, number> }

export interface ReviewDailyTarget {
  date: string;
  keys: string[];
  goal: number;
  minimum: number;
}

export interface SyntaxReviewCard {
  headingPath?: string[];
  id: string;
  memberIds: string[];
  members?: SyntaxReviewMember[];
  kind: "inline" | "bidirectional" | "block" | "cloze";
  front: string;
  combinedFront?: string;
  clozeAnswer?: string;
  clozeIndex?: number;
  back: string;
  line: number;
}

export interface SyntaxReviewMember {
  id: string;
  front: string;
  answer?: string;
  clozeIndex?: number;
  card: ReviewCardState;
}

export interface ReviewItem {
  type: "note" | "syntax";
  file: TFile;
  card: ReviewCardState;
  syntax?: SyntaxReviewCard;
}

export interface SuspendedReviewEntry {
  key: string;
  type: "note" | "syntax";
  file: TFile;
  label: string;
  line?: number;
}

export interface ReviewStateSnapshot {
  note?: ReviewCardState | null;
  syntax?: Record<string, ReviewCardState | null>;
}

export interface DictionarySetting {
  id?: string;
  name?: string;
  sources?: DictionarySource[];
  folder: string;
  template: string;
  tag?: string;
  highlight?: boolean;
  color?: string;
  opacity?: number;
}

export interface DictionarySource {
  kind: "folder" | "tag" | "file" | "links";
  value: string;
}

export interface TagRule {
  tag: string;
  color?: string;
  style?: HighlightStyle | "";
  opacity?: number;
}

export interface EntryColor {
  name: string;
  color: string;
}

export interface InlineColorTokenUsage {
  token: string;
  count: number;
  fileCount: number;
}

export interface ReviewHistoryEvent {
  date: string;
  s: number;
  grade: number;
  retention: number;
}

export interface ReviewLogEvent {
  id: string;
  date: string;
  timestamp: string;
  precision: "day" | "time";
  type: "note" | "syntax";
  filePath: string;
  label: string;
  line?: number;
  memberKeys: string[];
  grade: number;
  retention: number;
}

export interface LexisSettings {
  legacySettingsImported?: boolean;
  language: Language;
  marginNoteExportFolder: string;
  marginNoteAutoExport: boolean;
  marginNoteSources: string[] | null;
  marginNoteFollowVisibility: boolean;
  statusBarVisible: boolean;
  statusBarExpanded: boolean;
  vocabTags: string;
  includeAliases: boolean;
  aliasSources: string;
  inlineEntriesEnabled: boolean;
  inlineEntryDelimiter: string;
  inlineAliasDelimiter: string;
  inlineClassificationMode: InlineClassificationMode;
  inlineHeadingLevel: InlineHeadingLevel;
  inlineCategoryColors: Record<string, string>;
  inlineCategoryOpacity: Record<string, number>;
  inlineCategoryHighlight: Record<string, boolean>;
  inlineFileColors: Record<string, string>;
  inlineFileOpacity: Record<string, number>;
  inlineFileHighlight: Record<string, boolean>;
  inlineSourceHighlight: Record<string, boolean>;
  inlineCollapsedGroups: Record<string, boolean>;
  inlineSettingsCollapsed: Record<string, boolean>;
  inlineCategoryOrder: string[];
  inlineFileOrder: string[];
  inlineCategoryOrderByParent: Record<string, string[]>;
  settingsSectionOrder: string[];
  settingsActiveTab: string;
  settingsTabOrder: string[];
  settingsTabAssignments: Record<string, string>;
  settingsGroupOrder: Record<string, string[]>;
  settingsTabNames: Record<string, string>;
  settingsCustomTabs: Array<{ id: string; name: string }>;
  enableHighlight: boolean;
  highlightMode: HighlightMode;
  enableLivePreview: boolean;
  highlightStyle: HighlightStyle;
  highlightColor: string;
  highlightOpacity: number;
  popoverWidth: number;
  popoverMaxHeight: number;
  popoverFontSize: number;
  popoverEditMode: "inline" | "window";
  hoverDelayMs: number;
  clickHighlightToOpen: boolean;
  mobileTapAction: "popover" | "open";
  fadeByMemory: boolean;
  fadeFloor: number;
  hoverFeedback: boolean;
  hoverFeedbackDays: number;
  retireCandidateDays: number;
  dataFolder: string;
  learningStorageVersion?: number;
  reviewEventsRetentionDays: number;
  reviewRetentionConfirmed: boolean;
  homeRetireCollapsed: boolean;
  homeSuspendedCollapsed: boolean;
  homeArchivedCollapsed: boolean;
  entryColors: EntryColor[];
  tagRules: TagRule[];
  showRelated: boolean;
  showOccurrences: boolean;
  includePdfOccurrences: boolean;
  occurrenceLimit: number;
  occurrenceFolders: string;
  requestRetention: number;
  newPerDay: number;
  maxReviewsPerSession: number;
  reviewDailyGoal: number;
  reviewMinimumGoal: number;
  reviewPlans: ReviewPlan[];
  reviewPracticeProgress?: Record<string, ReviewPracticeProgress>;
  reviewDailyTargets: Record<string, ReviewDailyTarget>;
  reviewGoalHistory: Record<string, { goal: number; minimum: number }>;
  reviewLog: Record<string, number>;
  reviewHistory: Record<string, ReviewHistoryEvent[]>;
  reviewEvents: ReviewLogEvent[];
  reviewAddedAt: Record<string, string>;
  reviewCardMeta: Record<string, { filePath: string; discoveredAt: string | null }>;
  reviewCatalogInitialized: boolean;
  reviewPriorities: Record<string, import("./review-priority").ReviewPriority>;
  syntaxCardStates: Record<string, ReviewCardState>;
  noteCardStates: Record<string, ReviewCardState>;
  suspendedReviewItems: Record<string, boolean>;
  showReviewMetadata: boolean;
  flashcardInlineTemplate: string;
  flashcardBidirectionalTemplate: string;
  flashcardBlockTemplate: string;
  flashcardClozeTemplate: string;
  newWordTemplate: string;
  emptyNotePreset: EmptyNotePreset;
  occurrenceTemplate: string;
  annotationHeading: string;
  annotationImageLocation: AnnotationImageLocation;
  annotationImageFolder: string;
  cardFront: CardFront;
  reviewBottomSpace: number;
  reviewLinkMode: "current" | "tab";
  lastReviewLinkSource: string;
  lastReviewHub: string;
  bridgeEnabled: boolean;
  bridgePort: number;
  bridgeToken: string;
  selectionPill: boolean;
  selectionPillOrder: SelectionPillOrder;
  selectionPillOffsetX: number;
  selectionPillOffsetY: number;
  selectionPillScale: number;
  lastSelectionFolder: string;
  enablePdfHighlight: boolean;
  dicts: DictionarySetting[];
  vocabFolders: string;
  excludeTags: string;
  vocabFolder?: string;
  excludeTag?: string;
  tagRulesText?: string;
}

export interface HeadingRef {
  name: string;
  level: number;
  line: number;
}

export interface LexisEntry {
  display: string;
  canonical?: string;
  aliases?: string[];
  file: TFile;
  isAlias: boolean;
  tags: Set<string>;
  archived?: boolean;
  retired?: boolean;
  pinned?: boolean;
  cardS?: number | null;
  inline?: boolean;
  annotation?: string;
  colorToken?: string;
  category?: string;
  categoryPath?: string[];
  headingPath?: HeadingRef[];
  line?: number;
}

export interface InlineCategoryOccurrence {
  id: string;
  name: string;
  level: number;
  line: number;
  file: TFile;
  count: number;
}

export interface LexisStats {
  words: number;
  aliases: number;
  inlineEntries: number;
  due: number;
}

export interface BridgeWord {
  key: string;
  word: string;
  alias: boolean;
  inline: boolean;
  tags: string[];
  file?: string;
  color: string;
  opacity: number;
  visible: boolean;
  wstyle: HighlightStyle;
}
