import type { WorkspaceMode } from "../../workspace/workspaceModel";

export type LocationGlyphKind =
  | "this-pc"
  | "recycle-bin"
  | "drive"
  | "profile"
  | "desktop"
  | "documents"
  | "downloads"
  | "pictures"
  | "music"
  | "videos"
  | "favorite"
  | "folder";

export type QuickLocationTarget =
  | { kind: "this-pc" }
  | { kind: "recycle-bin" }
  | { kind: "directory"; path: string; mode?: WorkspaceMode };

export interface QuickLocation {
  id: string;
  label: string;
  icon?: LocationGlyphKind;
  target: QuickLocationTarget;
}
