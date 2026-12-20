// Translation Adapter — Chrome built-in Language Detector + Translator APIs
// Groundwork for multilingual chat support (v2.5). Translates non-English chat
// messages to English so the existing MiniLM/lexicon/Nano pipeline keeps
// working; the ORIGINAL text always stays available for topics/emotes/display.
//
// Design constraints established by the translator spike
// (.planning/research/translator-spike-findings.md):
//   - Translator.create() REQUIRES a user gesture while a pair's model is
//     'downloadable' — createTranslator() must be called from a click handler.
//   - After a pair is downloaded, create() needs no gesture and is ~0ms, so
//     instances are cached per source language for the session.
//   - LanguageDetector availability is unreliable in the wild — every path
//     degrades silently and the sidebar must not hard-depend on it.
//
// All browser APIs (LanguageDetector/Translator) are touched only inside
// functions, and test doubles can be injected, so this module imports cleanly
// in Node.js tests (same pattern as encoder-adapter.js).
//
// Target language is 'en' for v1: the analysis pipeline (MiniLM prototypes,
// lexicon word lists, Nano prompts) is English-tuned.

const TARGET_LANGUAGE = 'en';

// Injected test doubles (null in the browser — globals are used instead).
let _LanguageDetectorForTest = null;
let _TranslatorForTest = null;

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

let initialized = false;
let detectorInstance = null;
let detectorAvailability = null; // 'unavailable' | 'downloadable' | 'downloading' | 'available' | null (unknown)
const translatorCache = new Map(); // sourceLang -> { instance, availability }

// ---------------------------------------------------------------------------
// Internals
// ---------------------------------------------------------------------------

function detectorApi() {
  return _LanguageDetectorForTest || (typeof LanguageDetector !== 'undefined' ? LanguageDetector : null);
}

function translatorApi() {
  return _TranslatorForTest || (typeof Translator !== 'undefined' ? Translator : null);
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Initialize the translation adapter: feature-detect the APIs and probe
 * LanguageDetector availability. Does NOT create any translator (creating a
 * downloadable pair requires a user gesture — that happens later, from a
 * click handler, via createTranslator()).
 *
 * Safe to call repeatedly; re-probes availability on each call.
 * @returns {Promise<{supported: boolean, detectorAvailability: string|null}>}
 */
export async function initTranslation() {
  const api = detectorApi();
  const tApi = translatorApi();

  if (!tApi) {
    detectorAvailability = null;
    initialized = true;
    return { supported: false, detectorAvailability: null };
  }

  try {
    detectorAvailability = api ? await api.availability() : null;
  } catch (err) {
    console.warn('[Translation] LanguageDetector.availability() failed:', err);
    detectorAvailability = null;
  }

  initialized = true;
  return { supported: true, detectorAvailability };
}

/**
 * Whether the adapter has been initialized.
 * @returns {boolean}
 */
export function isTranslationInitialized() {
  return initialized;
}

/**
 * Current snapshot of the translation subsystem state (for UI/status).
 * @returns {{ initialized: boolean, detectorAvailability: string|null, pairs: Array<{source: string, availability: string|null, ready: boolean}> }}
 */
export function getTranslationState() {
  return {
    initialized,
    detectorAvailability,
    pairs: [...translatorCache.entries()].map(([source, entry]) => ({
      source,
      availability: entry.availability,
      ready: !!entry.instance,
    })),
  };
}

/**
 * Detect the language of one message using the built-in detector.
 * Returns null whenever detection is unavailable or fails — callers must
 * treat null as "unknown, skip translation" (never throw).
 *
 * @param {string} text
 * @returns {Promise<string|null>} BCP-47 language tag (e.g. 'es') or null
 */
export async function detectLanguage(text) {
  const api = detectorApi();
  if (!api || detectorAvailability === 'unavailable') return null;
  if (typeof text !== 'string' || text.trim().length === 0) return null;

  try {
    if (!detectorInstance) detectorInstance = await api.create();
    const results = await detectorInstance.detect(text);
    return results && results[0] ? results[0].detectedLanguage : null;
  } catch (err) {
    console.warn('[Translation] detect failed:', err);
    // Detector broke mid-session — mark unavailable so callers stop trying.
    detectorAvailability = 'unavailable';
    detectorInstance = null;
    return null;
  }
}

/**
 * Probe availability for a source→en pair without creating anything.
 * @param {string} sourceLanguage BCP-47 tag
 * @returns {Promise<'available'|'downloadable'|'downloading'|'unavailable'|null>}
 */
export async function getPairAvailability(sourceLanguage) {
  const api = translatorApi();
  if (!api) return null;
  try {
    return await api.availability({ sourceLanguage, targetLanguage: TARGET_LANGUAGE });
  } catch (err) {
    console.warn('[Translation] Translator.availability() failed:', err);
    return null;
  }
}

/**
 * Create (and cache) a translator for a source→en pair.
 *
 * MUST be called from a user-gesture handler (e.g. a consent button click)
 * when the pair's availability is 'downloadable' — Chrome rejects model
 * downloads without user activation. When the pair is already 'available'
 * (downloaded previously), no gesture is needed and this is ~0ms.
 *
 * @param {string} sourceLanguage BCP-47 tag
 * @param {Function} [onProgress] - called with {loaded} (0..1) during download
 * @returns {Promise<boolean>} true when a translator instance is ready
 */
export async function createTranslator(sourceLanguage, onProgress = null) {
  const api = translatorApi();
  if (!api || !sourceLanguage || sourceLanguage === TARGET_LANGUAGE) return false;

  const cached = translatorCache.get(sourceLanguage);
  if (cached && cached.instance) return true;

  try {
    const availability = await api.availability({ sourceLanguage, targetLanguage: TARGET_LANGUAGE });
    if (availability === 'unavailable') {
      translatorCache.set(sourceLanguage, { instance: null, availability });
      return false;
    }

    const options = { sourceLanguage, targetLanguage: TARGET_LANGUAGE };
    if (onProgress) {
      options.monitor = (m) => m.addEventListener('downloadprogress', (e) => {
        try { onProgress({ loaded: e.loaded || 0 }); } catch (_) { /* progress is advisory */ }
      });
    }

    const instance = await api.create(options);
    translatorCache.set(sourceLanguage, { instance, availability });
    return true;
  } catch (err) {
    console.warn(`[Translation] createTranslator(${sourceLanguage}) failed:`, err);
    // Do not cache the failure — the next attempt (e.g. after the download
    // completes in the background) may succeed.
    return false;
  }
}

/**
 * Translate an array of texts from a known source language to English.
 * Returns the ORIGINAL text for any item that cannot be translated (no
 * instance, per-item failure) so callers never need a failure branch —
 * degraded behavior is simply "untranslated".
 *
 * @param {string[]} texts
 * @param {string} sourceLanguage BCP-47 tag of the inputs
 * @returns {Promise<string[]>} translations aligned with the input order
 */
export async function translateTexts(texts, sourceLanguage) {
  const fallback = () => [...texts];
  if (!Array.isArray(texts)) return [];
  if (sourceLanguage === TARGET_LANGUAGE) return [...texts];

  const cached = translatorCache.get(sourceLanguage);
  if (!cached || !cached.instance) return fallback();

  try {
    const out = [];
    for (const text of texts) {
      try {
        out.push(await cached.instance.translate(text));
      } catch (itemErr) {
        console.warn('[Translation] per-item translate failed:', itemErr);
        out.push(text);
      }
    }
    return out;
  } catch (err) {
    console.warn('[Translation] translateTexts failed:', err);
    return fallback();
  }
}

/**
 * Drop all cached state (instances, availability). Called on session reset /
 * settings change so a disabled feature releases its instances.
 */
export function resetTranslation() {
  initialized = false;
  detectorInstance = null;
  detectorAvailability = null;
  translatorCache.clear();
}

/**
 * Inject test doubles for the browser APIs (Node.js tests only).
 * Pass null to clear.
 * @param {{LanguageDetector?: object, Translator?: object}} apis
 */
export function _injectApisForTest({ LanguageDetector = null, Translator = null } = {}) {
  _LanguageDetectorForTest = LanguageDetector;
  _TranslatorForTest = Translator;
}

export { TARGET_LANGUAGE };
