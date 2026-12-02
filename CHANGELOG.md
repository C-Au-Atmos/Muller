# Changelog

All notable changes to Muller are documented in this file.

## [0.1.6-beta.3] - 2026-12-02

- Rapid scrollbar jumps show row placeholders while directory pages load. Browsing and search retain a bounded page cache, and Album loads only its visible pane.
- Compare sends file actions to the active browser pane. Dragging files from recursive and global search uses the selected search results, including items outside the visible page.
- Browse and Space share clipboard transfers. A partial move keeps the remaining files available to retry and preserves any newer clipboard selection.
- Duplicate scans, selection and cleanup now belong to their workspace. Large selections use an index, and outdated path suggestions are discarded.
- File operations share the same native path, identity and conflict checks across workspaces.

## [0.1.6-beta.2] - 2026-12-01

- Option Wheel follows dragging directly and settles faster after repeated or reversed scrolling.
- Generic click sounds are deferred so rapid clicks reach the control before audio synthesis begins.

## [0.1.6-beta.1] - 2026-12-01

- Compact workspace navigation uses a 36 px toolbar and groups view switches together.
- File commands, filters, context menus and dialogs share compact buttons with visible keyboard focus and distinct destructive actions.
- Settings group related options, place explanations below their labels and adapt to narrower windows.

## [0.1.5] - 2026-11-03

The stable 0.1.5 release includes the beta.1–beta.8 Space, native NTFS indexing,
Recycle Bin and performance work, plus these final beta.9 corrections
(BUG-0.1.5-006/007/008, REQ-0.1.5-012/013):

- Preserve each open tab's comparison paths, running task, results, selection
  and filter when switching tools, settings or tabs. Closing a tab releases its
  task and session; hidden comparisons cannot handle another workspace's input.
- Filter complete folder reports by all differences, content/type differences,
  added (right only), deleted (left only), modification-time mismatch, same or
  errors. Counts, paging and difference navigation share the filtered order;
  changing filters does not rescan the directories.
- Invalidate related Space history after successful file operations, including
  partial success, so returning to a parent measures updated totals and contents.
  Explicit refresh also invalidates related history after external changes.
- Bound comparison page caches to eight pages per result type and retain Space
  history's existing path/node budgets and stale-task rejection.
- Keep pinned preview resizing active across periodic status updates, including
  a held pointer drag through a parent render.
- Publish Windows installer, portable executable and SHA-256 checksums as a
  stable GitHub release; preserve earlier beta downloads and data compatibility.

Verified 155 frontend tests, 206 Rust tests (2 opt-in tests ignored), all 140
Edge scenarios, lint, production build, Rust formatting and clippy.

Known verification boundaries: real hardware IME and installed-build Windows
login/upgrade/uninstall/logoff flows remain manual checks. Native Recycle Bin
conflict dialogs are not automated; these limits do not change file guards.

## [0.1.5-beta.8] - 2026-09-21

BUG-0.1.5-004/005 and REQ-0.1.5-011 fix recycling from Space, add a system
Recycle Bin workspace, and reduce native index and navigation memory.

- Carry measured modification times into recycle guards; compare directory
  kind/time without mistaking recursive bytes for directory metadata length.
  Real external changes still block the operation with a refresh/retry message.
- Browse the current user's Windows Recycle Bin, search/sort/page/select items,
  restore selected/all items and confirm permanent deletion or emptying. Shell
  identities are revalidated and partial failures/cancellation remain visible.
- Stream index snapshots without cloning the whole graph and store folded
  filenames only when needed. A five-volume, 2.14-million-record comparison
  reduced post-save private memory from 571 to 373 MiB and peak working set from
  906 to 450 MiB; version 1 snapshots and USN correctness remain compatible.
- Keep the current layer and two preview layers in Space display data while
  fully measuring deeper files. Bound navigation history, release old scan
  callbacks and trees, and validate new roots on the background worker.
- Verified 152 frontend tests, 199 Rust tests and 130 Edge cases, lint, production
  build, Rust formatting and clippy. Six 20,000-entry navigations responded to
  three-level address jumps in 18-47 ms in the controlled Edge fixture.

## [0.1.5-beta.7] - 2026-09-19

REQ-0.1.5-008/009/010 improve the Space cleanup workflow and save the native
NTFS index between portable sessions.

- Keep context menus inside the map with independent scrolling and resize
  constraints. Share copy/cut/paste, recycle, rename, select-all and refresh
  commands with Browse; expose operation failures and reuse Properties.
- Show read-only two-level thumbnails inside the largest 1/2/3 folder blocks.
  Preferences persist, layouts are cached, and large child sets use bounded top-k.
- Save versioned MFT/USN snapshots under the portable directory, with per-user
  fallback. Restore once at startup after enabling; stopping disables resume.
  The helper uses the ordinary GUI token for all cache writes.
- Validate saved space measurements with bounded NTFS subtree stamps. Cached
  previews accelerate repeat visits while a full ordinary scan verifies sizes;
  cold scanning and final traversal counts are unchanged.
- Verified 140 frontend tests, 184 Rust tests and 121 Edge cases, plus lint,
  production build, Rust formatting and clippy. A real NTFS probe also verified
  snapshot reload and offline USN changes; the admin-only unit test stays ignored.

## [0.1.5-beta.6] - 2026-09-19

BUG-0.1.5-003 fixes the smaller-items detail list in Space Sniffer.

- Reserve space for the selected row marker so the first character stays visible;
  keep the size column readable with a stable right inset and non-wrapping values.
- A member click emits one selection sound. The shared pointer sound skips controls
  that emit their own semantic event, while keyboard and canvas selection sounds remain.
- Add a keyboard accessible “Back to smaller items” action that closes preview,
  restores the aggregate selection and keeps the current directory and scan intact.
- Verified 130 frontend tests, 166 Rust tests (one administrator-only NTFS test
  ignored), 112 Edge tests, lint, production build, Rust fmt and clippy.

## [0.1.5-beta.5] - 2026-09-17

BUG-0.1.5-002 fixes numeric filename ordering: `1, 2, 10` now follows
numeric order in directory views, search sessions and address completion.

- Compare digit runs without integer parsing, overflow, per-comparison allocation
  or filesystem reads. Embedded numbers and long numeric identifiers are supported.
- Preserve folders first, case-folded text ordering and metadata sort priorities.
  Equivalent numbers compare their suffixes before leading-zero tie breaks.
- Sort complete sessions before paging and completion candidates before truncation;
  same-name search results have a deterministic path tie break.
- Verified 130 frontend tests, 166 Rust tests and all 109 Edge cases, plus lint,
  production build, Rust formatting and clippy. One administrator-only NTFS test
  remains ignored; the native indexing engine is unchanged.

## [0.1.5-beta.4] - 2026-09-14

REQ-0.1.5-006/007 unify Space navigation with the top address bar and add
selection previews while keeping complete album columns beside a pinned preview.

- Backspace opens the actual parent directory; Alt+Left/Right traverse history.
  Top buttons, breadcrumbs, typed paths and sidebar navigation share that state.
  Cancelled address drafts restore the current path, and rapid navigation keeps focus.
- Space offers a Preview button and Space toggle for selected files and folders.
  Focused smaller items preview their own content; stale requests cannot replace a new selection.
- Shared previews use a dark content stage, compact file identity and collapsed properties.
  Readers and media are replaced on selection changes; existing format support is preserved.
- Pinned album previews stay in the grid. Available image width is divided into
  complete equal-width columns when the preview or window is resized.
- Includes the beta.3 follow-ups for Space context actions, smaller-item selection,
  resizable details, recycle cleanup and white Target Cursor corners limited to blocks.
- Verified 130 frontend tests and all 109 Edge cases, plus lint, production build
  and Rust formatting/tests/clippy. One administrator-only NTFS test remains ignored;
  the unchanged native index was not probed again in this UI release.

## [0.1.5-beta.3] - 2026-09-13

REQ-0.1.5-005 adds keyboard navigation and interaction polish to the Platinum
space view.

- Arrow keys select the nearest visible block; Enter opens folders and Escape returns.
- Optional Target Cursor effect can lock onto controls and the current Canvas block.
- Space blocks use richer deep-black, low-saturation graphite, blue-black, smoke-purple and warm-black tones.
- Right-click offers open/enter, locate in browser and copy path for the selected item.
- Choosing a folder from the left rail while in Space mode keeps the Space view active.
- Verified lint, 103 frontend tests, production build and the full Edge E2E suite.

## [0.1.5-beta.2] - 2026-09-13

BUG-0.1.5-001 corrects the space map's thin, hard-to-click rectangles and the
missing updates during scanning.

- Uses squarified byte-proportional rectangles, aggregating small entries into
  an accessible list. Individual blocks meet a 28px short edge and 1600px² area
  threshold; an aggregate keeps its true area even when it is subpixel.
- Restores Platinum gradients, fine white seams, orthogonal light accents and
  selection corners. Folder contents become interactive tiles after opening.
- Streams discovered directories and growing totals through coalesced immutable
  snapshots, animates current geometry, and retains the last result on stop.
- Keeps drill-down history and scan sessions isolated; respects reduced motion
  and preserves distinct names in Windows case-sensitive directories.
- Verified 102 frontend, 153 Rust and 96 Edge tests, with focused regressions for
  live Canvas changes, cancellation, small-item access and folder navigation.

The beta.1 native MFT/USN filename index remains available. Directory space is
still measured separately; fast scans finish immediately without artificial delay.

## [0.1.5-beta.1] - 2026-09-13

Windows test build for REQ-0.1.5-002/004: Platinum Space Sniffer view and native
NTFS filename indexing. Enable "NTFS fast index" in the address bar to launch
the isolated indexer through UAC; the desktop GUI keeps normal privileges.

- Enumerates MFT records with FSCTL_ENUM_USN_DATA, then replays USN changes for
  creates, deletes, file renames and parent-directory renames. Invalid journal
  checkpoints trigger a rebuild or an explicit fallback state.
- Uses a local, user-restricted named pipe with process identity checks; the
  helper only reads filesystem metadata and exits with its parent process.
- Browse, Home and Compare searches share the native provider, bounded query
  snapshots and paged metadata loading. Missing coverage falls back to the
  portable walker. Portable snapshots are cached in memory for queries.
- Includes the existing Canvas space map with selection, folder drill-down,
  breadcrumbs, interface sounds and linear weighted-strip layout.
- Space scans now emit file tiles in addition to folder totals; intermediate
  breadcrumbs restore the correct directory and keep Escape navigation working.
- Verified 148 Rust tests, 86 frontend tests and 93 Edge E2E tests, plus a real
  NTFS helper probe covering initial enumeration and USN lifecycle changes.

Beta limits: the native index lives in memory and rebuilds on activation;
additional hard-link names are not fully enumerated. USN must already be
enabled. Filename indexing does not compute recursive directory byte totals;
the space view continues to scan logical sizes separately. Name queries scan
cached names; this build does not claim parity with every Everything feature.

## [0.1.4] - 2026-09-03

Keyword-based file organization and Windows-style directory navigation release.

### Added

- New folders can optionally collect matching files from the current directory
  tree using a user-provided keyword.
- Existing directories expose a custom organization action from their context
  menu.
- The latest successful organization operation can be undone with `Ctrl+Z`,
  while conflicts and failed items remain protected and visible.
- `Alt+Left Arrow` and `Alt+Right Arrow` navigate backward and forward in the
  active Browse or Compare pane.

### Changed

- Organization scans match file names recursively without case sensitivity,
  exclude the destination directory tree, skip directories, and use keep-both
  conflict handling without overwriting existing files.
- Organization progress reports successful, skipped, and failed items while
  continuing independent file operations.

### Verification

- Windows 11 10.0.26200 x64 actual-device verification passed for new-folder
  organization, context-menu organization, recursive matching, Chinese names,
  mixed case, nested directories, conflicts, `Ctrl+Z`, and navigation in single,
  dual-pane, and Compare workspaces.
- Frontend tests: 76 passed; Rust workspace tests: 125 passed; Edge E2E tests:
  87 passed, including 4 targeted V0.1.4 scenarios.

## [0.1.3] - 2026-08-25

Windows lifecycle, diagnostics, and IME reliability release.

### Added

- Settings can now choose whether closing the main window hides Muller to the
  system tray or quits; the choice is persisted and hiding remains the default.
- Optional per-user Windows sign-in startup launches Muller hidden, reflects
  the actual Windows registration, refreshes stale executable paths, and cleans
  up Muller-created entries during NSIS uninstall.
- Single-instance startup coordination restores the existing main window for a
  repeated manual launch instead of opening a duplicate instance.
- Persistent local diagnostics use `INFO` by default, offer an opt-in `DEBUG`
  setting and log-folder shortcut, and rotate `muller.log` at 5 MiB while
  retaining at most four archives (about 25 MiB total).

### Changed

- Restoring default settings now also selects hide-to-tray, disables Windows
  sign-in startup, and disables detailed debug logging.

### Fixed

- Browse search now keeps IME pre-edit text local, ignores composition and
  WebView2 key-code `229` candidate keys, and submits final text only once across
  current-folder, recursive, all-drive, dual-pane, and shared search fields.
  This addresses the reported Microsoft Pinyin query flood and WeChat Input
  blocked-input event path.
- Window restoration now requests Windows attention when foreground-activation
  restrictions prevent a normal focus handoff.

### Privacy

- Diagnostic logs stay on the local device and are never uploaded. Muller's
  first-party diagnostic events use runtime allowlists that exclude search
  text, IME data, paths, file names and contents, clipboard data, and raw
  process arguments or working directories.

### Upgrade notes

- Upgrading from 0.1.2 requires no manual data migration; existing workspace,
  theme, and interface preferences remain compatible. The previous default
  close behavior (hide to tray) is unchanged, while sign-in startup and detailed
  debug logging start disabled.
- Normal `INFO` diagnostics are written after upgrade even when detailed debug
  logging is off. Use Settings > Diagnostics to change the level or open the
  local log folder. `MULLER_LOG=debug|trace` can override the level for one run.
- If an enabled startup registration points to an older or moved executable,
  launch 0.1.3 once to refresh it to the current path. Portable builds have no
  NSIS uninstall hook, so disable sign-in startup before deleting the executable.

### Known limits

- Installed-build validation with real Microsoft Pinyin and WeChat Input remains
  pending; Edge composition-event automation is not a substitute for that test.
- Windows installed-build checks remain pending for login/upgrade/uninstall,
  true multi-process and foreground restrictions, log creation/restart/rotation
  and unwritable-directory fallback, and close/logoff/shutdown behavior.

## [0.1.2] - 2026-08-09

Workspace and preview refinement release.

### Added

- Resizable navigation sidebar with persisted width and dedicated glyphs for
  Windows known folders, drives, favorites, and This PC.
- Full Browse-style navigation, search, preview, context menus, and file
  operations inside the Compare workspace.
- HDR image decoding and a user preference for workspace glass effects.

### Changed

- Improved marquee selection, preview behavior, range-control animation, and
  flow-border rendering under active desktop workloads.
- Expanded directory search and Compare workflows to work consistently across
  both panes.

### Fixed

- Rounded window corners are now transparent instead of exposing the obsolete
  black WebView/window background; maximized windows correctly use square
  corners.

## [0.1.1] - 2026-08-08

First public preview hotfix.

### Fixed

- Fresh installations now open the current Windows user profile instead of the
  build machine's `D:\\Muller` path. If known folders are unavailable, Muller
  falls back to a local drive and then the virtual This PC workspace.
- Fresh installations and preference resets now start with Muller Monochrome
  Platinum. Existing saved theme choices remain unchanged.
- The native window and HTML startup surfaces now use the Platinum canvas color
  to prevent an obsolete dark-purple flash before the interface is ready.

## [0.1.0] - 2026-08-08

First public Windows preview.

### Added

- Native paged Browse, Compare, Duplicate, Album, Home, and Settings workflows.
- Explorer-style file operations, context menus, drag/drop, global and scoped
  search, split panes, tabs, breadcrumbs, and Windows Shell visuals.
- Text, binary, developer-source, RAW, GIF, media, and PPTX-cover previews.
- Safe duplicate review, Recycle Bin operations, ZIP creation/extraction, and
  guarded file merge/write workflows.
- Dark, light, Muller Monochrome Platinum, and importable JSON themes.
- Optional theme-aware frosted-glass surfaces and macOS-inspired capsule range
  controls.
- Simplified Chinese and English interfaces, interface audio, keyboard
  navigation, and persistent workspace preferences.

### Known limits

- The Windows binaries are not code-signed and may trigger SmartScreen.
- Physical 100-200% DPI, multi-monitor, 144Hz, slow-storage, UNC, OneDrive, and
  extended real-media testing remains open.
- Stage 8's optional privileged MFT/USN index service is not included; global
  search uses the existing traversal index with fallback behavior.
