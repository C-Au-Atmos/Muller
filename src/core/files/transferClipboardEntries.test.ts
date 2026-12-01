import { expect, it, vi } from "vitest";
import type { DirectoryEntry, FileClipboardState, TransferReport } from "./types";
import { transferEntry } from "./fileOperationsClient";
import { finishClipboardMove, transferClipboardEntries } from "./transferClipboardEntries";

vi.mock("./fileOperationsClient", () => ({ transferEntry: vi.fn() }));

function file(name: string): DirectoryEntry {
  return { name, path: "D:\\src\\" + name, kind: "file", size: 10, modifiedUnixMs: 100, hidden: false, extension: null };
}

it("keeps failed and retained sources on the cut clipboard and invalidates only changed paths", async () => {
  const [a, b, c, d] = [file("a"), file("b"), file("c"), file("d")] as const;
  const cut: FileClipboardState = { mode: "move", entries: [a, b, c, d] };
  const report: TransferReport = {
    outcome: "moved", source: a.path, destination: "E:\\dst\\a", sourceRetained: false, warning: null, replaced: false,
  };
  vi.mocked(transferEntry).mockResolvedValueOnce(report)
    .mockResolvedValueOnce({ ...report, source: b.path, destination: "E:\\dst\\b", sourceRetained: true, warning: "source still exists" })
    .mockRejectedValueOnce(new Error("conflict"))
    .mockResolvedValueOnce({ ...report, source: d.path, destination: "E:\\dst\\d", sourceRetained: true, outcome: "skipped" });
  const result = await transferClipboardEntries(cut, "E:\\dst");
  expect(result).toEqual({
    completed: 1, retained: [b, c, d], messages: ["source still exists", "conflict"],
    changedPaths: ["E:\\dst\\a", a.path, "E:\\dst\\b"],
  });
  const newer: FileClipboardState = { mode: "copy", entries: [c] };
  for (const [current, expected] of [[cut, { ...cut, entries: result.retained }], [newer, newer], [null, null]] as const) {
    finishClipboardMove((update) => {
      expect(typeof update === "function" ? update(current) : update).toEqual(expected);
    }, cut, result.retained);
  }
});
