/**
 * translator-spike.mjs
 *
 * Feasibility spike for multilingual chat support, following the
 * nano-spike-oneshot.js pattern: drive the REAL browser (branded Chrome — the
 * built-in AI stack ships there; Playwright's vanilla Chromium build does not
 * have the on-device models) through the Language Detector + Translator APIs
 * against a multilingual chat fixture set, and record:
 *
 *   - API availability (detector + per-language-pair translator)
 *   - what creating a translator triggers (model download progress/timing)
 *   - per-message detection and translation latency
 *   - translation quality on realistic chat text (slang, emotes, mixed)
 *
 * Downloads during the spike: the language-detector model + the es→en and
 * ja→en translator models land in a THROWAWAY browser profile (fresh temp
 * user-data-dir), not the daily profile.
 *
 * Usage:
 *   node scripts/translator-spike.mjs
 *
 * Output: summary to stdout, full JSON to /tmp/chat-signal-translator-spike.json
 * Exit 0 on spike completion (regardless of API availability — this is a
 * measurement, not a pass/fail test).
 */

import { chromium } from 'playwright';
import { writeFileSync, readFileSync, mkdirSync } from 'fs';
import { tmpdir } from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PAGE_TEMPLATE = path.join(__dirname, 'translator-spike-page.html');
const OUT_JSON = path.join(tmpdir(), 'chat-signal-translator-spike.json');
const TIMEOUT_MS = 600_000; // per-pair cap: includes the model download

// Multilingual live-chat fixtures: the 4 buckets (question / bug / request /
// general) in 5 non-English languages + English controls + slang/emote mixes.
const FIXTURES = [
  { lang: 'es', text: '¿cómo funciona esto?' },
  { lang: 'es', text: 'no me funciona el stream' },
  { lang: 'es', text: 'por favor agrega esa función' },
  { lang: 'es', text: 'vamos que se puede' },
  { lang: 'es', text: 'esto está roto' },
  { lang: 'fr', text: 'comment ça marche ?' },
  { lang: 'fr', text: 'ça ne marche pas pour moi' },
  { lang: 'fr', text: "est-ce qu'on peut avoir cette fonctionnalité ?" },
  { lang: 'fr', text: 'trop bien ce stream' },
  { lang: 'de', text: 'wie funktioniert das?' },
  { lang: 'de', text: 'bei mir funktioniert es nicht' },
  { lang: 'de', text: 'könntet ihr das bitte hinzufügen?' },
  { lang: 'ja', text: 'これはどうやって動くの？' },
  { lang: 'ja', text: '動かないんだけど' },
  { lang: 'ja', text: 'この機能を追加してほしい' },
  { lang: 'ja', text: 'すごい！' },
  { lang: 'pt', text: 'como funciona isso?' },
  { lang: 'pt', text: 'não está funcionando pra mim' },
  { lang: 'en', text: 'how does this work?' },
  { lang: 'en', text: 'not working for me' },
  { lang: 'en', text: 'can you add this feature?' },
  { lang: 'en', text: 'LETS GOOO' },
  { lang: 'mix', text: 'KEKW poggers esto está roto' },
  { lang: 'mix', text: 'jajajaja no me funciona' },
  { lang: 'mix', text: 'GG めっちゃすごい' },
];

async function runOnce({ headless }) {
  // Fixed profile dir: model downloads accumulate across spike runs instead of
  // re-downloading every time. Disposable — delete /tmp/cs-spike-profile to reset.
  const profileDir = '/tmp/cs-spike-profile';
  mkdirSync(profileDir, { recursive: true });
  let postWarmup = null;

  // Inject the fixture set into the page (replaces the template marker).
  let html = readFileSync(PAGE_TEMPLATE, 'utf8');
  const fixturesJs = JSON.stringify(FIXTURES);
  html = html.replace('{{FIXTURES}}', fixturesJs);

  const pageFile = path.join(profileDir, 'spike.html');
  writeFileSync(pageFile, html);

  const context = await chromium.launchPersistentContext(profileDir, {
    channel: 'chrome', // branded Chrome — carries the built-in AI stack
    headless,
    timeout: 60_000,
    args: ['--no-first-run', '--no-default-browser-check', '--hide-crash-restore-bubble'],
    // Playwright's default automation args include --disable-component-update
    // and --disable-background-networking, which silently prevent Chrome's
    // component updater from delivering the on-device AI models (language
    // detection, translation) — every built-in AI API then reports
    // unavailable or stalls on create(). Re-enable them for this spike.
    ignoreDefaultArgs: ['--disable-component-update', '--disable-background-networking'],
  });
  try {
    const page = context.pages()[0] || (await context.newPage());
    page.on('pageerror', (e) => console.log(`[spike][pageerror] ${e}`));
    page.on('console', (m) => console.log(`[spike][console] ${m.text()}`));
    await page.goto(`file://${pageFile}`);

    const start = Date.now();
    let result = null;
    let lastProgress = '';

    // Drive the gesture flow: click each pair's button, wait for that pair to
    // finish (success or error), then click the next. Each Playwright click is
    // a trusted user activation — exactly what Translator.create() demands.
    const clickPair = async (buttonId, key) => {
      try {
        await page.bringToFront(); // background windows can throttle downloads
        await page.click(`#${buttonId}`, { timeout: 10_000 });
      } catch (e) {
        console.log(`[spike] ${key}: click failed: ${String(e).slice(0, 120)}`);
        return;
      }
      await page.click(`#${buttonId}`);
      const s0 = Date.now();
      while (Date.now() - s0 < TIMEOUT_MS) {
        const st = await page.evaluate((k) => {
          const R = window.__SPIKE_RESULT__;
          const t = R.translators[k];
          if (!t) return { state: 'missing' };
          if (t.error || t.createSucceeded) return { state: 'done', downloads: t.downloads };
          return { state: 'working', downloads: t.downloads, availability: t.availability };
        }, key).catch((e) => ({ state: 'poll-error', err: String(e).slice(0, 100) }));
        const tick = `${key}: ${st.state}${st.downloads ? ` dl=[${st.downloads.join(',')}]` : ''}`;
        if (tick !== lastProgress) { lastProgress = tick; console.log(`[spike] ${tick} (${Math.round((Date.now() - s0) / 1000)}s)`); }
        if (st.state === 'done' || st.state === 'missing') return;
        await page.waitForTimeout(1_000);
      }
      console.log(`[spike] ${key}: pair timeout`);
    };

    // Component warm-up: the "Optimization Guide On Device Models" component
    // delivers Chrome's on-device AI models (language detection, translation).
    // In a fresh profile it starts at 0.0.0.0 / "New" and every built-in AI
    // API that needs those models reports unavailable or stalls. Poll until it
    // materializes, nudging its Check-for-update button once.
    try {
      const compPage = await context.newPage();
      await compPage.goto('chrome://components/', { timeout: 15_000 });

      const readComponent = () => compPage.evaluate(() => {
        const blobs = [];
        const walk = (root) => {
          for (const el of root.querySelectorAll('*')) if (el.shadowRoot) walk(el.shadowRoot);
          for (const el of root.querySelectorAll('[class*=component]')) {
            const txt = (el.innerText || '').replace(/\s+/g, ' ').trim();
            if (/Optimization Guide On Device/i.test(txt) && txt.length < 400) blobs.push(txt);
          }
        };
        walk(document);
        return [...new Set(blobs)];
      }).catch(() => []);

      const versionOf = (blobs) => {
        for (const b of blobs) { const m = b.match(/Version:\s*([\d.]+)/); if (m) return m[1]; }
        return null;
      };

      let blobs = await readComponent();
      let version = versionOf(blobs);
      console.log(`[spike] on-device-models component version: ${version ?? '?'} (Status: ${/New/i.test(blobs.join(' ')) ? 'New' : 'known'})`);

      if (version === '0.0.0.0' || !version) {
        // Nudge: click this component's Check-for-update button (WebUI handlers
        // don't gate on event.isTrusted, so an el.click() from the page works).
        await compPage.evaluate(() => {
          const clickUpdate = (root) => {
            for (const el of root.querySelectorAll('*')) if (el.shadowRoot) clickUpdate(el.shadowRoot);
            for (const el of root.querySelectorAll('[class*=component]')) {
              const txt = (el.innerText || '').replace(/\s+/g, ' ').trim();
              if (/Optimization Guide On Device/i.test(txt)) {
                const btn = el.querySelector('button, cr-button');
                if (btn) { btn.click(); return true; }
              }
            }
            return false;
          };
          clickUpdate(document);
        }).catch(() => {});
        console.log('[spike] nudged Check-for-update on the on-device-models component');
      }

      const warmStart = Date.now();
      while ((!version || version === '0.0.0.0') && Date.now() - warmStart < 480_000) {
        await compPage.waitForTimeout(20_000);
        await compPage.reload({ timeout: 15_000 }).catch(() => {});
        await compPage.waitForTimeout(2_000);
        blobs = await readComponent();
        version = versionOf(blobs);
        console.log(`[spike] warmup poll: version=${version ?? '?'} (${Math.round((Date.now() - warmStart) / 1000)}s)`);
        if (version && version !== '0.0.0.0') break;
      }
      console.log(`[spike] warmup finished: version=${version ?? 'never materialized'}`);

      // Component-level download of the per-pair TranslateKit models. The
      // API-triggered download (Translator.create with gesture) has been
      // stalling in this automation context; nudging the components directly
      // decouples model delivery from the API path so the spike can measure
      // what actually matters: translation quality and latency.
      const nudgeAndPoll = async (namePattern, maxMs = 480_000) => {
        const read = () => compPage.evaluate((pat) => {
          const blobs = [];
          const walk = (root) => {
            for (const el of root.querySelectorAll('*')) if (el.shadowRoot) walk(el.shadowRoot);
            for (const el of root.querySelectorAll('[class*=component]')) {
              const txt = (el.innerText || '').replace(/\s+/g, ' ').trim();
              if (new RegExp(pat, 'i').test(txt) && txt.length < 400) blobs.push(txt);
            }
          };
          walk(document);
          return [...new Set(blobs)];
        }, namePattern).catch(() => []);

        const clickCheck = () => compPage.evaluate((pat) => {
          const clickIn = (root) => {
            for (const el of root.querySelectorAll('*')) if (el.shadowRoot) clickIn(el.shadowRoot);
            for (const el of root.querySelectorAll('[class*=component]')) {
              const txt = (el.innerText || '').replace(/\s+/g, ' ').trim();
              if (new RegExp(pat, 'i').test(txt)) {
                const btn = el.querySelector('button, cr-button');
                if (btn) { btn.click(); return true; }
              }
            }
            return false;
          };
          return clickIn(document);
        }, namePattern).catch(() => false);

        await clickCheck();
        const t0 = Date.now();
        let blobs = await read();
        let ver = null;
        for (const b of blobs) { const m = b.match(/Version:\s*([\d.]+)/); if (m) ver = m[1]; }
        while ((!ver || ver === '0.0.0.0') && Date.now() - t0 < maxMs) {
          await compPage.waitForTimeout(20_000);
          await compPage.reload({ timeout: 15_000 }).catch(() => {});
          await compPage.waitForTimeout(2_000);
          await clickCheck();
          blobs = await read();
          for (const b of blobs) { const m = b.match(/Version:\s*([\d.]+)/); if (m) ver = m[1]; }
          console.log(`[spike] component [${namePattern}]: version=${ver ?? '?'} (${Math.round((Date.now() - t0) / 1000)}s)`);
        }
        return ver;
      };

      for (const pat of ['TranslateKit en-es', 'TranslateKit en-ja']) {
        const ver = await nudgeAndPoll(pat);
        console.log(`[spike] component [${pat}] final version: ${ver ?? 'never materialized'}`);
      }
      await compPage.close();

      // Post-warmup: re-check the detector (the page-load check ran before the
      // component arrived) and, if it's now obtainable, run detection here.
      postWarmup = await page.evaluate(async () => {
        const out = { availability: null, createError: null, results: [] };
        try {
          out.availability = await LanguageDetector.availability();
          if (out.availability !== 'unavailable') {
            const d = await LanguageDetector.create();
            for (const f of window.__FIXTURES__) {
              const s0 = performance.now();
              const res = await d.detect(f.text);
              out.results.push({
                lang: f.lang, text: f.text,
                top: res[0] ? { language: res[0].detectedLanguage, confidence: +res[0].confidence.toFixed(3) } : null,
                ms: +(performance.now() - s0).toFixed(1),
              });
            }
          }
        } catch (e) { out.createError = String(e && e.message || e); }
        return out;
      }).catch((e) => ({ createError: String(e).slice(0, 100) }));
      console.log(`[spike] detector post-warmup availability=${postWarmup.availability ?? '?'}${postWarmup.createError ? ` error=${postWarmup.createError}` : ` results=${postWarmup.results.length}`}`);
    } catch (e) {
      console.log(`[spike] warmup probe failed: ${String(e).slice(0, 120)}`);
    }

    const overallStart = Date.now();
    while (Date.now() - overallStart < 60_000) {
      const state = await page.evaluate(() => window.__SPIKE_RESULT__?.progress).catch(() => null);
      if (state !== lastProgress) { lastProgress = state; console.log(`[spike] ${state} (${Math.round((Date.now() - overallStart) / 1000)}s)`); }
      if (state === 'awaiting-button-clicks') break;
      await page.waitForTimeout(1_000);
    }

    // Environment probe: what does chrome://components say about the
    // language-detection / translate components? (Best-effort shadow-DOM walk.)
    try {
      const compPage = await context.newPage();
      await compPage.goto('chrome://components/', { timeout: 15_000 });
      await compPage.waitForTimeout(2_000);
      const components = await compPage.evaluate(() => {
        const out = [];
        const walk = (root) => {
          for (const el of root.querySelectorAll('*')) {
            if (el.shadowRoot) walk(el.shadowRoot);
          }
          for (const el of root.querySelectorAll('.component, .component-details, [class*=component]')) {
            const txt = (el.innerText || '').replace(/\s+/g, ' ').trim();
            if (txt && txt.length < 300 && /lang|translat|detect|on.device/i.test(txt)) out.push(txt);
          }
        };
        walk(document);
        return [...new Set(out)].slice(0, 20);
      }).catch((e) => [`probe failed: ${String(e).slice(0, 100)}`]);
      console.log('[spike] chrome://components (lang/translate entries):');
      for (const c of components) console.log(`  · ${c}`);
      await compPage.close();
    } catch (e) {
      console.log(`[spike] components probe failed: ${String(e).slice(0, 120)}`);
    }
    await page.bringToFront();

    await clickPair('go-es', 'es→en');
    await clickPair('go-ja', 'ja→en');

    // Give the detector loop a moment if it was still retrying.
    await page.waitForTimeout(2_000);
    result = await page.evaluate(() => window.__SPIKE_RESULT__).catch(() => null);
    if (result && postWarmup) result.detector.postWarmup = postWarmup;
    return { result, headless, pageErrors: [] };
  } finally {
    await context.close();
  }
}

async function main() {
  let outcome = null;

  // Headed only: the on-device AI stack is unavailable in headless Chrome
  // (verified — LanguageDetector.availability() is 'unavailable' there), and
  // Translator.create() requires a user gesture that only makes sense with a
  // visible page. A Chrome window will open briefly.
  console.log('[spike] launching headed Chrome…');
  outcome = await runOnce({ headless: false });

  const r = outcome.result;
  if (!r) {
    console.error('[spike] no result produced (timeout or page failure)');
    process.exitCode = 1;
    return;
  }
  if (!r.done) console.log('[spike] NOTE: partial results (run timed out mid-step)');

  writeFileSync(OUT_JSON, JSON.stringify(r, null, 2));

  // ---- Summary ----
  console.log(`\n[spike] Chrome: ${r.userAgent.match(/Chrome\/[\d.]+/)?.[0] ?? '?'}  secureContext=${r.isSecureContext}  mode=${outcome.headless ? 'headless' : 'headed'}`);
  console.log(`[spike] LanguageDetector present=${r.hasLanguageDetector} availability=${r.detector.availability} create=${r.timings.detectorCreateMs ?? '—'}ms`);
  if (r.detector.error) console.log(`[spike] detector ERROR: ${r.detector.error}`);

  if (r.detector.results.length) {
    console.log('\n--- detection (expected → detected (confidence) | ms) ---');
    for (const d of r.detector.results) {
      const top = d.top ? `${d.top.language} (${d.top.confidence})` : 'none';
      console.log(`  ${d.lang.padEnd(4)} ${d.text.slice(0, 34).padEnd(36)} → ${top.padEnd(20)} ${d.ms}ms`);
    }
    const ms = r.detector.results.map(d => d.ms).sort((a, b) => a - b);
    const p95 = ms[Math.min(ms.length - 1, Math.floor(ms.length * 0.95))];
    console.log(`  detection ms: min=${ms[0]} p95=${p95} max=${ms[ms.length - 1]}`);
  }
  if (r.detector.postWarmup && r.detector.postWarmup.results.length) {
    console.log('\n--- detection (post-warmup) ---');
    for (const d of r.detector.postWarmup.results) {
      const top = d.top ? `${d.top.language} (${d.top.confidence})` : 'none';
      console.log(`  ${d.lang.padEnd(4)} ${d.text.slice(0, 34).padEnd(36)} → ${top.padEnd(20)} ${d.ms}ms`);
    }
  }

  for (const [pair, t] of Object.entries(r.translators)) {
    console.log(`\n--- translator ${pair}: availability=${t.availability} create=${t.createMs ?? '—'}ms${t.downloads ? ` downloadProgress=[${t.downloads.join(',')}]` : ''}${t.error ? ` ERROR: ${t.error}` : ''}`);
    if (t.secondCreateNoGesture) console.log(`  second create (no gesture): ${JSON.stringify(t.secondCreateNoGesture)}`);
    for (const tr of (t.translations || [])) {
      console.log(`  "${tr.text.slice(0, 36)}" → "${tr.translated.slice(0, 60)}"  (${tr.ms}ms)`);
    }
  }

  console.log(`\n[spike] full JSON: ${OUT_JSON}`);
}

main().catch((e) => { console.error('[spike] crashed:', e); process.exitCode = 1; });
