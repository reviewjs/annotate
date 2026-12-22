// Generated from annotate.d.ts. Do not edit directly.
export interface AnnotateConfig {
  /** Storage namespace shared by pages in one project. */
  project?: string;
  /** Fixed page key. By default Annotate follows location.pathname. */
  page?: string;
  accent?: string;
  theme?: 'auto' | 'light' | 'dark';
  position?: 'bottom-right' | 'bottom-left';
  blocks?: string;
  /**
   * CSS selector for areas that cannot be commented on, next to every element
   * with data-annotate-ignore. The page keeps its own clicks there.
   */
  ignore?: string;
  /**
   * Save the reviewer's browser, system and window size with each comment.
   * Shown to the reviewer first, who can leave it out. Default true.
   */
  browserInfo?: boolean;
  startOpen?: boolean;
  note?: string;
  /** Email address or issue URL template. {page}, {count}, {summary} are URL encoded. */
  shareEmail?: string;
  /** Watch History API navigation and popstate. */
  spa?: boolean;
  /** HTTP endpoint receiving the JSON export on an explicit Send feedback action. */
  postUrl?: string;
  /** Base URL of an annotate wire-protocol backend. Requires reviewId. */
  api?: string;
  /** Review to sync with when api is set. */
  reviewId?: string;
  /** Query parameter carrying the invite token. Default "an_invite". */
  inviteParam?: string;
  /** Poll interval in milliseconds for remote reads. Default 20000, minimum 500. */
  pollInterval?: number;
  /**
   * With a backend, compare this page's ETag or Last-Modified on every poll and
   * offer a Refresh banner when it changes. Default true; set false to disable.
   */
  pageWatch?: boolean;
  /**
   * Fetch credentials mode for backend (api) and postUrl requests. Default
   * "omit". Use "same-origin" for a same-origin backend behind a cookie
   * sign-in, or "include" for a cross-origin one that allows credentials.
   */
  credentials?: 'omit' | 'same-origin' | 'include';
  /** Integrator-managed auth. Replaces the built-in invite-link exchange. */
  auth?: AnnotateAuth;
  /**
   * UI language. Default "en". Any other value needs its table, registered on
   * window.AnnotateLocales (for example by loading locales/fr.js first).
   * "auto" picks the first of the browser's languages that has a table.
   */
  locale?: string;
  /**
   * Per-message overrides, keyed by the English text. A value is a string or
   * plural forms ({ one, other, ... }); "{name}" placeholders are filled in.
   */
  messages?: Record<string, AnnotateMessage>;
}

export type AnnotateMessage = string | Partial<Record<'zero' | 'one' | 'two' | 'few' | 'many' | 'other', string>>;

export interface AnnotateAuth {
  /** Returns a bearer token for the backend, or null when signed out. */
  getToken(): Promise<string | null> | string | null;
  /** Called when the backend refuses the token after one refresh. */
  onUnauthorized?(): void;
  /**
   * Optional: who the signed-in viewer is. Without it the viewer is unnamed
   * and never a review author (no owner controls).
   */
  getReviewer?(): Promise<AnnotateReviewer | null> | AnnotateReviewer | null;
}

export interface AnnotateReviewer {
  id: string;
  name: string;
  role: 'author' | 'reviewer';
}

export interface ResolvedAnnotateConfig {
  project: string;
  page: string;
  accent: string;
  theme: 'auto' | 'light' | 'dark';
  position: 'bottom-right' | 'bottom-left';
  blocks: string;
  ignore: string;
  browserInfo: boolean;
  startOpen: boolean;
  note: string;
  share: string;
  spa: boolean;
  postUrl: string;
  api: string;
  reviewId: string;
  inviteParam: string;
  pollInterval: number;
  pageWatch: boolean;
  credentials: 'omit' | 'same-origin' | 'include';
  locale: string;
}

export type AnnotateStatus = 'open' | 'in_progress' | 'resolved' | 'wont_fix';

export type AnnotateGeom =
  | { kind: 'rect' | 'circle'; selector: string; x: number; y: number; w: number; h: number; vw?: number; vh?: number }
  | { kind: 'pin'; selector?: string; x: number; y: number; vw?: number; vh?: number }
  | { kind: 'pen'; selector: string; points: Array<[number, number]>; vw?: number; vh?: number }
  | { kind: 'block'; selector: string };

export interface AnnotateAssignee {
  id: string | null;
  name: string;
}

export interface AnnotateReply {
  id: string;
  author: string;
  authorId: string | null;
  text: string;
  createdAt: string;
  editedAt: string | null;
}

/** Where a comment was written, for example "Chrome 143", "macOS", 1280 × 800. "" or 0 when unknown. */
export interface AnnotateEnvironment {
  browser: string;
  os: string;
  /** Window size in CSS pixels. */
  vw: number;
  vh: number;
}

/** Record schema v2 (docs/backlog/wire-protocol.md). */
export interface AnnotateComment {
  schema: 2;
  id: string;
  page: string;
  url: string;
  type: 'highlight' | 'shape' | 'pin' | 'pen' | 'note' | 'block';
  author: string;
  authorId: string | null;
  text: string;
  color: string;
  anchor: { exact: string; prefix: string; suffix: string } | null;
  geom: AnnotateGeom | null;
  /** Null when the reviewer left it out; absent on records from before 1.8. */
  environment?: AnnotateEnvironment | null;
  visibility: 'shared' | 'private';
  status: AnnotateStatus;
  /** Derived: true when status is "resolved" or "wont_fix". */
  resolved: boolean;
  resolvedBy: string | null;
  resolvedAt: string | null;
  assignee: AnnotateAssignee | null;
  assignedAt: string | null;
  replies: AnnotateReply[];
  createdAt: string;
  updatedAt: string;
  editedAt: string | null;
}

export interface AnnotateSyncState {
  state: 'local' | 'idle' | 'pending' | 'offline' | 'error';
  pending: number;
}

export interface FeedbackExport {
  annotate: string;
  schema: 2;
  kind: 'annotate-export';
  exportedAt: string;
  page: string;
  url: string;
  project: string;
  /** Absent when the browser details are left out. */
  exportedViewport?: { vw: number; vh: number; dpr: number };
  /** "site" when the file holds every page of the project; absent for a page export. */
  scope?: 'site';
  comments: AnnotateComment[];
}

export interface AnnotateAPI {
  readonly version: string;
  readonly config: ResolvedAnnotateConfig | null;
  init(config?: AnnotateConfig): AnnotateAPI;
  destroy(): void;
  open(): void;
  close(): void;
  toggle(): void;
  enable(): void;
  disable(): void;
  setTool(tool: 'cursor' | 'highlight' | 'rect' | 'circle' | 'pen' | 'pin'): void;
  refresh(): void;
  comments(): AnnotateComment[];
  focus(id: string): void;
  toast(message: string, options?: { kind?: 'info' | 'error' | 'success'; duration?: number }): void;
  /** Download this page's comments, or every page's with { scope: 'site' } (local mode). */
  export(options?: { scope?: 'page' | 'site' }): void;
  import(): void;
  /**
   * Local mode: sends the current page's export JSON to postUrl; rejects on failure.
   * With api: resolves once every queued change is acknowledged by the backend
   * (then also POSTs to postUrl when set).
   */
  submit(): Promise<FeedbackExport>;
  /** Moves a comment through its lifecycle. The creator and review authors may do this. */
  setStatus(id: string, status: AnnotateStatus): AnnotateComment | null;
  /** Assigns a comment to someone, or clears the assignee with null. Review authors only; the backend rejects a reviewer's change. */
  assign(id: string, assignee: AnnotateAssignee | null): AnnotateComment | null;
  /**
   * Comments as Markdown for a coding agent: each with its element's tag, text,
   * nearest heading and selector, read from the page as it is now. Without an
   * argument, this page's open comments; "" when there are none.
   */
  toMarkdown(comments?: AnnotateComment[]): string;
  /** Remote sync status; "local" when no backend is configured. */
  syncState(): AnnotateSyncState;
  /** Local mode: removes this page's comments. With api: removes only your own. */
  clear(): void;
}

declare const Annotate: AnnotateAPI;
export function init(config?: AnnotateConfig): AnnotateAPI;
export function destroy(): void;
export default Annotate;

export interface AnnotateEventMap {
  'annotate:sync': CustomEvent<AnnotateSyncState>;
  'annotate:auth': CustomEvent<{ reviewer: { id: string; name: string; role: 'reviewer' | 'author' } | null }>;
}

declare global {
  interface WindowEventMap extends AnnotateEventMap {}
  interface Window {
    Annotate?: AnnotateAPI;
    AnnotateConfig?: AnnotateConfig;
    AnnotateLocales?: Record<string, Record<string, AnnotateMessage>>;
  }
}
