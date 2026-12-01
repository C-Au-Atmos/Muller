import { expect, test } from "@playwright/test";
import { installAlbumDirectoryMock } from "./helpers/albumDirectoryMock";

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
