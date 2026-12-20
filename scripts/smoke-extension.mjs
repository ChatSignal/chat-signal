/**
 * smoke-extension.mjs
 *
 * Loads the real unpacked extension in Chromium via Playwright and verifies
 * that the two resource-heavy pipelines still initialize from the extension's
 * own origin:
 *
 *   1. WASM analysis engine (extension/wasm/wasm_engine_bg.wasm)
 *   2. MiniLM encoder via Transformers.js + ONNX Runtime WASM
 *      (extension/libs/transformers/*, extension/libs/models/*)
 *
 * This is the regression guard for manifest changes that touch resource
 * loading — e.g. the removal of web_accessible_resources (resources are only
 * ever fetched from the sidebar's extension-origin context, never from web
 * pages, so WAR should be unnecessary; this test proves it).
 *
 * Usage:
 *   node scripts/smoke-extension.mjs
 *
 * Exit code 0 = smoke passed, 1 = failure (details on stderr).
 */

import { chromium } from 'playwright';
import { createHash } from 'crypto';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const EXTENSION_PATH = path.resolve(__dirname, '../extension');

const TIMEOUT_MS = 90_000;

/**
 * Deterministic extension ID for an unpacked extension: Chrome derives it from
 * the SHA-256 of the absolute path (first 32 hex chars, 0-9a-f mapped to a-p).
 * MV3 service workers are event-driven and may never wake in headless mode,
 * so this is the reliable way to resolve the chrome-extension:// origin.
 */
function extensionIdForPath(absPath) {
  const hex = createHash('sha256').update(absPath, 'utf8').digest('hex').slice(0, 32);
  return hex.replace(/[0-9a-f]/g, (c) => String.fromCharCode('a'.charCodeAt(0) + parseInt(c, 16)));
}

async function main() {
  const context = await chromium.launchPersistentContext('', {
    // Use the installed Google Chrome (channel: 'chrome') — MV3 extensions
    // work in its new headless mode, and it avoids a Playwright browser
    // download on dev machines that already have Chrome.
    channel: 'chromium', // Playwright's Chromium (branded Chrome ignores --load-extension since 137)
    headless: true,
    args: [
      `--disable-extensions-except=${EXTENSION_PATH}`,
      `--load-extension=${EXTENSION_PATH}`,
    ],
  });

  try {
    // Prefer the live service worker's URL, fall back to the deterministic
    // path-derived id (MV3 SWs are event-driven and may not start in headless).
    let extensionId = null;
    try {
      const worker = context.serviceWorkers()[0]
        ?? await Promise.race([
          context.waitForEvent('serviceworker', { timeout: 5_000 }),
          Promise.resolve(null),
        ]);
      if (worker) extensionId = new URL(worker.url()).host;
    } catch (_) { /* fall through */ }
    if (!extensionId) extensionId = extensionIdForPath(EXTENSION_PATH);
    console.log(`[smoke] extension id: ${extensionId}`);

    const page = await context.newPage();

    const pageErrors = [];
    const failedRequests = [];
    const encoderReady = { done: false };

    page.on('pageerror', (err) => pageErrors.push(String(err)));
    page.on('requestfailed', (req) => {
      const url = req.url();
      // Ignore favicon-type noise; anything from chrome-extension:// failing
      // to load is exactly what this smoke test exists to catch.
      if (url.startsWith('chrome-extension://')) {
        failedRequests.push(`${req.failure()?.errorText ?? 'unknown'} ${url}`);
      }
    });
    page.on('console', (msg) => {
      const text = msg.text();
      // encoder-adapter.js logs this after a successful warm-up inference,
      // which proves transformers.js + ORT wasm + the bundled MiniLM all
      // loaded and executed from the extension origin.
      if (text.includes('Warm-up complete')) encoderReady.done = true;
    });

    await page.goto(`chrome-extension://${extensionId}/sidebar/sidebar.html`);
    await page.waitForLoadState('domcontentloaded');

    // Wait for both pipelines (or timeout). WASM readiness is read from the
    // status line: sidebar.js sets it to 'Ready! Waiting for chat messages...'
    // only after wasm_engine.js imports, initializes, and settings load —
    // which proves the WASM engine loaded from the extension origin.
    const start = Date.now();
    let statusText = '';
    while (Date.now() - start < TIMEOUT_MS && !(encoderReady.done && statusText.startsWith('Ready!'))) {
      await page.waitForTimeout(500);
      statusText = (await page.locator('#status-text').textContent().catch(() => '')) ?? '';
    }

    const results = {
      encoderReady: encoderReady.done,
      sidebarReady: statusText.startsWith('Ready!'),
      statusText: statusText.trim(),
      pageErrors,
      failedRequests,
    };

    console.log('[smoke] results:', JSON.stringify(results, null, 2));

    const failures = [];
    if (!results.sidebarReady) failures.push(`WASM engine/settings did not reach ready state (status: "${results.statusText}")`);
    if (!results.encoderReady) failures.push('encoder did not signal ready (Transformers.js/ORT/MiniLM load failed)');
    if (results.failedRequests.length > 0) failures.push(`failed extension-origin requests: ${results.failedRequests.join('; ')}`);
    if (results.pageErrors.length > 0) failures.push(`uncaught page errors: ${results.pageErrors.join('; ')}`);

    if (failures.length > 0) {
      console.error('[smoke] FAILED:\n  - ' + failures.join('\n  - '));
      process.exitCode = 1;
    } else {
      console.log('[smoke] PASSED — WASM engine + encoder initialized from extension origin (no WAR required)');
    }
  } finally {
    await context.close();
  }
}

main().catch((err) => {
  console.error('[smoke] crashed:', err);
  process.exitCode = 1;
});
