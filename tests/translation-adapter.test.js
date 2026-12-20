import assert from 'node:assert/strict';
import { describe, it, beforeEach } from 'node:test';

import {
  initTranslation,
  isTranslationInitialized,
  getTranslationState,
  detectLanguage,
  getPairAvailability,
  createTranslator,
  translateTexts,
  resetTranslation,
  _injectApisForTest,
  TARGET_LANGUAGE
} from '../extension/sidebar/translation-adapter.js';

// Test doubles mirroring the real API surface used by the adapter.
function makeDetectorApi({ availability = 'available', detectError = null } = {}) {
  const createCalls = [];
  const detectCalls = [];
  return {
    createCalls,
    detectCalls,
    api: {
      availability: async () => availability,
      create: async () => {
        createCalls.push(1);
        if (detectError) throw new Error(detectError);
        return {
          detect: async (text) => {
            detectCalls.push(text);
            if (text.includes('¿') || text.startsWith('jajaja')) {
              return [{ detectedLanguage: 'es', confidence: 0.9 }, { detectedLanguage: 'en', confidence: 0.1 }];
            }
            return [{ detectedLanguage: 'en', confidence: 0.95 }];
          },
        };
      },
    },
  };
}

function makeTranslatorApi({ availability = 'available', createError = null } = {}) {
  const createCalls = [];
  const instances = [];
  return {
    createCalls,
    instances,
    api: {
      availability: async ({ sourceLanguage, targetLanguage }) => {
        assert.equal(targetLanguage, 'en');
        return availability;
      },
      create: async (options) => {
        createCalls.push(options);
        if (createError) throw new Error(createError);
        const monitor = options.monitor;
        if (monitor) {
          const fakeMonitor = { addEventListener: (evt, fn) => { if (evt === 'downloadprogress') fn({ loaded: 0.5 }); fn({ loaded: 1 }); } };
          monitor(fakeMonitor);
        }
        const instance = { translate: async (text) => `[en] ${text}` };
        instances.push(instance);
        return instance;
      },
    },
  };
}

describe('translation-adapter', () => {
  beforeEach(() => {
    resetTranslation();
    _injectApisForTest({});
  });

  describe('initTranslation', () => {
    it('reports unsupported when the Translator API is missing', async () => {
      _injectApisForTest({ Translator: null });
      const state = await initTranslation();
      assert.equal(state.supported, false);
      assert.equal(state.detectorAvailability, null);
      assert.equal(isTranslationInitialized(), true);
    });

    it('probes detector availability when the APIs exist', async () => {
      const det = makeDetectorApi({ availability: 'downloadable' });
      const tra = makeTranslatorApi();
      _injectApisForTest({ LanguageDetector: det.api, Translator: tra.api });
      const state = await initTranslation();
      assert.equal(state.supported, true);
      assert.equal(state.detectorAvailability, 'downloadable');
    });

    it('degrades to null availability when the probe throws', async () => {
      const det = { availability: async () => { throw new Error('boom'); } };
      _injectApisForTest({ LanguageDetector: det, Translator: makeTranslatorApi().api });
      const state = await initTranslation();
      assert.equal(state.supported, true);
      assert.equal(state.detectorAvailability, null);
    });
  });

  describe('detectLanguage', () => {
    it('returns the top detected language', async () => {
      const det = makeDetectorApi();
      _injectApisForTest({ LanguageDetector: det.api, Translator: makeTranslatorApi().api });
      await initTranslation();
      assert.equal(await detectLanguage('¿cómo funciona esto?'), 'es');
      assert.equal(await detectLanguage('hello world'), 'en');
      assert.equal(det.detectCalls.length, 2);
    });

    it('returns null when the detector is unavailable (no throw)', async () => {
      const det = makeDetectorApi({ availability: 'unavailable' });
      _injectApisForTest({ LanguageDetector: det.api, Translator: makeTranslatorApi().api });
      await initTranslation();
      assert.equal(await detectLanguage('¿hola?'), null);
    });

    it('returns null for empty/invalid input without calling the detector', async () => {
      const det = makeDetectorApi();
      _injectApisForTest({ LanguageDetector: det.api, Translator: makeTranslatorApi().api });
      await initTranslation();
      assert.equal(await detectLanguage(''), null);
      assert.equal(await detectLanguage('   '), null);
      assert.equal(await detectLanguage(null), null);
      assert.equal(det.detectCalls.length, 0);
    });

    it('marks the detector unavailable after a mid-session failure', async () => {
      const det = makeDetectorApi({ availability: 'available', detectError: null });
      _injectApisForTest({ LanguageDetector: det.api, Translator: makeTranslatorApi().api });
      await initTranslation();
      // First detect succeeds, then the instance starts failing.
      det.api.create = async () => { throw new Error('Model not available'); };
      resetTranslation();
      _injectApisForTest({ LanguageDetector: det.api, Translator: makeTranslatorApi().api });
      await initTranslation();
      assert.equal(await detectLanguage('¿hola?'), null);
      assert.equal(getTranslationState().detectorAvailability, 'unavailable');
    });
  });

  describe('getPairAvailability', () => {
    it('maps Translator.availability for the source→en pair', async () => {
      _injectApisForTest({ Translator: makeTranslatorApi({ availability: 'downloadable' }).api });
      assert.equal(await getPairAvailability('es'), 'downloadable');
    });

    it('returns null without a Translator API', async () => {
      _injectApisForTest({ Translator: null });
      assert.equal(await getPairAvailability('es'), null);
    });
  });

  describe('createTranslator', () => {
    it('creates, caches, and reports progress', async () => {
      const tra = makeTranslatorApi();
      _injectApisForTest({ Translator: tra.api });
      const progress = [];
      assert.equal(await createTranslator('es', (p) => progress.push(p.loaded)), true);
      assert.equal(tra.createCalls.length, 1);
      assert.equal(tra.createCalls[0].sourceLanguage, 'es');
      assert.equal(tra.createCalls[0].targetLanguage, 'en');
      assert.deepEqual(progress, [0.5, 1]);

      // Second call returns the cached instance without creating again.
      assert.equal(await createTranslator('es'), true);
      assert.equal(tra.createCalls.length, 1);
    });

    it('returns false for unavailable pairs and English source', async () => {
      const tra = makeTranslatorApi({ availability: 'unavailable' });
      _injectApisForTest({ Translator: tra.api });
      assert.equal(await createTranslator('es'), false);
      assert.equal(tra.createCalls.length, 0);
      // English source never needs a translator.
      _injectApisForTest({ Translator: makeTranslatorApi().api });
      assert.equal(await createTranslator('en'), false);
    });

    it('does not cache failures — a later attempt may succeed', async () => {
      const tra = makeTranslatorApi({ createError: 'download interrupted' });
      _injectApisForTest({ Translator: tra.api });
      assert.equal(await createTranslator('es'), false);
      assert.equal(tra.createCalls.length, 1);
      assert.equal(getTranslationState().pairs.filter(p => p.source === 'es').length, 0);

      tra.api.create = async () => ({ translate: async (t) => t });
      assert.equal(await createTranslator('es'), true);
    });
  });

  describe('translateTexts', () => {
    it('translates via the cached instance, preserving input order', async () => {
      _injectApisForTest({ Translator: makeTranslatorApi().api });
      await createTranslator('es');
      const out = await translateTexts(['uno', 'dos'], 'es');
      assert.deepEqual(out, ['[en] uno', '[en] dos']);
    });

    it('returns originals when no translator exists for the pair', async () => {
      _injectApisForTest({ Translator: makeTranslatorApi().api });
      const out = await translateTexts(['uno', 'dos'], 'fr'); // never created
      assert.deepEqual(out, ['uno', 'dos']);
    });

    it('returns originals unchanged for English source', async () => {
      _injectApisForTest({ Translator: makeTranslatorApi().api });
      await createTranslator('es');
      const out = await translateTexts(['hello'], 'en');
      assert.deepEqual(out, ['hello']);
    });

    it('falls back per-item when a single translation fails', async () => {
      const tra = makeTranslatorApi();
      _injectApisForTest({ Translator: tra.api });
      await createTranslator('es');
      // Make the instance fail on the second call only.
      let calls = 0;
      tra.instances[0].translate = async (text) => {
        calls++;
        if (calls === 2) throw new Error('transient');
        return `[en] ${text}`;
      };
      const out = await translateTexts(['uno', 'dos', 'tres'], 'es');
      assert.deepEqual(out, ['[en] uno', 'dos', '[en] tres']);
    });

    it('handles non-array input', async () => {
      assert.deepEqual(await translateTexts(null, 'es'), []);
    });
  });

  describe('getTranslationState / resetTranslation', () => {
    it('reflects cached pairs and clears on reset', async () => {
      _injectApisForTest({ Translator: makeTranslatorApi().api });
      await initTranslation();
      await createTranslator('es');
      let state = getTranslationState();
      assert.equal(state.pairs.length, 1);
      assert.equal(state.pairs[0].source, 'es');
      assert.equal(state.pairs[0].ready, true);

      resetTranslation();
      state = getTranslationState();
      assert.equal(state.pairs.length, 0);
      assert.equal(state.initialized, false);
      assert.equal(isTranslationInitialized(), false);
    });
  });

  describe('TARGET_LANGUAGE', () => {
    it('is English for v1', () => {
      assert.equal(TARGET_LANGUAGE, 'en');
    });
  });
});
