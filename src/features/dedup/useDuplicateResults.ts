import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { adoptDuplicateSuggestions, applyDuplicateDecision, confirmedDuplicatePaths, type DuplicateDecision } from "./duplicateDecisionModel";
import { buildDuplicateRows, filterDuplicateGroups } from "./duplicateListModel";
import type { VirtualDuplicateListHandle } from "./VirtualDuplicateList";
import type { DuplicateGroup } from "./types";

import { indexCleanupCandidates, selectedCleanupCandidates } from "./cleanupSelection";

export function useDuplicateResults(groups: readonly DuplicateGroup[], ownsScan: boolean) {
  const duplicateListRef = useRef<VirtualDuplicateListHandle>(null);
  const duplicateSearchRef = useRef<HTMLInputElement>(null);
  const [duplicateFocusPath, setDuplicateFocusPath] = useState<string | null>(null);
  const [selectedDuplicatePaths, setSelectedDuplicatePaths] = useState<Set<string>>(new Set());
  const [duplicateDecisions, setDuplicateDecisions] = useState<Map<string, DuplicateDecision>>(new Map());
  const [duplicateDecisionError, setDuplicateDecisionError] = useState<string | null>(null);
  const [openDuplicateGroupHash, setOpenDuplicateGroupHash] = useState<string | null>(null);
  const anchorPath = useRef<string | null>(null);
  const [duplicateSearchOpen, setDuplicateSearchOpen] = useState(false);
  const [duplicateQuery, setDuplicateQuery] = useState("");

  const filteredDuplicateGroups = useMemo(
    () => filterDuplicateGroups(groups, duplicateQuery),
    [duplicateQuery, groups],
  );
  const duplicateRows = useMemo(
    () => buildDuplicateRows(filteredDuplicateGroups),
    [filteredDuplicateGroups],
  );
  const openGroupIndex = useMemo(() => openDuplicateGroupHash === null
    ? -1 : groups.findIndex((group) => group.full_hash === openDuplicateGroupHash), [groups, openDuplicateGroupHash]);
  const openDuplicateGroup = groups[openGroupIndex] ?? null;
  const openDuplicateGroupOrdinal = openGroupIndex + 1;
  const fileIndex = useMemo(() => {
    const positions: number[] = [];
    const byPath = new Map<string, number>();
    duplicateRows.forEach((row, position) => {
      if (row.kind !== "file") return;
      byPath.set(row.file.path, positions.length);
      positions.push(position);
    });
    return { positions, byPath };
  }, [duplicateRows]);
  const duplicateFilePositions = fileIndex.positions;
  const selectedDuplicateOrdinal = duplicateFocusPath === null ? -1 : fileIndex.byPath.get(duplicateFocusPath) ?? -1;
  const selectedDuplicatePosition = duplicateFilePositions[selectedDuplicateOrdinal] ?? -1;
  const selectedDuplicateRow = duplicateRows[selectedDuplicatePosition];
  const selectedDuplicateFile =
    selectedDuplicateRow?.kind === "file" ? selectedDuplicateRow.file : null;
  const confirmedDuplicates = useMemo(
    () => confirmedDuplicatePaths(groups, duplicateDecisions),
    [duplicateDecisions, groups],
  );
  const eligibleFiles = useMemo(() => indexCleanupCandidates(groups, confirmedDuplicates), [groups, confirmedDuplicates]);
  const cleanupCandidates = useMemo(() => selectedCleanupCandidates(eligibleFiles, selectedDuplicatePaths),
    [eligibleFiles, selectedDuplicatePaths]);

  const selectDuplicatePosition = useCallback((
    position: number,
    modifiers: { ctrl: boolean; shift: boolean },
  ) => {
    const row = duplicateRows[position];
    if (row?.kind !== "file") return;
    setDuplicateFocusPath(row.file.path);
    if (modifiers.shift) {
      const target = fileIndex.byPath.get(row.file.path) ?? 0;
      const anchor = fileIndex.byPath.get(anchorPath.current ?? duplicateFocusPath ?? row.file.path) ?? target;
      const range = fileIndex.positions.slice(Math.min(anchor, target), Math.max(anchor, target) + 1)
        .map((filePosition) => duplicateRows[filePosition])
        .flatMap((candidate) => candidate?.kind === "file" ? [candidate.file.path] : []);
      setSelectedDuplicatePaths((current) => new Set(modifiers.ctrl ? [...current, ...range] : range));
      return;
    }
    anchorPath.current = row.file.path;
    if (modifiers.ctrl) {
      setSelectedDuplicatePaths((current) => {
        const next = new Set(current);
        if (next.has(row.file.path)) next.delete(row.file.path);
        else next.add(row.file.path);
        return next;
      });
    } else {
      setSelectedDuplicatePaths(new Set([row.file.path]));
    }
  }, [duplicateFocusPath, duplicateRows, fileIndex]);
  const moveDuplicateSelection = useCallback((delta: number, extend = false) => {
    const next = Math.min(Math.max(Math.max(selectedDuplicateOrdinal, 0) + delta, 0), fileIndex.positions.length - 1);
    const position = fileIndex.positions[next];
    if (position !== undefined) selectDuplicatePosition(position, { ctrl: false, shift: extend });
  }, [fileIndex, selectDuplicatePosition, selectedDuplicateOrdinal]);
  const selectAllDuplicateFiles = useCallback(() => {
    setSelectedDuplicatePaths(new Set(fileIndex.byPath.keys()));
    setDuplicateFocusPath(fileIndex.byPath.keys().next().value ?? null);
  }, [fileIndex]);
  const markDuplicatePath = useCallback((path: string, decision: DuplicateDecision) => {
    const update = applyDuplicateDecision(
      groups,
      duplicateDecisions,
      new Set([path]),
      decision,
    );
    setDuplicateDecisions(update.decisions);
    setDuplicateDecisionError(update.error);
  }, [duplicateDecisions, groups]);
  const showDuplicateGroup = (group: DuplicateGroup) => {
    setDuplicateSearchOpen(false);
    setOpenDuplicateGroupHash(group.full_hash);
  };
  const adoptSuggestions = useCallback(() => {
    setDuplicateDecisions(adoptDuplicateSuggestions(groups));
    setDuplicateDecisionError(null);
  }, [groups]);

  const selectConfirmedDuplicates = useCallback(() => {
    setSelectedDuplicatePaths(new Set(confirmedDuplicates));
    const first = duplicateRows.find(
      (row) => row.kind === "file" && confirmedDuplicates.has(row.file.path),
    );
    if (first?.kind === "file") setDuplicateFocusPath(first.file.path);
  }, [confirmedDuplicates, duplicateRows]);

  const openDuplicateSearch = useCallback(() => {
    setDuplicateSearchOpen(true);
    window.requestAnimationFrame(() => {
      duplicateSearchRef.current?.focus();
      duplicateSearchRef.current?.select();
    });
  }, []);

  const closeDuplicateSearch = useCallback(() => {
    setDuplicateQuery("");
    setDuplicateSearchOpen(false);
    window.requestAnimationFrame(() => duplicateListRef.current?.focus());
  }, []);

  useEffect(() => {
    if (!ownsScan || selectedDuplicatePosition >= 0) return;
    const first = duplicateFilePositions[0];
    const row = first === undefined ? null : duplicateRows[first];
    setDuplicateFocusPath(row?.kind === "file" ? row.file.path : null);
  }, [duplicateFilePositions, duplicateRows, ownsScan, selectedDuplicatePosition]);

  useEffect(() => {
    duplicateListRef.current?.scrollToPosition(selectedDuplicatePosition);
  }, [selectedDuplicatePosition]);

  useEffect(() => {
    if (!ownsScan) return;
    const valid = new Set(groups.flatMap((group) => group.files.map((file) => file.path)));
    setSelectedDuplicatePaths((current) => {
      const next = new Set([...current].filter((path) => valid.has(path)));
      return next.size === current.size ? current : next;
    });
    setDuplicateDecisions((current) => {
      const next = new Map([...current].filter(([path]) => valid.has(path)));
      return next.size === current.size ? current : next;
    });
  }, [groups, ownsScan]);
  useEffect(() => {
    if (ownsScan && openDuplicateGroupHash !== null && openDuplicateGroup === null) setOpenDuplicateGroupHash(null);
  }, [openDuplicateGroup, openDuplicateGroupHash, ownsScan]);
  const resetSelection = useCallback(() => {
    anchorPath.current = null;
    setDuplicateFocusPath(null);
    setSelectedDuplicatePaths(new Set());
    setDuplicateDecisions(new Map());
    setDuplicateDecisionError(null);
    setOpenDuplicateGroupHash(null);
  }, []);

  return {
    duplicateListRef, duplicateSearchRef, duplicateQuery, setDuplicateQuery, duplicateSearchOpen,
    openDuplicateSearch, closeDuplicateSearch, filteredDuplicateGroups, duplicateRows,
    openDuplicateGroup, openDuplicateGroupOrdinal, showDuplicateGroup,
    closeDuplicateGroup: () => setOpenDuplicateGroupHash(null),
    selectedDuplicatePaths, selectedDuplicatePosition, selectedDuplicateOrdinal, selectedDuplicateFile,
    fileCount: fileIndex.positions.length, selectDuplicatePosition, moveDuplicateSelection,
    selectAllDuplicateFiles, selectConfirmedDuplicates, adoptSuggestions, confirmedDuplicates,
    duplicateDecisions, duplicateDecisionError, markDuplicatePath, cleanupCandidates, resetSelection,
  };
}
