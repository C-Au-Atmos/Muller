import { chromium } from "playwright";
import { performance } from "node:perf_hooks";

// Run against an isolated desktop build with WebView2 remote debugging enabled.
// The fixture must contain only numbered .txt files. No fixture data is modified.
const [endpoint, path, expectedCount] = process.argv.slice(2);
if (!endpoint || !path || !Number(expectedCount)) throw new Error("Expected CDP URL, fixture path and file count");
const browser = await chromium.connectOverCDP(endpoint);
try {
  const page = browser.contexts()[0].pages().find(page => page.url().includes("tauri.localhost"));
  if (!page) throw new Error("Missing Muller desktop page");
  await page.reload();
  const filter = page.getByRole("button", { name: /^(Filters|筛选器)$/ });
  const box = await filter.boundingBox();
  if (!box) throw new Error("Browse filter button unavailable");
  await page.evaluate(() => {
    window.clickProbe = { inputs: [], frames: [], eventTimes: [], processing: [] };
    window.addEventListener("click", event => {
      if (!event.isTrusted) return;
      const start = event.timeStamp;
      window.clickProbe.inputs.push(performance.now() - start);
      requestAnimationFrame(() => requestAnimationFrame(() => window.clickProbe.frames.push(performance.now() - start)));
    }, true);
    new PerformanceObserver(list => {
      for (const event of list.getEntries()) {
        if (event.name !== "click") continue;
        window.clickProbe.eventTimes.push(event.duration);
        window.clickProbe.processing.push(event.processingEnd - event.processingStart);
      }
    }).observe({ type: "event", durationThreshold: 16 });
  });
  const host = [], disk = [], dispatch = [];
  for (let i = 0; i < 40; i++) {
    const operation = page.evaluate(async ({ path, expectedCount }) => {
      const invoke = window.__TAURI_INTERNALS__.invoke;
      const start = performance.now();
      const scan = invoke("list_directory_extensions", { path }).then(result => {
        if (result.length !== 1 || result[0].count !== Number(expectedCount)) throw new Error("Incorrect histogram");
        return performance.now() - start;
      });
      const ping = invoke("get_close_behavior").then(() => performance.now() - start);
      return Promise.all([ping, scan]);
    }, { path, expectedCount });
    const start = performance.now();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    dispatch.push(performance.now() - start);
    const [ping, scan] = await operation;
    host.push(ping);
    disk.push(scan);
    await page.waitForTimeout(75);
  }
  await page.waitForTimeout(300);
  const data = await page.evaluate(() => window.clickProbe);
  function summarize(samples) {
    const values = samples.toSorted((a, b) => a-b);
    const summary = { count: values.length };
    for (const percentile of [50, 95, 99, 100]) {
      const index = Math.ceil(values.length * percentile / 100) - 1;
      summary["p" + percentile] = values.length ? Math.round(values[index]) : null;
    }
    return summary;
  }
  console.log(Object.fromEntries(Object.entries({ host, disk, dispatch, ...data }).map(([k,v]) => [k,summarize(v)])));
  if (data.inputs.length !== 40 || data.frames.length !== 40) throw new Error("Missing click or frame callback");

  // Model outstanding filter requests when storage cannot keep up with input.
  // An unrelated native command must still complete while disk work is pending.
  const burst = await page.evaluate(async ({ path, expectedCount }) => {
    const invoke = window.__TAURI_INTERNALS__.invoke;
    let finished = 0;
    const start = performance.now();
    const scans = Array.from({ length: 32 }, async () => {
      const result = await invoke("list_directory_extensions", { path });
      if (result.length !== 1 || result[0].count !== Number(expectedCount)) throw new Error("Incorrect burst histogram");
      finished++;
    });
    await invoke("get_close_behavior");
    const finishedAtPing = finished;
    const pingMs = Math.round(performance.now() - start);
    await Promise.all(scans);
    return { finishedAtPing, pingMs, totalMs: Math.round(performance.now() - start) };
  }, { path, expectedCount });
  console.log("32-request burst", burst);
  if (burst.finishedAtPing === 32) throw new Error("Native status request queued behind the entire scan burst");
} finally {
  await browser.close();
}
