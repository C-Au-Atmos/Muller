import type { DragEvent as ReactDragEvent, MouseEvent as ReactMouseEvent } from "react";

import type { DirectoryEntry, DirectoryStatus } from "../../core/files/types";
import type { SelectionModifiers } from "../selection/selectionModel";

export type DirectoryNavigationDirection =
  | "up"
  | "down"
  | "left"
  | "right"
  | "pageUp"
  | "pageDown";

export interface DirectoryViewportHandle {
  scrollToPosition: (position: number) => void;
  focus: () => void;
  navigationTarget: (
    position: number | null,
    direction: DirectoryNavigationDirection,
  ) => number;
}

export interface DirectoryViewportProps {
  totalEntries: number;
  status: DirectoryStatus;
  selectedPositions: ReadonlySet<number>;
  focusedPosition: number | null;
  active: boolean;
  entryAt: (position: number) => DirectoryEntry | undefined;
  onNeedRange: (start: number, end: number) => void;
  onSelect: (position: number, modifiers: SelectionModifiers) => void;
  onClearSelection: () => void;
  onMarqueeStart: (modifiers: SelectionModifiers) => void;
  onMarqueeChange: (positions: ReadonlySet<number>) => void;
  onOpen: (entry: DirectoryEntry) => void;
  onActivate: () => void;
  onScrollVelocity: (velocity: number) => void;
  onContextMenu?: (
    event: ReactMouseEvent<HTMLElement>,
    entry: DirectoryEntry | null,
    position: number | null,
  ) => void;
  onFileDragStart?: (
    event: ReactDragEvent<HTMLElement>,
    entry: DirectoryEntry,
    position: number,
  ) => void;
  onFileDragEnd?: () => void;
  emptyLabel?: string;
  hoverDelayMs?: number;
}
