import { useCallback, useState } from "react";

const storageKey = "muller:preview-pinned";

export function usePreviewPinned() {
  const [pinned, setPinned] = useState(() => {
    try {
      return window.localStorage.getItem(storageKey) === "true";
    } catch {
      return false;
    }
  });
  const updatePinned = useCallback((next: boolean) => {
    setPinned(next);
    try {
      window.localStorage.setItem(storageKey, String(next));
    } catch {
      // Keep the preference active for this session when storage is unavailable.
    }
  }, []);
  return [pinned, updatePinned] as const;
}
