// The Widget seam: one labelled column on the Board. The board shell owns layout, column heads, whole-item
// fitting, the overflow row and the detail sheet; a Widget supplies what goes in its column and its sheets.
import type { Action, Board, ProviderStatus } from '../model/board';

export interface Column {
  count: number;
  /** Colour of the count when it is not zero. */
  tone?: 'amber' | 'cyan';
  /** The heading turns amber (Needs you with items). */
  hot?: boolean;
  /** A warning above the list, e.g. a Provider that can't be read. */
  notice?: string | null;
  /** The scrolling, fitted list. Items with class "is-failed" are named in the overflow row. */
  items: HTMLElement[];
  /** Shown instead of items when there are none. */
  empty?: HTMLElement | null;
  /** Fixed blocks under the list; the list gets the room that is left. */
  blocks?: HTMLElement[];
  footer?: string | null;
}

export interface SheetView {
  tag: string;
  tone?: 'amber' | 'red' | 'cyan' | null;
  title: string;
  crumb?: string | null;
  body: Node[];
  facts: [string, string][];
  actions: HTMLElement[];
}

export interface Ui {
  now: number;
  demo: boolean;
  providers: ProviderStatus[];
  /** Opens a detail sheet owned by `widget`; push keeps the current sheet for Back. */
  open(widget: string, id: string, push?: boolean): void;
  /** A button that performs an Action, with feedback. */
  actionButton(action: Action, label: string, opts?: { primary?: boolean; done?: string }): HTMLElement;
  /** True the first time a key is rendered after the first Board (for the arrival flash). */
  isNew(key: string): boolean;
}

export interface Widget {
  id: string;
  title: string;
  description: string;
  /** CSS grid column width, e.g. "600px" or "1fr". */
  width: string;
  column(board: Board, ui: Ui): Column;
  /** The sheet for one of this Widget's ids, or null when it is no longer on the Board. */
  detail(id: string, board: Board, ui: Ui): SheetView | null;
}
