import {
  Download,
  FileText,
  Folder,
  HardDrive,
  House,
  Images,
  Monitor,
  Music2,
  Star,
  Trash2,
  Video,
  type LucideIcon,
} from "lucide-react";

import type { LocationGlyphKind } from "./quickLocation";

const LOCATION_GLYPHS: Record<LocationGlyphKind, LucideIcon> = {
  "this-pc": Monitor,
  "recycle-bin": Trash2,
  drive: HardDrive,
  profile: House,
  desktop: Monitor,
  documents: FileText,
  downloads: Download,
  pictures: Images,
  music: Music2,
  videos: Video,
  favorite: Star,
  folder: Folder,
};

export function LocationGlyph({ kind, size = 15 }: { kind: LocationGlyphKind; size?: number }) {
  const Icon = LOCATION_GLYPHS[kind];
  return <Icon className={`location-glyph is-${kind}`} size={size} aria-hidden="true" />;
}
