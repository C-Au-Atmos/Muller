import { describe, expect, it } from "vitest";

import {
  selectInitialDirectory,
  type LogicalDrive,
  type ShellLocation,
} from "./windowsNavigationClient";

const drives: LogicalDrive[] = [{
  path: "E:\\",
  label: "Data",
  fileSystem: "NTFS",
  driveType: "fixed",
  totalBytes: null,
  freeBytes: null,
}];

describe("Windows initial directory", () => {
  it("prefers the user profile over other shell locations and drives", () => {
    const locations: ShellLocation[] = [
      { id: "desktop", label: "Desktop", path: "C:\\Users\\Ada\\Desktop" },
      { id: "profile", label: "Profile", path: "C:\\Users\\Ada" },
    ];
    expect(selectInitialDirectory(locations, drives)).toBe("C:\\Users\\Ada");
  });

  it("falls back to a usable drive and then the This PC sentinel", () => {
    expect(selectInitialDirectory([], drives)).toBe("E:\\");
    expect(selectInitialDirectory([], [])).toBe("");
  });
});
