import { open } from "@tauri-apps/plugin-dialog";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { completeDirectoryPath } from "../../core/files/directoryClient";

export function useScanLocations(tabId: string, path: string | null, visible: boolean) {
  const [scanRoot, setScanRoot] = useState(path ?? "");
  const [scanRoots, setScanRoots] = useState<string[]>([]);
  const completion = useRef({ candidates: [] as string[], index: -1 });
  const resetCompletion = useCallback(() => {
    completion.current = { candidates: [], index: -1 };
  }, []);
  useEffect(() => {
    resetCompletion();
    if (path !== null) setScanRoot(path);
  }, [tabId, path, resetCompletion]);
  useEffect(() => resetCompletion, [visible, resetCompletion]);
  const editRoot = (value: string) => {
    resetCompletion();
    setScanRoot(value);
  };

  const completeRoot = async (reverse: boolean) => {
    let request = completion.current;
    if (!request.candidates.length) {
      resetCompletion();
      request = completion.current;
      const candidates = await completeDirectoryPath(scanRoot).catch(() => []);
      if (completion.current !== request || !candidates.length) return;
      request.candidates = candidates;
    }
    const count = request.candidates.length;
    request.index = reverse ? (request.index <= 0 ? count - 1 : request.index - 1) : (request.index + 1) % count;
    setScanRoot(request.candidates[request.index] ?? scanRoot);
  };
  const chooseRoots = async (title: string) => {
    resetCompletion();
    const request = completion.current;
    const selection = await open({ directory: true, multiple: true, defaultPath: scanRoot.trim() || undefined, title });
    if (completion.current !== request || !selection) return;
    const roots = Array.isArray(selection) ? selection : [selection];
    if (!roots.length) return;
    setScanRoots(roots);
    setScanRoot(roots[0] ?? scanRoot);
  };
  const effectiveScanRoots = useMemo(
    () => [...new Set([scanRoot.trim(), ...scanRoots].filter(Boolean))],
    [scanRoot, scanRoots],
  );
  return { scanRoot, scanRoots, effectiveScanRoots, editRoot, completeRoot, chooseRoots,
    removeRoot: (root: string) => setScanRoots((current) => current.filter((item) => item !== root)),
  };
}
