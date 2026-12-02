import { usePreviewPinned } from "./features/preview/usePreviewPinned";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Command,
  CopyCheck,
  Columns2,
  FolderOpen,
  FolderSearch,
  FolderTree,
  Globe2,
  Maximize2,
  Minus,
  Minimize2,
  Pin,
  PinOff,
  PanelTopClose,
  PanelTopOpen,
  Search,
  Settings as SettingsIcon,
  Trash2,
  X,
} from "lucide-react";
import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  useCallback,
  useEffect,
  lazy,
  useMemo,
  useRef,
  useState,
  Suspense,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from "react";

import { resolveAppCommand } from "./commands/appCommands";
import {
  CommandPalette,
  type CommandPaletteItem,
} from "./features/command/CommandPalette";
import { SuccessBurst } from "./features/feedback/SuccessBurst";
import { TargetCursor } from "./features/feedback/TargetCursor";
import { useInterfaceAudio } from "./features/feedback/useInterfaceAudio";
import {
  CompareWorkspace,
  type CompareNavigationState,
  type CompareWorkspaceHandle,
} from "./features/compare/CompareWorkspace";
import { DedupWorkspace, type DedupSummary, type DedupWorkspaceHandle } from "./features/dedup/DedupWorkspace";
import { ALBUM_IMAGE_EXTENSIONS } from "./core/files/imageFormats";
import {
  BrowseWorkspace,
  type BrowseNavigationState,
  type BrowseComparisonRequest,
  type BrowseWorkspaceHandle,
} from "./features/explorer/BrowseWorkspace";
import { ImeAwareSearchInput } from "./ui/files/ImeAwareSearchInput";
import { NativeIndexerControl } from "./features/explorer/NativeIndexerControl";
import { listDirectoryExtensions, warmGlobalSearchIndex, type DirectoryExtensionCount } from "./core/files/directoryClient";
import { openNativePath } from "./core/files/fileOperationsClient";
import { displayPath, isDriveRoot } from "./core/files/pathDisplay";
import { ThisPcWorkspace } from "./features/explorer/ThisPcWorkspace";
import type { DirectoryEntry, DirectoryQueryFilter, DirectorySearchMode, FileClipboardState } from "./core/files/types";
import { WorkspaceFilterMenu } from "./features/filter/WorkspaceFilterMenu";
import type { SpaceNavigationState, SpaceSnifferHandle } from "./features/space/types";
import {
  FlowBorder,
  type FlowBorderHandle,
} from "./features/flow-border/FlowBorder";
import type {
  FlowBorderStats,
  FlowVisualState,
} from "./features/flow-border/protocol";
import { LocationRail } from "./features/shell/LocationRail";
import type { QuickLocation } from "./features/shell/quickLocation";
import { ExplorerAddressBar } from "./features/shell/ExplorerAddressBar";
import {
  getShellLocations,
  listLogicalDrives,
  type LogicalDrive,
  type ShellLocation,
} from "./features/shell/windowsNavigationClient";
import { ToolRibbon } from "./features/shell/ToolRibbon";
import { WorkspaceTabs } from "./features/shell/WorkspaceTabs";
import { usePreferences } from "./preferences/usePreferences";
import { I18nProvider, useI18n, type TranslationKey } from "./i18n/i18n";
import { GradientText } from "./ui/react-bits/GradientText/GradientText";
import { SpecularButton } from "./ui/react-bits/SpecularButton/SpecularButton";
import {
  createWorkspaceTab,
  dateFilterBoundary,
  type DirectoryPresentation,
  type WorkspaceMode,
} from "./workspace/workspaceModel";
import { useWorkspaceState } from "./workspace/useWorkspaceState";

const INITIAL_STATS: FlowBorderStats = {
  renderer: "webgl2-worker",
  fps: 0,
  frameTimeMs: 0,
  messagesPerSecond: 0,
  drawCallsPerFrame: 4,
};
const DEFAULT_SIDEBAR_WIDTH = 210;
const MIN_SIDEBAR_WIDTH = 160;
const MAX_SIDEBAR_WIDTH = 360;
const SIDEBAR_WIDTH_STORAGE_KEY = "muller:sidebar-width";

function clampSidebarWidth(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_SIDEBAR_WIDTH;
  return Math.min(MAX_SIDEBAR_WIDTH, Math.max(MIN_SIDEBAR_WIDTH, Math.round(value)));
}

const SHELL_LOCATION_PRESENTATION: Partial<Record<string, {
  label: TranslationKey;
  icon: NonNullable<QuickLocation["icon"]>;
}>> = {
  profile: { label: "knownFolderProfile", icon: "profile" },
  desktop: { label: "knownFolderDesktop", icon: "desktop" },
  documents: { label: "knownFolderDocuments", icon: "documents" },
  downloads: { label: "knownFolderDownloads", icon: "downloads" },
  pictures: { label: "knownFolderPictures", icon: "pictures" },
  music: { label: "knownFolderMusic", icon: "music" },
  videos: { label: "knownFolderVideos", icon: "videos" },
};

const SpaceWorkspace = lazy(() => import("./features/space/SpaceWorkspace").then((module) => ({ default: module.SpaceWorkspace })));
const RecycleBinWorkspace = lazy(() => import("./features/recycle-bin/RecycleBinWorkspace").then((module) => ({ default: module.RecycleBinWorkspace })));
const HomeDashboard = lazy(() => import("./features/home/HomeDashboard").then((module) => ({ default: module.HomeDashboard })));
const SettingsPage = lazy(() => import("./features/settings/SettingsPage").then((module) => ({ default: module.SettingsPage })));

const ColorBendsBackground = lazy(async () => {
  const module = await import("./visual/ColorBendsBackground");
  return { default: module.ColorBendsBackground };
});

function isNetworkHostRoot(path: string): boolean {
  return /^\\\\[^\\/]+[\\/]?$/.test(displayPath(path));
}

interface AppProps {
  initialPath: string;
}

export function App({ initialPath }: AppProps) {
  const [previewPinned, updatePreviewPinned] = usePreviewPinned();
  const { state: workspaceState, activeTab, dispatch: dispatchWorkspace } =
    useWorkspaceState(initialPath);
  const updatePreviewWidth = useCallback((value: number) => {
    dispatchWorkspace({ type: "set-preview-width", value });
  }, [dispatchWorkspace]);
  const { preferences, updatePreferences, resetPreferences } = usePreferences();
  const { t, formatNumber } = useI18n(preferences.locale);
  const [systemRoute, setSystemRoute] = useState<"workspace" | "home" | "settings">("workspace");
  const [filterOpen, setFilterOpen] = useState(false);
  const [ribbonCollapsed, setRibbonCollapsed] = useState(() => {
    try {
      return window.localStorage.getItem("muller:workspace-tools-collapsed") === "true";
    } catch {
      return false;
    }
  });
  const [fileActionsCollapsed, setFileActionsCollapsed] = useState(() => {
    try {
      return window.localStorage.getItem("muller:file-actions-collapsed") === "true";
    } catch {
      return false;
    }
  });
  const [sidebarWidth, setSidebarWidth] = useState(() => {
    try {
      const storedWidth = window.localStorage.getItem(SIDEBAR_WIDTH_STORAGE_KEY);
      return storedWidth === null ? DEFAULT_SIDEBAR_WIDTH : clampSidebarWidth(Number(storedWidth));
    } catch {
      return DEFAULT_SIDEBAR_WIDTH;
    }
  });
  const [fileClipboard, setFileClipboard] = useState<FileClipboardState | null>(null);
  const activeTool = activeTab.mode;
  const explorerTool = activeTool === "browse" || activeTool === "album" || activeTool === "space";
  const activePage = systemRoute === "workspace" ? activeTool : systemRoute;
  const flowRef = useRef<FlowBorderHandle>(null);
  const browseRef = useRef<BrowseWorkspaceHandle>(null);
  const directorySearchRef = useRef<HTMLInputElement>(null);
  const searchModeMenuRef = useRef<HTMLDivElement>(null);
  const [hasOpenedDedup, setHasOpenedDedup] = useState(false);
  useEffect(() => {
    if (activePage === "duplicates") setHasOpenedDedup(true);
  }, [activePage]);
  const dedupRef = useRef<DedupWorkspaceHandle>(null);
  const [dedupSummary, setDedupSummary] = useState<DedupSummary>({
    active: false, status: "statusReady", locations: initialPath, selection: "0 / 0",
  });
  const scanActive = dedupSummary.active;
  const compareRef = useRef<CompareWorkspaceHandle>(null);
  const [compareOwners, setCompareOwners] = useState<Record<string, string>>({});
  useEffect(() => {
    setCompareOwners((current) => {
      const next = Object.fromEntries(Object.entries(current).filter(([id]) => workspaceState.tabs.some((tab) => tab.id === id)));
      if (activeTool === "compare" && !(activeTab.id in next)) next[activeTab.id] = activeTab.path;
      return Object.keys(next).length === Object.keys(current).length
        && Object.keys(next).every((id) => next[id] === current[id]) ? current : next;
    });
  }, [activeTab.id, activeTab.path, activeTool, workspaceState.tabs]);
  const pendingVelocity = useRef<number | null>(null);
  const velocityFrame = useRef<number | null>(null);
  const sidebarWidthRef = useRef(sidebarWidth);
  const sidebarResizeRef = useRef<{
    pointerId: number;
    startX: number;
    startWidth: number;
  } | null>(null);
  const [searchModeMenuOpen, setSearchModeMenuOpen] = useState(false);
  const [shellLocations, setShellLocations] = useState<ShellLocation[]>([]);
  const [logicalDrives, setLogicalDrives] = useState<LogicalDrive[]>([]);
  const [extensionOptions, setExtensionOptions] = useState<DirectoryExtensionCount[]>([]);
  const [spaceNavigation, setSpaceNavigation] = useState<SpaceNavigationState>({ path: initialPath, canBack: false, canForward: false, canUp: false });
  const [spaceAddress, setSpaceAddress] = useState(initialPath);
  const spaceRef = useRef<SpaceSnifferHandle>(null);
  const [spaceScanError, setSpaceScanError] = useState<string | null>(null);
  const [extensionsLoading, setExtensionsLoading] = useState(false);
  const [compareNavigation, setCompareNavigation] = useState<CompareNavigationState>({
    activePane: "left",
    path: initialPath,
    split: true,
    canBack: false,
    canForward: false,
    canUp: false,
    searchQuery: "",
    searchMode: "current",
    searchResultCount: 0,
    totalEntries: 0,
    searchBoth: false,
    canSearchBoth: true,
    editing: false,
  });
  const [compareAddress, setCompareAddress] = useState(initialPath);
  const [compareLaunchRequest, setCompareLaunchRequest] = useState<(BrowseComparisonRequest & { token: number }) | null>(null);
  const [browseNavigation, setBrowseNavigation] = useState<BrowseNavigationState>({
    activePane: "left",
    path: initialPath,
    leftPath: initialPath,
    rightPath: initialPath,
    split: true,
    canBack: false,
    canForward: false,
    canUp: false,
    selectedName: null,
    searchQuery: "",
    searchMode: "current",
    searchResultCount: 0,
    totalEntries: 0,
    searchBoth: false,
    canSearchBoth: false,
    canUndo: false,
  });
  const [browseAddress, setBrowseAddress] = useState(initialPath);
  const [depth, setDepth] = useState(3);
  const [stats, setStats] = useState(INITIAL_STATS);
  const [workerError, setWorkerError] = useState<string | null>(null);
  const [commandOpen, setCommandOpen] = useState(false);
  const [windowMaximized, setWindowMaximized] = useState(false);
  const [successToken, setSuccessToken] = useState(0);
  const [successMessage, setSuccessMessage] = useState("");
  const { enabled: soundEnabled, play } = useInterfaceAudio({
    enabled: preferences.audioEnabled && preferences.audioVolume > 0,
    volume: preferences.audioVolume,
  });

  useEffect(() => {
    if (!isTauri()) return;
    let mounted = true;
    const syncWindowState = () => {
      void getCurrentWindow().isMaximized()
        .then((maximized) => {
          if (mounted) setWindowMaximized(maximized);
        })
        .catch(() => undefined);
    };
    syncWindowState();
    window.addEventListener("resize", syncWindowState);
    return () => {
      mounted = false;
      window.removeEventListener("resize", syncWindowState);
    };
  }, []);

  const explorerMode = systemRoute === "workspace" && (activeTool === "browse" || activeTool === "album");
  const isThisPc = activeTab.virtualLocation === "this-pc";
  const addressMode = explorerMode || (systemRoute === "workspace" && activeTool === "compare");
  const spaceMode = systemRoute === "workspace" && activeTool === "space";
  const locationMode = addressMode || spaceMode;
  const filterCount = activeTab.filter.extensions.length + (activeTab.filter.date ? 1 : 0);
  const directoryFilter = useMemo<DirectoryQueryFilter>(() => {
    const date = activeTab.filter.date;
    const boundary = date ? dateFilterBoundary(date) : null;
    const albumExtensions: string[] = [...ALBUM_IMAGE_EXTENSIONS];
    const requestedExtensions = activeTab.filter.extensions;
    const extensions = activeTool === "album"
      ? (requestedExtensions.length > 0
          ? requestedExtensions.filter((extension) => albumExtensions.includes(extension))
          : albumExtensions)
      : requestedExtensions;
    return {
      extensions,
      modifiedBeforeUnixMs: date?.mode === "before" ? boundary : null,
      modifiedAfterUnixMs: date?.mode === "after" ? boundary : null,
      filesOnly: activeTool === "album" || requestedExtensions.length > 0 || date !== null,
      sortBy: "name",
      sortDirection: "ascending",
    };
  }, [activeTab.filter, activeTool]);

  const handleStats = useCallback((next: FlowBorderStats) => {
    setStats(next);
  }, []);

  const handleWorkerError = useCallback((message: string) => {
    setWorkerError(message);
  }, []);

  const handleCompareNavigation = useCallback((next: CompareNavigationState) => {
    setCompareNavigation(next);
    setCompareAddress(next.path);
    dispatchWorkspace({
      type: "update-active",
      patch: { path: next.path, title: next.path, split: next.split, activePane: next.activePane },
    });
  }, [dispatchWorkspace]);

  const handleBrowseNavigation = useCallback((next: BrowseNavigationState) => {
    setBrowseNavigation(next);
    setBrowseAddress(next.path);
    dispatchWorkspace({
      type: "update-active",
      patch: { path: next.path, title: next.path, virtualLocation: null, split: next.split, activePane: next.activePane },
    });
  }, [dispatchWorkspace]);

  const handleSpaceNavigation = useCallback((next: SpaceNavigationState) => {
    setSpaceNavigation(next);
    setSpaceAddress(next.path);
    dispatchWorkspace({ type: "update-active", patch: { path: next.path, title: next.path, virtualLocation: null } });
  }, [dispatchWorkspace]);

  const activateTool = useCallback((tool: WorkspaceMode) => {
    setSystemRoute("workspace");
    const presentation: DirectoryPresentation = tool === "album"
      ? "album"
      : activeTab.presentation === "album"
        ? "list"
        : activeTab.presentation;
    dispatchWorkspace({ type: "update-active", patch: {
      mode: tool, presentation,
      virtualLocation: tool === "recycle-bin" ? "recycle-bin"
        : activeTab.virtualLocation === "recycle-bin" ? (activeTab.path.trim() ? null : "this-pc")
        : activeTab.virtualLocation,
    } });
  }, [activeTab.path, activeTab.presentation, activeTab.virtualLocation, dispatchWorkspace]);

  const launchBrowseComparison = useCallback((request: BrowseComparisonRequest) => {
    setCompareLaunchRequest({ ...request, token: Date.now() });
    setSystemRoute("workspace");
    dispatchWorkspace({ type: "update-active", patch: { mode: "compare", presentation: "list" } });
  }, [dispatchWorkspace]);

  const openThisPcHome = useCallback(() => {
    setSystemRoute("workspace");
    setFilterOpen(false);
    dispatchWorkspace({
      type: "update-active",
      patch: { mode: activeTool === "space" ? "space" : "browse", title: t("thisPc"), virtualLocation: "this-pc" },
    });
  }, [activeTool, dispatchWorkspace, t]);

  const openMullerHome = useCallback(() => {
    setSystemRoute("home");
    setFilterOpen(false);
  }, []);

  const updateRibbonCollapsed = useCallback((collapsed: boolean) => {
    setRibbonCollapsed(collapsed);
    try {
      window.localStorage.setItem("muller:workspace-tools-collapsed", String(collapsed));
    } catch {
      // The layout remains usable when persistence is unavailable.
    }
  }, []);

  const updateFileActionsCollapsed = useCallback((collapsed: boolean) => {
    setFileActionsCollapsed(collapsed);
    try {
      window.localStorage.setItem("muller:file-actions-collapsed", String(collapsed));
    } catch {
      // The layout remains usable when persistence is unavailable.
    }
  }, []);

  useEffect(() => {
    const focusSearch = () => {
      directorySearchRef.current?.focus();
      directorySearchRef.current?.select();
    };
    window.addEventListener("muller:focus-directory-search", focusSearch);
    return () => window.removeEventListener("muller:focus-directory-search", focusSearch);
  }, []);

  useEffect(() => {
    if (!searchModeMenuOpen) return;
    const close = (event: PointerEvent) => {
      if (!searchModeMenuRef.current?.contains(event.target as Node)) setSearchModeMenuOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSearchModeMenuOpen(false);
    };
    window.addEventListener("pointerdown", close);
    window.addEventListener("keydown", escape);
    return () => {
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("keydown", escape);
    };
  }, [searchModeMenuOpen]);

  const sendScrollVelocity = useCallback((velocity: number) => {
    pendingVelocity.current = velocity;
    if (velocityFrame.current !== null) return;

    velocityFrame.current = window.requestAnimationFrame(() => {
      if (pendingVelocity.current !== null) {
        flowRef.current?.scroll(pendingVelocity.current);
      }
      pendingVelocity.current = null;
      velocityFrame.current = null;
    });
  }, []);

  const handleSuccess = useCallback(
    (message: string) => {
      setSuccessMessage(message);
      setSuccessToken((current) => current + 1);
      play("success");
    },
    [play],
  );

  const openHomeSearchResult = useCallback((entry: DirectoryEntry) => {
    if (entry.kind === "directory") {
      activateTool("browse");
      window.requestAnimationFrame(() => browseRef.current?.navigateActive(entry.path));
      return;
    }
    if (entry.kind === "file") {
      void openNativePath(entry.path).catch((error) => {
        play("warning");
        console.error("Unable to open global search result", error);
      });
    }
  }, [activateTool, play]);

  const updateScanVisual = useCallback((state: FlowVisualState) => flowRef.current?.setState(state), []);
  const playDedupNavigation = useCallback(() => play("navigate"), [play]);

  const navigate = useCallback((direction: "enter" | "back") => {
    const nextDepth = direction === "enter" ? depth + 1 : Math.max(0, depth - 1);
    setDepth(nextDepth);
    flowRef.current?.navigate(direction, nextDepth);
  }, [depth]);

  useEffect(() => {
    const handleKeyboard = (event: KeyboardEvent) => {
      const command = resolveAppCommand(event);
      if (!command) return;
      const target = event.target;
      if (
        (command === "goBack" || command === "goForward") &&
        target instanceof HTMLElement &&
        target.closest(".workspace-tab")
      ) {
        return;
      }
      if (
        target instanceof HTMLElement &&
        target.closest('[role="dialog"], [role="menu"]')
      ) {
        return;
      }
      if (command === "openCommandPalette") {
        event.preventDefault();
        setCommandOpen(true);
        return;
      }
      if (command === "openSettings") {
        event.preventDefault();
        setSystemRoute("settings");
        setFilterOpen(false);
        return;
      }
      if (command === "newTab") {
        event.preventDefault();
        dispatchWorkspace({
          type: "add-tab",
          tab: createWorkspaceTab(`workspace-${crypto.randomUUID()}`, activeTab.path, "browse"),
        });
        setSystemRoute("workspace");
        return;
      }
      if (systemRoute !== "workspace" && !["openBrowse", "openDuplicates", "openCompare"].includes(command)) return;
      if (command === "editAddress" && locationMode && !isThisPc) {
        event.preventDefault();
        window.dispatchEvent(new Event("muller:edit-address"));
        return;
      }
      const isEditing =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        (target instanceof HTMLElement && target.isContentEditable);
      const mullerFindFromInput =
        command === "findInDirectory" &&
        !(target instanceof HTMLElement && target.closest(".cm-editor"));
      if (
        command === "cancelScan" &&
        target instanceof HTMLElement &&
        target.closest(".directory-search-bar")
      ) {
        return;
      }
      if (
        isEditing &&
        !(command === "cancelScan" && scanActive) &&
        !mullerFindFromInput
      ) {
        return;
      }
      if (
        target instanceof HTMLElement &&
        target.closest('[role="separator"]') &&
        ["moveNext", "movePrevious", "moveLeft", "moveRight"].includes(command)
      ) return;
      if (
        target instanceof HTMLElement && target.closest(".preview-panel") &&
        ["togglePreview", "moveNext", "movePrevious", "moveLeft", "moveRight", "movePageNext", "movePagePrevious", "openSelection", "cancelScan"].includes(command)
      ) return;
      if (activeTool === "space" && systemRoute === "workspace") {
        if (command === "goUp" || command === "goBack" || command === "goForward") {
          if (event.metaKey || event.shiftKey) return;
          event.preventDefault();
          if (command === "goUp") spaceRef.current?.up();
          else if (command === "goBack") spaceRef.current?.back();
          else spaceRef.current?.forward();
          return;
        }
        if (command === "togglePreview") {
          if (target instanceof HTMLElement && target.closest("button, a, select, [role=button]")) return;
          event.preventDefault(); spaceRef.current?.togglePreview(); return;
        }
        // The map and details controls own file commands as well as selection.
        if (["copySelection", "cutSelection", "paste", "renameSelection", "recycleSelection", "refresh", "selectAll"].includes(command)) return;
        // The map and details controls own ordinary selection keys.
        if (["moveNext", "movePrevious", "moveLeft", "moveRight", "openSelection"].includes(command)) return;
      }
      // The Recycle Bin owns selection, search and file commands, including dialogs.
      if (activeTool === "recycle-bin" && systemRoute === "workspace" && [
        "moveNext", "movePrevious", "moveLeft", "moveRight", "movePageNext", "movePagePrevious",
        "openSelection", "recycleSelection", "refresh", "selectAll", "findInDirectory",
        "cancelScan", "togglePreview", "copySelection", "cutSelection", "paste",
        "renameSelection", "goUp", "goBack", "goForward", "undo",
      ].includes(command)) return;
      if (command === "cancelScan" && !scanActive) return;
      const fileCommand = [
        "copySelection",
        "cutSelection",
        "paste",
        "renameSelection",
        "recycleSelection",
        "goUp",
        "goBack",
        "goForward",
        "undo",
        "refresh",
        "togglePreview",
        "selectAll",
      ].includes(command);
      if (fileCommand && !addressMode && !(activeTool === "duplicates" && command === "selectAll")) return;
      if (command === "goBack" && !explorerNavigation.canBack) return;
      if (command === "goForward" && !explorerNavigation.canForward) return;
      if (command === "undo" && (!explorerMode || !browseNavigation.canUndo)) return;
      const paneCommand =
        command === "activateLeftPane" || command === "activateRightPane";
      if (paneCommand && (!addressMode || !explorerNavigation.split)) return;
      event.preventDefault();
      switch (command) {
        case "openBrowse":
          activateTool("browse");
          break;
        case "openDuplicates":
          activateTool("duplicates");
          break;
        case "openCompare":
          activateTool("compare");
          break;
        case "cancelScan":
          dedupRef.current?.cancel();
          break;
        case "moveNext":
          if (activeTool === "duplicates") {
            dedupRef.current?.moveSelection(1, event.shiftKey);
            play("tick");
          } else if (activeTool === "compare") {
            compareRef.current?.moveSelection(1);
            play("tick");
          } else if (explorerMode) {
            browseRef.current?.moveSelection("down", event.shiftKey);
            play("tick");
          }
          break;
        case "movePrevious":
          if (activeTool === "duplicates") {
            dedupRef.current?.moveSelection(-1, event.shiftKey);
            play("tick");
          } else if (activeTool === "compare") {
            compareRef.current?.moveSelection(-1);
            play("tick");
          } else if (explorerMode) {
            browseRef.current?.moveSelection("up", event.shiftKey);
            play("tick");
          }
          break;
        case "moveLeft":
          if (explorerMode) {
            browseRef.current?.moveSelection("left", event.shiftKey);
            play("tick");
          }
          break;
        case "moveRight":
          if (explorerMode) {
            browseRef.current?.moveSelection("right", event.shiftKey);
            play("tick");
          }
          break;
        case "movePageNext":
          if (activeTool === "duplicates") {
            dedupRef.current?.moveSelection(14, event.shiftKey);
            play("tick");
          } else if (activeTool === "compare") {
            compareRef.current?.moveSelection(14);
            play("tick");
          } else if (explorerMode) {
            browseRef.current?.moveSelection("pageDown", event.shiftKey);
            play("tick");
          }
          break;
        case "movePagePrevious":
          if (activeTool === "duplicates") {
            dedupRef.current?.moveSelection(-14, event.shiftKey);
            play("tick");
          } else if (activeTool === "compare") {
            compareRef.current?.moveSelection(-14);
            play("tick");
          } else if (explorerMode) {
            browseRef.current?.moveSelection("pageUp", event.shiftKey);
            play("tick");
          }
          break;
        case "activateLeftPane":
          explorerRef.current?.activatePane("left");
          break;
        case "activateRightPane":
          explorerRef.current?.activatePane("right");
          break;
        case "openSelection":
          if (activeTool === "compare") compareRef.current?.openSelection();
          else if (explorerMode) browseRef.current?.openSelection();
          break;
        case "nextDifference":
          if (activeTool === "compare") compareRef.current?.nextDifference();
          break;
        case "previousDifference":
          if (activeTool === "compare") compareRef.current?.previousDifference();
          break;
        case "copySelection":
          if (activeTool === "compare") compareRef.current?.copySelection();
          else browseRef.current?.copySelection();
          break;
        case "cutSelection":
          if (activeTool === "compare") compareRef.current?.cutSelection();
          else browseRef.current?.cutSelection();
          break;
        case "paste":
          if (activeTool === "compare") compareRef.current?.paste();
          else browseRef.current?.paste();
          break;
        case "renameSelection":
          if (activeTool === "compare") compareRef.current?.renameSelection();
          else browseRef.current?.renameSelection();
          break;
        case "recycleSelection":
          if (activeTool === "compare") compareRef.current?.recycleSelection();
          else browseRef.current?.recycleSelection();
          break;
        case "goUp":
          explorerRef.current?.up();
          break;
        case "goBack":
          explorerRef.current?.back();
          navigate("back");
          break;
        case "goForward":
          explorerRef.current?.forward();
          navigate("enter");
          break;
        case "undo":
          browseRef.current?.undo();
          break;
        case "refresh":
          if (activeTool === "compare") compareRef.current?.refresh();
          else browseRef.current?.refresh();
          break;
        case "togglePreview":
          if (activeTool === "compare") compareRef.current?.togglePreview();
          else browseRef.current?.togglePreview();
          break;
        case "findInDirectory":
          if (activeTool === "duplicates") dedupRef.current?.openSearch();
          else if (addressMode) {
            explorerRef.current?.findInDirectory();
            directorySearchRef.current?.focus();
            directorySearchRef.current?.select();
          }
          break;
        case "selectAll":
          if (activeTool === "duplicates") dedupRef.current?.selectAll();
          else if (explorerMode) browseRef.current?.selectAll();
          break;
      }
    };

    window.addEventListener("keydown", handleKeyboard, { capture: true });
    return () =>
      window.removeEventListener("keydown", handleKeyboard, { capture: true });
  }, [
    activeTab.path,
    activeTool,
    activateTool,
    addressMode,
    locationMode,
    systemRoute,
    dispatchWorkspace,
    explorerMode,
    browseNavigation.canUndo,
    browseNavigation.canBack,
    browseNavigation.canForward,
    compareNavigation.canBack,
    compareNavigation.canForward,
    isThisPc,
    navigate,
    play,
    scanActive,
  ]);

  useEffect(
    () => () => {
      if (velocityFrame.current !== null) {
        window.cancelAnimationFrame(velocityFrame.current);
      }
    },
    [],
  );

  useEffect(() => {
    const updateSuspension = () => {
      document.documentElement.dataset.appSuspended = String(
        document.visibilityState !== "visible",
      );
    };
    updateSuspension();
    document.addEventListener("visibilitychange", updateSuspension);
    window.addEventListener("pagehide", updateSuspension);
    window.addEventListener("pageshow", updateSuspension);
    return () => {
      document.removeEventListener("visibilitychange", updateSuspension);
      window.removeEventListener("pagehide", updateSuspension);
      window.removeEventListener("pageshow", updateSuspension);
    };
  }, []);

  useEffect(() => {
    if (!filterOpen || !explorerMode || isThisPc) return;
    let current = true;
    setExtensionsLoading(true);
    void listDirectoryExtensions(browseNavigation.path).then((options) => {
      if (current) setExtensionOptions(options);
    }).catch(() => {
      if (current) setExtensionOptions([]);
    }).finally(() => {
      if (current) setExtensionsLoading(false);
    });
    return () => { current = false; };
  }, [browseNavigation.path, explorerMode, filterOpen, isThisPc]);

  useEffect(() => {
    setBrowseAddress(activeTab.path);
    setCompareAddress(activeTab.path);
  }, [activeTab.id, activeTab.path]);

  useEffect(() => {
    let current = true;
    void getShellLocations().then((locations) => {
      if (current) setShellLocations(locations);
    }).catch(() => {
      if (current) setShellLocations([]);
    });
    return () => { current = false; };
  }, []);

  useEffect(() => {
    let current = true;
    void listLogicalDrives().then((drives) => {
      if (current) setLogicalDrives(drives);
    }).catch(() => {
      if (current) setLogicalDrives([]);
    });
    return () => { current = false; };
  }, []);

  const explorerNavigation =
    activeTool === "compare" ? compareNavigation : browseNavigation;
  const explorerAddress = activeTool === "compare" ? compareAddress : browseAddress;
  const explorerRef = activeTool === "compare" ? compareRef : browseRef;
  const locationNavigation = spaceMode ? spaceNavigation : explorerNavigation;
  const locationRef = spaceMode ? spaceRef : explorerRef;
  const locationAddress = spaceMode ? spaceAddress : explorerAddress;
  const globalSearchRoots = useMemo(
    () => logicalDrives
      .filter((drive) => ["fixed", "removable", "ramdisk"].includes(drive.driveType))
      .map((drive) => drive.path),
    [logicalDrives],
  );
  useEffect(() => {
    if (globalSearchRoots.length > 0) {
      void warmGlobalSearchIndex(globalSearchRoots).catch(() => undefined);
    }
  }, [globalSearchRoots]);
  const quickLocations: readonly QuickLocation[] = useMemo(() => [
    { id: "this-pc", label: t("thisPc"), icon: "this-pc" as const, target: { kind: "this-pc" as const } },
    { id: "recycle-bin", label: t("recycleBinTitle"), icon: "recycle-bin" as const, target: { kind: "recycle-bin" as const } },
    ...logicalDrives.map((drive) => ({
      id: `drive-${drive.path.toLowerCase()}`,
      label: `${drive.label || t("localDisk")} (${displayPath(drive.path).replace("\\", "")})`,
      icon: "drive" as const,
      target: { kind: "directory" as const, path: drive.path },
    })),
    ...shellLocations.map((location) => {
      const presentation = SHELL_LOCATION_PRESENTATION[location.id];
      return {
        id: `known-${location.id}`,
        label: presentation ? t(presentation.label) : location.label,
        icon: presentation?.icon ?? "folder" as const,
        target: { kind: "directory" as const, path: location.path },
      };
    }),
    ...workspaceState.favorites.map((path) => ({
      id: `favorite-${path.toLowerCase()}`,
      label: path.split(/[\\/]/).filter(Boolean).at(-1) ?? displayPath(path),
      icon: "favorite" as const,
      target: { kind: "directory" as const, path },
    })),
  ], [logicalDrives, shellLocations, t, workspaceState.favorites]);
  const addWorkspaceTab = () => {
    const id = `workspace-${crypto.randomUUID()}`;
    const tab = createWorkspaceTab(id, activeTab.path, "browse");
    tab.title = t("thisPc");
    tab.virtualLocation = "this-pc";
    dispatchWorkspace({
      type: "add-tab",
      tab,
    });
    setSystemRoute("workspace");
  };
  const updatePresentation = (presentation: DirectoryPresentation) => {
    dispatchWorkspace({
      type: "update-active",
      patch: { mode: "browse", presentation },
    });
  };
  const navigateQuickLocation = (location: QuickLocation, disposition: "current" | "newTab" = "current") => {
    if (disposition === "newTab") {
      const tab = createWorkspaceTab(`workspace-${crypto.randomUUID()}`, activeTab.path, activeTool === "space" ? "space" : "browse");
      if (location.target.kind === "this-pc") {
        tab.title = t("thisPc");
        tab.virtualLocation = "this-pc";
      } else if (location.target.kind === "recycle-bin") {
        tab.title = t("recycleBinTitle");
        tab.mode = "recycle-bin";
        tab.virtualLocation = "recycle-bin";
      } else {
        tab.path = location.target.path;
        tab.title = location.target.path;
        tab.mode = location.target.mode ?? (activeTool === "space" ? "space" : "browse");
        tab.presentation = tab.mode === "album" ? "album" : activeTab.presentation;
      }
      dispatchWorkspace({ type: "add-tab", tab });
      setSystemRoute("workspace");
      return;
    }
    setSystemRoute("workspace");
    if (location.target.kind === "recycle-bin") {
      setFilterOpen(false);
      dispatchWorkspace({ type: "update-active", patch: {
        mode: "recycle-bin", title: t("recycleBinTitle"), virtualLocation: "recycle-bin",
      } });
      return;
    }
    if (location.target.kind === "this-pc") {
      dispatchWorkspace({
        type: "update-active",
        patch: { mode: activeTool === "space" ? "space" : "browse", title: t("thisPc"), virtualLocation: "this-pc" },
      });
      return;
    }
    const mode = location.target.mode ?? (activeTool === "space" ? "space" : activeTool === "album" ? "album" : "browse");
    dispatchWorkspace({
      type: "update-active",
      patch: {
        mode,
        path: location.target.path,
        title: location.target.path,
        virtualLocation: null,
        presentation: mode === "album" ? "album" : activeTab.presentation,
      },
    });
    if (mode === "album" || mode === "browse") browseRef.current?.navigateActive(location.target.path);
  };
  const locateSpaceFolder = useCallback((parent: string) => {
    dispatchWorkspace({ type: "update-active", patch: { mode: "browse", path: parent, title: parent, virtualLocation: null } });
    browseRef.current?.navigateActive(parent);
  }, [dispatchWorkspace]);
  const openDrive = (path: string) => {
    dispatchWorkspace({
      type: "update-active",
      patch: { mode: "browse", path, title: path, virtualLocation: null },
    });
  };
  const activePathIsFavorite = !isThisPc && workspaceState.favorites.some(
    (path) => path.toLowerCase() === activeTab.path.toLowerCase(),
  );
  const toggleFavorite = () => dispatchWorkspace({
    type: activePathIsFavorite ? "remove-favorite" : "add-favorite",
    path: activeTab.path,
  });
  const commandItems: readonly CommandPaletteItem[] = [
    {
      id: "browse",
      label: t("openBrowse"),
      detail: t("browseDetail"),
      shortcut: "Ctrl 1",
      icon: <FolderOpen size={16} />,
      run: () => activateTool("browse"),
    },
    {
      id: "duplicates",
      label: t("openDuplicates"),
      detail: t("duplicatesDetail"),
      shortcut: "Ctrl 2",
      icon: <CopyCheck size={16} />,
      run: () => activateTool("duplicates"),
    },
    {
      id: "compare",
      label: t("openCompare"),
      detail: t("compareDetail"),
      shortcut: "Ctrl 3",
      icon: <Columns2 size={16} />,
      run: () => activateTool("compare"),
    },
    {
      id: "back",
      label: t("back"),
      detail: t("backDetail"),
      icon: <ArrowLeft size={16} />,
      disabled: !locationMode || !locationNavigation.canBack,
      run: () => locationRef.current?.back(),
    },
    {
      id: "forward",
      label: t("forward"),
      detail: t("forwardDetail"),
      icon: <ArrowRight size={16} />,
      disabled: !locationMode || !locationNavigation.canForward,
      run: () => locationRef.current?.forward(),
    },
    {
      id: "up",
      label: t("up"),
      detail: t("upDetail"),
      shortcut: "Backspace",
      icon: <ArrowUp size={16} />,
      disabled: !locationMode || !locationNavigation.canUp,
      run: () => locationRef.current?.up(),
    },
    {
      id: "split",
      label: explorerNavigation.split ? t("singlePane") : t("dualPane"),
      detail: t("splitDetail"),
      icon: <Columns2 size={16} />,
      disabled: activeTool === "duplicates",
      run: () => explorerRef.current?.toggleSplit(),
    },
    {
      id: "preview",
      label: t("togglePreview"),
      detail: t("previewDetail"),
      shortcut: "Space",
      icon: <Command size={16} />,
      disabled: !explorerMode && !spaceMode,
      run: () => spaceMode ? spaceRef.current?.togglePreview() : browseRef.current?.togglePreview(),
    },
    {
      id: "settings",
      label: t("openSettings"),
      detail: t("settingsDetail"),
      shortcut: "Ctrl ,",
      icon: <SettingsIcon size={16} />,
      run: () => setSystemRoute("settings"),
    },
  ];

  const loadingWorkspace = <div className="empty-result" role="status">{t("loading")}</div>;
  const SearchScopeIcon = explorerNavigation.searchMode === "global"
    ? Globe2
    : explorerNavigation.searchMode === "recursive"
      ? FolderTree
      : FolderSearch;
  const searchModeOptions: readonly { mode: DirectorySearchMode; label: TranslationKey; icon: typeof Search }[] = [
    { mode: "global", label: "searchModeGlobal", icon: Globe2 },
    { mode: "recursive", label: "searchModeRecursive", icon: FolderTree },
    { mode: "current", label: "searchModeCurrent", icon: FolderSearch },
  ];
  const searchPlaceholder = explorerNavigation.searchMode === "global"
    ? t("searchAllDrives")
    : explorerNavigation.searchMode === "recursive"
      ? t("searchModeRecursive")
      : t("searchModeCurrent");

  const runWindowAction = (action: "minimize" | "maximize" | "close") => {
    if (!isTauri()) return;
    const appWindow = getCurrentWindow();
    const operation = action === "minimize"
      ? appWindow.minimize()
      : action === "maximize"
        ? appWindow.toggleMaximize()
        : appWindow.close();
    void operation
      .then(() => action === "maximize" ? appWindow.isMaximized() : null)
      .then((maximized) => {
        if (typeof maximized === "boolean") setWindowMaximized(maximized);
      })
      .catch(() => undefined);
  };

  const handleWindowDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    if (!isTauri()) return;
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest("button, input, select, textarea, a, [draggable='true'], [contenteditable='true']")) return;
    void getCurrentWindow().startDragging().catch(() => undefined);
  };

  const updateSidebarWidth = (value: number) => {
    const nextWidth = clampSidebarWidth(value);
    sidebarWidthRef.current = nextWidth;
    setSidebarWidth(nextWidth);
  };

  const persistSidebarWidth = () => {
    try {
      window.localStorage.setItem(SIDEBAR_WIDTH_STORAGE_KEY, String(sidebarWidthRef.current));
    } catch {
      // Resizing remains available when persistence is unavailable.
    }
  };

  return (
    <I18nProvider locale={preferences.locale}>
      <div
        className={`app-shell stage7-shell${ribbonCollapsed ? " is-ribbon-collapsed" : ""}${windowMaximized ? " is-window-maximized" : ""}`}
        data-workspace-mode={activePage}
        style={{ "--sidebar-width-desktop": `${sidebarWidth}px` } as CSSProperties}
      >
      <FlowBorder
        ref={flowRef}
        onStats={handleStats}
        onError={handleWorkerError}
      />
      <output className="live-metrics" hidden aria-hidden="true">
        <span>{stats.renderer === "webgl2-worker" ? "Worker GL" : "CSS"}</span>
        <span>{stats.fps} fps</span>
        <span>{stats.frameTimeMs.toFixed(2)} ms GPU submit</span>
        <span>{stats.messagesPerSecond} msg/s</span>
      </output>

      <TargetCursor enabled={preferences.cursorEffect === "target" && activeTool === "space"} reducedMotion={preferences.motion === "reduced"} />
      {systemRoute === "home" || preferences.glassBackground ? (
        <Suspense fallback={null}>
          <ColorBendsBackground intensity={systemRoute === "home" ? "home" : "workspace"} />
        </Suspense>
      ) : null}

      <header className="stage7-header">
        <div className="stage7-topbar" onPointerDown={handleWindowDrag}>
          <button className="brand-lockup" type="button" aria-label={t("mullerHome")} onClick={openMullerHome}>
            <img className="brand-mark" src="/muller-icon.png" alt="" />
            <span className="brand-copy">
              <GradientText>Muller</GradientText>
            </span>
          </button>
          <WorkspaceTabs
            tabs={workspaceState.tabs}
            activeId={workspaceState.activeTabId}
            onActivate={(id) => { dispatchWorkspace({ type: "activate-tab", id }); setSystemRoute("workspace"); }}
            onAdd={addWorkspaceTab}
            onClose={(id) => dispatchWorkspace({ type: "close-tab", id })}
            onMove={(id, delta) => dispatchWorkspace({ type: "move-tab", id, delta })}
          />
          <div className="window-actions">
            <SpecularButton compact aria-label={t("commandPalette")} title={t("commandShortcut")} onClick={() => setCommandOpen(true)}><Command size={15} /></SpecularButton>
            <SpecularButton compact className={systemRoute === "settings" ? "is-active" : ""} aria-label={t("openSettings")} title={t("settingsShortcut")} aria-pressed={systemRoute === "settings"} onClick={() => { setSystemRoute("settings"); setFilterOpen(false); }}><SettingsIcon size={15} /></SpecularButton>
            <span className="window-action-divider" aria-hidden="true" />
            <button className="window-control" type="button" aria-label={t("minimizeWindow")} title={t("minimizeWindow")} onClick={() => runWindowAction("minimize")}><Minus size={15} /></button>
            <button
              className="window-control"
              type="button"
              aria-label={t(windowMaximized ? "restoreWindow" : "maximizeWindow")}
              title={t(windowMaximized ? "restoreWindow" : "maximizeWindow")}
              aria-pressed={windowMaximized}
              onClick={() => runWindowAction("maximize")}
            >
              {windowMaximized ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
            </button>
            <button className="window-control is-close" type="button" aria-label={t("closeWindow")} title={t("closeWindow")} onClick={() => runWindowAction("close")}><X size={15} /></button>
          </div>
        </div>
        <div className="stage7-addressbar">
          <div className="nav-actions">
            <SpecularButton compact title={t("back")} aria-label={t("back")} disabled={!locationMode || isThisPc || !locationNavigation.canBack} onClick={() => { locationRef.current?.back(); navigate("back"); }}><ArrowLeft size={16} /></SpecularButton>
            <SpecularButton compact title={t("forward")} aria-label={t("forward")} disabled={!locationMode || isThisPc || !locationNavigation.canForward} onClick={() => { locationRef.current?.forward(); navigate("enter"); }}><ArrowRight size={16} /></SpecularButton>
            <SpecularButton
              compact
              title={t("up")}
              aria-label={t("up")}
              disabled={!locationMode || isThisPc || (!locationNavigation.canUp && !(explorerMode && (isDriveRoot(locationNavigation.path) || isNetworkHostRoot(locationNavigation.path))))}
              onClick={() => {
                if (explorerMode && (isDriveRoot(locationNavigation.path) || isNetworkHostRoot(locationNavigation.path))) openThisPcHome();
                else locationRef.current?.up();
                navigate("back");
              }}
            >
              <ArrowUp size={16} />
            </SpecularButton>
          </div>
          {locationMode && !isThisPc ? (
            <div className={`stage7-address-center${spaceMode ? " is-space" : ""}`}>
              <ExplorerAddressBar
                paneLabel={spaceMode ? "SPACE" : explorerNavigation.activePane.toUpperCase()}
                showPaneToggle={!spaceMode}
                value={locationAddress}
                committedValue={locationNavigation.path}
                onChange={(value) => {
                  if (spaceMode) setSpaceAddress(value);
                  else if (activeTool === "compare") setCompareAddress(value);
                  else setBrowseAddress(value);
                }}
                onNavigate={(path) => {
                  locationRef.current?.navigateActive(path);
                  navigate("enter");
                }}
                onNavigateThisPc={openThisPcHome}
                onPaneToggle={() => explorerRef.current?.activatePane(explorerNavigation.activePane === "left" ? "right" : "left")}
              />
              {addressMode ? (
                <label className="address-directory-search" role="search">
                  <div className="address-search-mode" ref={searchModeMenuRef}>
                    <button
                      type="button"
                      className="address-search-mode-button"
                      aria-label={t("chooseSearchMode")}
                      title={t(explorerNavigation.searchMode === "global"
                        ? "searchModeGlobal"
                        : explorerNavigation.searchMode === "recursive"
                          ? "searchModeRecursive"
                          : "searchModeCurrent")}
                      aria-expanded={searchModeMenuOpen}
                      onClick={() => setSearchModeMenuOpen((open) => !open)}
                    >
                      <SearchScopeIcon key={browseNavigation.searchMode} className="search-mode-icon" size={14} />
                    </button>
                    {searchModeMenuOpen ? (
                      <div className="address-search-mode-menu" role="menu" aria-label={t("searchMode")}>
                        {searchModeOptions.map(({ mode, label, icon: ModeIcon }) => (
                          <button
                            type="button"
                            role="menuitemradio"
                            aria-checked={explorerNavigation.searchMode === mode}
                            className={explorerNavigation.searchMode === mode ? "is-active" : ""}
                            key={mode}
                            onClick={() => {
                              explorerRef.current?.setSearchMode(mode);
                              play("navigate");
                              setSearchModeMenuOpen(false);
                              window.requestAnimationFrame(() => directorySearchRef.current?.focus());
                            }}
                          >
                            <ModeIcon size={14} /><span>{t(label)}</span>
                          </button>
                        ))}
                      </div>
                    ) : null}
                  </div>
                  <ImeAwareSearchInput
                    key={explorerNavigation.searchMode}
                    className="address-search-input is-mode-changing"
                    ref={directorySearchRef}
                    aria-label={t("searchDirectory")}
                    diagnosticMode={explorerNavigation.searchMode}
                    diagnosticSource="address"
                    placeholder={searchPlaceholder}
                    value={explorerNavigation.searchQuery}
                    onValueChange={(value) => explorerRef.current?.setSearchQuery(value)}
                    onKeyDown={(event) => {
                      if (event.key === "Escape") {
                        explorerRef.current?.setSearchQuery("");
                        event.currentTarget.blur();
                      } else if (event.key === "Enter") {
                        explorerRef.current?.commitSearch();
                      }
                    }}
                  />
                  <span className="address-search-actions">
                    {explorerNavigation.searchQuery ? (
                      <output>{explorerNavigation.searchMode === "current"
                        ? `${formatNumber(explorerNavigation.searchResultCount)} / ${formatNumber(explorerNavigation.totalEntries)}`
                        : formatNumber(explorerNavigation.searchResultCount)}</output>
                    ) : null}
                    <button
                      type="button"
                      className={`address-search-both-button${explorerNavigation.searchBoth ? " is-active" : ""}`}
                      aria-label={t(explorerNavigation.searchBoth ? "searchActivePane" : "searchBothPanes")}
                      title={t(explorerNavigation.searchBoth ? "searchActivePane" : "searchBothPanes")}
                      aria-pressed={explorerNavigation.searchBoth}
                      disabled={!explorerNavigation.canSearchBoth}
                      onClick={() => {
                        explorerRef.current?.setSearchBoth(!explorerNavigation.searchBoth);
                        directorySearchRef.current?.focus();
                      }}
                    >
                      <Columns2 size={13} />
                    </button>
                    <button
                      type="button"
                      aria-label={t("closeSearch")}
                      title={t("closeSearch")}
                      disabled={!explorerNavigation.searchQuery}
                      onClick={() => {
                        explorerRef.current?.setSearchQuery("");
                        directorySearchRef.current?.focus();
                      }}
                    >
                      <X size={13} />
                    </button>
                  </span>
                </label>
              ) : null}
            </div>
          ) : systemRoute === "home" ? (
            <div className="stage7-context-path"><strong>Muller</strong></div>
          ) : systemRoute === "workspace" && isThisPc ? (
            <div className="stage7-context-path"><span>{t("browse").toUpperCase()}</span><strong>{t("thisPc")}</strong></div>
          ) : systemRoute === "workspace" && activeTool === "recycle-bin" ? (
            <div className="stage7-context-path"><Trash2 size={15} /><strong>{t("recycleBinTitle")}</strong></div>
          ) : (
            <div className="stage7-context-path"><span>{activePage.toUpperCase()}</span><strong>{activePage === "settings" ? t("preferences") : displayPath(activeTab.path)}</strong></div>
          )}
          <div className="address-actions">
            <NativeIndexerControl roots={globalSearchRoots} onAction={() => play("action")} />
            {explorerMode && !isThisPc ? <SpecularButton compact className={activePathIsFavorite ? "is-active" : ""} title={activePathIsFavorite ? t("unpinSidebar") : t("pinSidebar")} aria-label={activePathIsFavorite ? t("unpinSidebar") : t("pinSidebar")} aria-pressed={activePathIsFavorite} onClick={toggleFavorite}>{activePathIsFavorite ? <PinOff size={16} /> : <Pin size={16} />}</SpecularButton> : null}
            <SpecularButton compact className={explorerNavigation.split && addressMode && !isThisPc ? "is-active" : ""} title={t("splitView")} aria-label={t("splitView")} disabled={!addressMode || isThisPc || activeTool === "album"} aria-pressed={addressMode && !isThisPc && explorerNavigation.split} onClick={() => explorerRef.current?.toggleSplit()}><Columns2 size={16} /></SpecularButton>
            <SpecularButton
              compact
              title={t(ribbonCollapsed ? "expandWorkspaceTools" : "collapseWorkspaceTools")}
              aria-label={t(ribbonCollapsed ? "expandWorkspaceTools" : "collapseWorkspaceTools")}
              aria-expanded={!ribbonCollapsed}
              onClick={() => updateRibbonCollapsed(!ribbonCollapsed)}
            >
              {ribbonCollapsed ? <PanelTopOpen size={16} /> : <PanelTopClose size={16} />}
            </SpecularButton>
          </div>
        </div>
      </header>

      <ToolRibbon
        mode={activeTool}
        presentation={activeTab.presentation}
        filterOpen={filterOpen}
        filterCount={filterCount}
        operationsCollapsed={fileActionsCollapsed && explorerMode && !isThisPc}
        onModeChange={activateTool}
        onPresentationChange={updatePresentation}
        onFilterToggle={() => setFilterOpen((open) => !open)}
        onOperationsExpand={() => updateFileActionsCollapsed(false)}
      />

      <LocationRail
        mode={preferences.sidebarMode}
        path={activeTab.path}
        virtualLocation={activeTab.virtualLocation}
        locations={quickLocations}
        soundEnabled={soundEnabled}
        onModeChange={(sidebarMode) => updatePreferences({ sidebarMode })}
        onNavigate={navigateQuickLocation}
        onTick={() => play("navigate")}
      />
      <button
        className="sidebar-resizer"
        type="button"
        role="separator"
        aria-label={t("resizeSidebar")}
        aria-orientation="vertical"
        aria-valuemin={MIN_SIDEBAR_WIDTH}
        aria-valuemax={MAX_SIDEBAR_WIDTH}
        aria-valuenow={sidebarWidth}
        title={t("resizeSidebar")}
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          event.preventDefault();
          sidebarResizeRef.current = {
            pointerId: event.pointerId,
            startX: event.clientX,
            startWidth: sidebarWidthRef.current,
          };
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => {
          const resize = sidebarResizeRef.current;
          if (!resize || resize.pointerId !== event.pointerId) return;
          if ((event.buttons & 1) === 0) {
            if (event.currentTarget.hasPointerCapture(event.pointerId)) {
              event.currentTarget.releasePointerCapture(event.pointerId);
            }
            return;
          }
          updateSidebarWidth(resize.startWidth + event.clientX - resize.startX);
        }}
        onPointerUp={(event) => {
          if (event.currentTarget.hasPointerCapture(event.pointerId)) {
            event.currentTarget.releasePointerCapture(event.pointerId);
          }
        }}
        onPointerCancel={(event) => {
          if (event.currentTarget.hasPointerCapture(event.pointerId)) {
            event.currentTarget.releasePointerCapture(event.pointerId);
          }
        }}
        onLostPointerCapture={() => {
          sidebarResizeRef.current = null;
          persistSidebarWidth();
        }}
        onKeyDown={(event) => {
          if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
          event.preventDefault();
          updateSidebarWidth(sidebarWidthRef.current + (event.key === "ArrowLeft" ? -8 : 8));
          persistSidebarWidth();
        }}
      />

      <main
        className={`${activeTool === "duplicates" && systemRoute === "workspace" ? "workspace stage7-workspace has-inspector" : "workspace stage7-workspace"}${filterOpen && explorerMode ? " has-filter" : ""}`}
        style={activeTool === "duplicates" ? { "--inspector-width": `${workspaceState.inspectorWidth}px` } as CSSProperties : undefined}
      >
        {systemRoute === "home" ? (
          <Suspense fallback={loadingWorkspace}>
            <HomeDashboard
              currentPath={activeTab.path}
              scanStatus={t(dedupSummary.status)}
              tabCount={workspaceState.tabs.length}
              searchRoots={globalSearchRoots}
              onOpen={activateTool}
              onOpenSearchResult={openHomeSearchResult}
              onClipboardChange={setFileClipboard}
              onSuccess={handleSuccess}
            />
          </Suspense>
        ) : systemRoute === "settings" ? (
          <Suspense fallback={loadingWorkspace}>
            <SettingsPage preferences={preferences} onChange={updatePreferences} onReset={resetPreferences} />
          </Suspense>
        ) : null}

        {activeTool === "recycle-bin" ? (
          systemRoute === "workspace" ? <Suspense fallback={loadingWorkspace}><RecycleBinWorkspace key={activeTab.id} onSoundEvent={(event) => play(event === "select" ? "action" : event === "error" ? "warning" : "success")} /></Suspense> : null
        ) : activeTool === "space" && systemRoute !== "workspace" ? null : activeTool === "space" && !isThisPc ? (
          <Suspense fallback={loadingWorkspace}>
            <SpaceWorkspace
              key={activeTab.id}
              ref={spaceRef}
              path={activeTab.path}
              onNavigationChange={handleSpaceNavigation}
              onLocate={locateSpaceFolder}
              onScanError={setSpaceScanError}
              clipboard={fileClipboard}
              onClipboardChange={setFileClipboard}
              mediaAutoplay={preferences.mediaAutoplay}
              onMediaAutoplayChange={(mediaAutoplay) => updatePreferences({ mediaAutoplay })}
              previewCount={preferences.spacePreviewCount}
              onPreviewCountChange={(spacePreviewCount) => updatePreferences({ spacePreviewCount })}
              onSoundEvent={(event) => play(event === "select" ? "action" : "navigate")}
            />
          </Suspense>
        ) : explorerTool && !isThisPc ? (
          <BrowseWorkspace
            previewPinned={previewPinned}
            onPreviewPinnedChange={updatePreviewPinned}
            key={activeTab.id}
            ref={browseRef}
            initialRoot={activeTab.path}
            routeVisible={systemRoute === "workspace"}
            presentation={activeTool === "album" ? "album" : activeTab.presentation}
            filter={directoryFilter}
            paneRatio={workspaceState.paneRatio}
            previewWidth={workspaceState.previewWidth}
            singlePane={activeTool === "album"}
            globalSearchRoots={globalSearchRoots}
            onPaneRatioChange={(value) => dispatchWorkspace({ type: "set-pane-ratio", value })}
            onPreviewWidthChange={updatePreviewWidth}
            onNavigationChange={handleBrowseNavigation}
            onScrollVelocity={sendScrollVelocity}
            onSuccess={handleSuccess}
            hoverDelayMs={preferences.hoverDelayMs}
            operationsCollapsed={fileActionsCollapsed}
            onOperationsCollapsedChange={updateFileActionsCollapsed}
            onCompareSelection={launchBrowseComparison}
            mediaAutoplay={preferences.mediaAutoplay}
            onMediaAutoplayChange={(mediaAutoplay) => updatePreferences({ mediaAutoplay })}
            clipboard={fileClipboard}
            onClipboardChange={setFileClipboard}
          />
        ) : systemRoute !== "workspace" ? null : explorerTool && isThisPc ? (
          <ThisPcWorkspace onOpenDrive={openDrive} />
        ) : null}

        {workspaceState.tabs.filter((tab) => tab.id in compareOwners
          || (tab.id === activeTab.id && activeTool === "compare")).map((tab) => (
          <CompareWorkspace key={tab.id}
            previewPinned={previewPinned}
            onPreviewPinnedChange={updatePreviewPinned}
            ref={tab.id === activeTab.id && activePage === "compare" ? compareRef : undefined}
            initialRoot={compareOwners[tab.id] ?? tab.path}
            routeVisible={tab.id === activeTab.id && activePage === "compare"}
            onNavigationChange={handleCompareNavigation}
            onScrollVelocity={sendScrollVelocity}
            onSuccess={handleSuccess}
            clipboard={fileClipboard}
            onClipboardChange={setFileClipboard}
            mediaAutoplay={preferences.mediaAutoplay}
            onMediaAutoplayChange={(mediaAutoplay) => updatePreferences({ mediaAutoplay })}
            paneRatio={workspaceState.paneRatio}
            previewWidth={workspaceState.previewWidth}
            globalSearchRoots={globalSearchRoots}
            hoverDelayMs={preferences.hoverDelayMs}
            onPaneRatioChange={(value) => dispatchWorkspace({ type: "set-pane-ratio", value })}
            onPreviewWidthChange={updatePreviewWidth}
            launchRequest={tab.id === activeTab.id && activePage === "compare" ? compareLaunchRequest : null}
            onLaunchConsumed={(token) => setCompareLaunchRequest((current) => current?.token === token ? null : current)}
          />
        ))}

        {(hasOpenedDedup || activePage === "duplicates") && <DedupWorkspace ref={dedupRef} tab={activeTab} tabs={workspaceState.tabs} visible={activePage === "duplicates"}
          inspectorWidth={workspaceState.inspectorWidth} workerError={workerError}
          onResizeInspector={(value) => dispatchWorkspace({ type: "set-inspector-width", value })}
          onScrollVelocity={sendScrollVelocity} onNavigate={playDedupNavigation} onSuccess={handleSuccess}
          onVisualState={updateScanVisual} onSummary={setDedupSummary} />}
        {filterOpen && explorerMode ? (
          <WorkspaceFilterMenu
            filter={activeTab.filter}
            extensionOptions={extensionOptions}
            extensionsLoading={extensionsLoading}
            onChange={(filter) => dispatchWorkspace({ type: "update-active", patch: { filter } })}
            onClose={() => setFilterOpen(false)}
          />
        ) : null}
      </main>

      <footer className="statusbar">
        <span className="mode-indicator">
          {scanActive ? "SCAN" : activePage.toUpperCase()}
        </span>
        <span>
          {activePage === "duplicates"
            ? dedupSummary.locations
            : activePage === "recycle-bin"
              ? t("recycleBinTitle")
            : activePage === "compare"
              ? displayPath(compareNavigation.path)
              : activePage === "space"
                ? displayPath(activeTab.path)
              : activePage === "home"
                ? "Muller"
              : activePage === "settings"
                ? displayPath(activeTab.path)
                : isThisPc ? t("thisPc") : displayPath(browseNavigation.path)}
        </span>
        <span className="key-buffer">
          {activePage === "duplicates"
            ? t(dedupSummary.status)
            : activePage === "recycle-bin"
              ? t("recycleBinTitle")
            : activePage === "compare"
              ? t("pane", { name: compareNavigation.activePane.toUpperCase() })
              : activePage === "space"
                ? (spaceScanError ?? "SPACE MAP")
              : activePage === "home"
                ? t("homeDashboard")
              : activePage === "settings"
                  ? t("applicationPreferences")
                : t("pane", { name: browseNavigation.activePane.toUpperCase() })}
        </span>
        <span className="status-selection">
          {activePage === "duplicates"
            ? dedupSummary.selection
            : activePage === "recycle-bin"
              ? ""
            : activePage === "compare"
              ? compareNavigation.editing
                ? t("editableMerge")
                : t("readOnlyComparison")
              : activePage === "space"
                ? t("noSelection")
              : activePage === "settings"
                  ? t("settings")
                : activePage === "home"
                  ? t("openTabs", { count: formatNumber(workspaceState.tabs.length) })
                : browseNavigation.selectedName ?? t("noSelection")}
        </span>
      </footer>

      <CommandPalette
        open={commandOpen}
        items={commandItems}
        onClose={() => setCommandOpen(false)}
      />
      <SuccessBurst token={successToken} message={successMessage} />
      </div>
    </I18nProvider>
  );
}
