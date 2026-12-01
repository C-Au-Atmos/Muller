import { expect, test } from "@playwright/test";
import { installAlbumDirectoryMock } from "./helpers/albumDirectoryMock";

test("replacing a pending directory query releases its late native session", async ({ page }) => {
  await installAlbumDirectoryMock(page, 128);
  await page.goto("/");
  const grid = page.locator(".directory-list-viewport").first();
  await expect(grid.getByText("image-0.cr3", { exact: true })).toBeVisible();

  const oldSession = 999_031;
  const closed = await page.evaluateHandle((sessionId) => {
    type Payload = { sessionId?: number; onEvent?: { onmessage(event: unknown): void } };
    const runtime = window as unknown as { __TAURI_INTERNALS__: { invoke(command: string, args: Payload): unknown } };
    const bridge = runtime.__TAURI_INTERNALS__;
    const invoke = bridge.invoke.bind(bridge);
    let pending: Payload["onEvent"];
    let released = false;
    let read = false;
    bridge.invoke = (command, args) => {
      if (command === "start_directory_query" && !pending) {
        pending = args.onEvent;
        return Promise.resolve({ taskId: sessionId });
      }
      if (args?.sessionId === sessionId) {
        if (command === "close_directory_session") released = true;
        if (command === "read_directory_page") read = true;
      }
      return invoke(command, args);
    };
    return {
      finish: () => pending?.onmessage({
        type: "ready", taskId: sessionId, sessionId, path: "D:\\Departed", parent: null, totalEntries: 1,
      }),
      getResult: () => ({ released, read }),
    };
  }, oldSession);
  const refresh = page.getByRole("button", { name: "Refresh", exact: true }).first();
  await refresh.click();
  await refresh.click();
  await expect(grid.getByText("image-0.cr3", { exact: true })).toBeVisible();
  await closed.evaluate(handle => handle.finish());
  await expect.poll(() => closed.evaluate(handle => handle.getResult())).toEqual({ released: true, read: false });
  await expect(grid).toHaveAttribute("aria-rowcount", "128");
});

test("native drag resolves the entire selection when most pages have never been loaded", async ({ page }) => {
  await installAlbumDirectoryMock(page, 512);
  await page.goto("/");
  const grid = page.locator(".directory-list-viewport").first();
  await expect(grid.getByText("image-0.cr3", { exact: true })).toBeVisible();
  const drag = await page.evaluateHandle(() => {
    type Payload = { request?: { positions: number[] }; item?: string[] };
    const runtime = window as unknown as { __TAURI_INTERNALS__: { invoke(command: string, args: Payload): unknown } };
    const bridge = runtime.__TAURI_INTERNALS__;
    const invoke = bridge.invoke.bind(bridge);
    let requested: number[] = [];
    let paths: string[] = [];
    bridge.invoke = (command, args) => {
      if (command === "resolve_directory_entries") {
        requested = args.request?.positions ?? [];
        return Promise.resolve(requested.map(position => ({
          path: `D:\\Pictures\\image-${position}.${position === 0 ? "cr3" : position === 1 ? "gif" : "png"}`,
          kind: "file",
        })));
      }
      if (command === "plugin:drag|start_drag") {
        paths = args.item ?? [];
        return Promise.resolve(null);
      }
      return invoke(command, args);
    };
    return () => ({ requested: requested.length, count: paths.length, first: paths[0], last: paths.at(-1) });
  });
  await grid.focus();
  await page.keyboard.press("Control+a");
  await grid.locator(".directory-drag-label").first().evaluate(label => {
    label.dispatchEvent(new DragEvent("dragstart", { bubbles: true, cancelable: true, dataTransfer: new DataTransfer() }));
  });
  await expect.poll(() => drag.evaluate(read => read())).toEqual({
    requested: 512, count: 512, first: "D:\\Pictures\\image-0.cr3", last: "D:\\Pictures\\image-511.png",
  });
});
