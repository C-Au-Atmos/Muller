import { expect, test } from "@playwright/test";
import { installAlbumDirectoryMock } from "./helpers/albumDirectoryMock";

test("repeated jumps through 100,000 entries reload evicted pages and retain the focused entry", async ({ page }, testInfo) => {
  await installAlbumDirectoryMock(page, 100_000);
  await page.goto("/");
  const grid = page.locator(".directory-list-viewport").first();
  await grid.getByText("image-0.cr3", { exact: true }).click();
  const reads = await page.evaluateHandle(() => {
    const offsets: number[] = [];
    const bridge = (window as unknown as { __TAURI_INTERNALS__: {
      invoke(command: string, args: { offset?: number }): unknown;
    } }).__TAURI_INTERNALS__;
    const invoke = bridge.invoke.bind(bridge);
    bridge.invoke = (command, args) => {
      if (command === "read_directory_page" && args.offset !== undefined) offsets.push(args.offset);
      return invoke(command, args);
    };
    return offsets;
  });
  const positions = [10_000, 90_000, 20_000, 80_000, 30_000, 70_000, 40_000, 60_000, 50_000, 95_000, 15_000, 55_000, 10_000, 0];
  const timings = await grid.evaluate(async (element, jumps) => {
    const first = element.querySelector<HTMLElement>(".directory-row");
    if (!first) throw new Error("Missing directory row");
    const rowHeight = first.getBoundingClientRect().height;
    const durations: number[] = [];
    for (const position of jumps) {
      const start = performance.now();
      element.scrollTop = position * rowHeight;
      const target = position === 0 ? "image-0.cr3" : `image-${position}.png`;
      while (!Array.from(element.querySelectorAll(".directory-drag-label")).some(row => row.textContent === target)) {
        if (performance.now() - start > 4_000) throw new Error(`Timed out waiting for ${target}`);
        await new Promise(requestAnimationFrame);
      }
      durations.push(performance.now() - start);
    }
    return durations;
  }, positions);
  const offsets = await reads.jsonValue();
  expect(offsets.filter(offset => offset === 9_984).length).toBeGreaterThanOrEqual(2);
  expect(offsets).not.toContain(0);
  await expect(grid.getByRole("row", { name: /image-0\.cr3/ })).toHaveAttribute("aria-selected", "true");
  await testInfo.attach("directory-jump-timings.json", {
    body: JSON.stringify({ positions, timingsMs: timings, offsets }), contentType: "application/json",
  });
});

test("scroll jumps retain row silhouettes until directory pages arrive", async ({ page }, testInfo) => {
  await installAlbumDirectoryMock(page, 100_000);
  await page.goto("/");
  const grid = page.locator(".directory-list-viewport").first();
  await expect(grid).toHaveAttribute("aria-rowcount", "100000");
  await page.evaluate(() => {
    const runtime = window as unknown as { __TAURI_INTERNALS__: { invoke: (cmd: string, args: unknown) => unknown } };
    const bridge = runtime.__TAURI_INTERNALS__;
    const invoke = bridge.invoke.bind(bridge);
    bridge.invoke = async (cmd, args) => {
      if (cmd === "read_directory_page") await new Promise(resolve => setTimeout(resolve, 350));
      return invoke(cmd, args);
    };
  });
  for (const index of [80_000, 10_000, 95_000]) {
    const covered = await grid.evaluate((element, position) => {
      element.scrollTop = position * 32;
      const y = element.getBoundingClientRect().top + 18;
      return Array.from(element.querySelectorAll(".directory-scroll-placeholder")).some(placeholder => {
        const bounds = placeholder.getBoundingClientRect();
        return bounds.top <= y && bounds.bottom >= y && getComputedStyle(placeholder).backgroundImage.includes("gradient");
      });
    }, index);
    expect(covered).toBe(true);
    await expect(grid.locator(".is-placeholder").first()).toBeAttached();
    if (index === 80_000) await grid.screenshot({ path: testInfo.outputPath("scroll-preview.png") });
    await expect(grid.getByText(`image-${index}.png`, { exact: true })).toBeVisible();
    expect(await grid.locator(".directory-row").count()).toBeLessThan(100);
  }
});
