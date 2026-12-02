import { describe, expect, it, vi } from "vitest";

const tauri = vi.hoisted(() => ({ invoke: vi.fn(), isTauri: vi.fn() }));
vi.mock("@tauri-apps/api/core", () => tauri);

import { completeDirectoryPath, shouldCompleteDirectoryPath } from "./directoryClient";

describe("directory path completion", () => {
  it("does not enumerate shares for a bare UNC host", () => {
    expect(shouldCompleteDirectoryPath(String.raw`\\10.1.10.8`)).toBe(false);
    expect(shouldCompleteDirectoryPath(String.raw`\\server`)).toBe(false);
  });

  it("allows share completion only after the host separator", () => {
    expect(shouldCompleteDirectoryPath("\\\\10.1.10.8\\")).toBe(true);
    expect(shouldCompleteDirectoryPath(String.raw`\\server\pub`)).toBe(true);
    expect(shouldCompleteDirectoryPath("D:\\Pictures\\ca")).toBe(true);
  });

  it("sends the input unchanged and keeps only path strings from the host", async () => {
    const input = "D:\\Pictures\\ca";
    const match = "D:\\Pictures\\cats";
    tauri.isTauri.mockReturnValue(true);
    tauri.invoke.mockResolvedValue([match, null, 123]);
    await expect(completeDirectoryPath(input)).resolves.toEqual([match]);
    expect(tauri.invoke).toHaveBeenCalledExactlyOnceWith("complete_directory_path", { input });
  });
});
