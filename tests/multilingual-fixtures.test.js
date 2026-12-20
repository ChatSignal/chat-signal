import assert from 'node:assert/strict';
import { describe, it, after } from 'node:test';
import { readFileSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

// Fixture replay for the multilingual translation pipeline (v2.5 Phase 20):
// a realistic multilingual batch flows through the composed pure pipeline —
// enrichMessagesWithTranslation -> buildAnalysisView -> restoreOriginalSamples —
// with injected test doubles for the built-in APIs, mirroring the
// nano-batches fixture pattern.

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const fixture = JSON.parse(readFileSync(path.join(__dirname, 'fixtures/multilingual-batches.json'), 'utf8'));

const { _injectApisForTest, resetTranslation } = await import('../extension/sidebar/translation-adapter.js');

const originalWindow = globalThis.window;
const originalDocument = globalThis.document;
const originalTestFlag = globalThis.__CHAT_SIGNAL_RADAR_TEST__;

async function loadSidebar() {
  globalThis.__CHAT_SIGNAL_RADAR_TEST__ = true;
  // Minimal DOM stub — the sidebar module touches element lookups at import.
  const el = () => ({ classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, textContent: '', value: '', checked: false, addEventListener() {}, appendChild() {}, innerHTML: '', style: {} });
  globalThis.document = {
    readyState: 'complete',
    addEventListener: () => {},
    getElementById: () => null,
    createElement: el,
    body: { appendChild() {} },
  };
  globalThis.window = { location: { hostname: 'localhost', href: 'https://localhost/' } };
  await import(`../extension/sidebar/sidebar.js?test=${Date.now()}-${Math.random()}`);
  return globalThis.ChatSignalRadarSidebar;
}

after(() => {
  globalThis.window = originalWindow;
  globalThis.document = originalDocument;
  globalThis.__CHAT_SIGNAL_RADAR_TEST__ = originalTestFlag;
});

describe('multilingual-batches fixture replay (v2.5 Phase 20)', () => {
  const detectorMap = fixture.expectedDetector;

  function injectApis({ translatorAvailability = 'available' } = {}) {
    resetTranslation();
    _injectApisForTest({
      LanguageDetector: {
        availability: async () => 'available',
        create: async () => ({
          detect: async (text) => (detectorMap[text] ? [{ detectedLanguage: detectorMap[text], confidence: 0.9 }] : [{ detectedLanguage: 'en', confidence: 0.5 }]),
        }),
      },
      Translator: {
        availability: async () => translatorAvailability,
        create: async () => ({ translate: async (t) => `[en] ${t}` }),
      },
    });
  }

  it('every fixture text is covered by the detector map', () => {
    for (const batch of fixture.batches) {
      for (const msg of batch.messages) {
        assert.ok(detectorMap[msg.text] !== undefined, `detector map missing: ${msg.text}`);
      }
    }
  });

  for (const batch of fixture.batches) {
    it(`batch "${batch.name}": enrich -> analysis view -> restore`, async () => {
      const h = await loadSidebar();
      injectApis();

      const enriched = await h.enrichMessagesWithTranslation(batch.messages, null);

      // Every message carries a language; English messages stay untranslated.
      for (const msg of enriched) {
        assert.ok(typeof msg.lang === 'string', `missing lang for ${msg.id}`);
        const expected = detectorMap[msg.text];
        assert.equal(msg.lang, expected);
        if (expected === 'en') {
          assert.equal(msg.translatedText, null);
        } else {
          assert.match(msg.translatedText, /^\[en\] /);
        }
        // Original preserved for topics/display.
        assert.equal(msg.text, batch.messages.find((m) => m.id === msg.id).text);
      }

      // Analysis view: translated text for analysis, originals mapped back.
      const { analysisMessages, translatedToOriginal } = h.buildAnalysisView(enriched);
      const esMsg = enriched.find((m) => m.lang === 'es');
      if (esMsg) {
        assert.equal(analysisMessages.find((m) => m.id === esMsg.id).text, esMsg.translatedText);
        assert.equal(translatedToOriginal.get(esMsg.translatedText), esMsg.text);
      }

      // Restoration returns the user's own words for display surfaces.
      const buckets = [{ label: 'Questions', count: 1, sample_messages: enriched.filter((m) => m.translatedText).map((m) => m.translatedText) }];
      const restored = h.restoreOriginalSamples(buckets, translatedToOriginal);
      for (const sample of restored[0].sample_messages) {
        const original = batch.messages.find((m) => m.text === sample);
        assert.ok(original, `restored sample not an original: ${sample}`);
      }
    });

    it(`batch "${batch.name}": downloadable pair degrades to untranslated originals`, async () => {
      const h = await loadSidebar();
      injectApis({ translatorAvailability: 'downloadable' });

      const enriched = await h.enrichMessagesWithTranslation(batch.messages, null);
      for (const msg of enriched) {
        assert.equal(msg.translatedText, null);
        assert.equal(msg.text, batch.messages.find((m) => m.id === msg.id).text);
      }
    });
  }

  it('hint fallback: with detection unavailable, the hint language drives enrichment', async () => {
    const h = await loadSidebar();
    resetTranslation();
    _injectApisForTest({
      LanguageDetector: { availability: async () => 'unavailable', create: async () => { throw new Error('Model not available'); } },
      Translator: {
        availability: async () => 'available',
        create: async () => ({ translate: async (t) => `[en] ${t}` }),
      },
    });

    const batch = fixture.batches[0];
    const enriched = await h.enrichMessagesWithTranslation(batch.messages, 'es');
    for (const msg of enriched) {
      assert.equal(msg.lang, 'es'); // hint applied to every message
      assert.match(msg.translatedText, /^\[en\] /);
    }
  });
});
