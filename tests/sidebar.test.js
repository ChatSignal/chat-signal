import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

const originalDocument = globalThis.document;
const originalWindow = globalThis.window;
const originalChrome = globalThis.chrome;
const originalDOMPurify = globalThis.DOMPurify;
const originalTestFlag = globalThis.__CHAT_SIGNAL_RADAR_TEST__;

function createClassList() {
  const classes = new Set();
  return {
    add: (...names) => names.forEach((name) => classes.add(name)),
    remove: (...names) => names.forEach((name) => classes.delete(name)),
    contains: (name) => classes.has(name),
    toggle: (name, force) => {
      if (force === undefined) {
        if (classes.has(name)) classes.delete(name);
        else classes.add(name);
      } else if (force) {
        classes.add(name);
      } else {
        classes.delete(name);
      }
    },
    toArray: () => Array.from(classes)
  };
}

function createElement() {
  return {
    classList: createClassList(),
    textContent: '',
    innerHTML: '',
    className: '',
    title: '',
    disabled: false,
    children: [],
    appendChild(child) {
      this.children.push(child);
      return child;
    },
    querySelector: () => createElement(),
    addEventListener: () => {}
  };
}

function setupSidebarDom() {
  const elements = {
    'status-text': createElement(),
    'status': createElement(),
    'stats': createElement(),
    'processed-count': createElement(),
    'clusters': createElement(),
    'error': createElement(),
    'ai-summary': createElement(),
    'ai-summary-text': createElement(),
    'mood-section': createElement(),
    'mood-emoji': createElement(),
    'mood-label': createElement(),
    'mood-confidence': createElement(),
    'mood-summary': createElement(),
    'sentiment-samples': createElement(),
    'topics-section': createElement(),
    'topics-cloud': createElement(),
    'ai-opt-in': createElement(),
    'enable-ai-btn': createElement(),
    'first-run': createElement(),
    'settings-link': createElement(),
    'end-session-btn': createElement(),
    'summary-modal': createElement(),
    'save-summary-btn': createElement(),
    'copy-summary-btn': createElement(),
    'close-summary-btn': createElement(),
    'copy-toast': createElement(),
    'summary-duration': createElement(),
    'summary-messages': createElement(),
    'summary-sentiment': createElement(),
    'summary-topics': createElement(),
    'summary-clusters': createElement(),
    'summary-questions': createElement(),
    // LLM consent modal
    'llm-consent-modal': createElement(),
    'llm-enable-btn': createElement(),
    'llm-skip-btn': createElement(),
    'llm-space-warning': createElement(),
    // Stream ended prompt
    'stream-ended-prompt': createElement(),
    'save-session-btn': createElement(),
    'dismiss-prompt-btn': createElement(),
    // Tabs and history
    'live-tab': createElement(),
    'history-tab': createElement(),
    'history-view': createElement(),
    'history-list': createElement(),
    'history-empty': createElement(),
    'clear-history-btn': createElement(),
    // Encoder progress
    'encoder-progress': createElement(),
    'encoder-progress-fill': createElement(),
    'encoder-progress-text': createElement(),
    'encoder-status-text': createElement(),
    // Clustering mode
    'clusters-header': createElement(),
    'clustering-mode-badge': createElement(),
    // Fallback notice
    'ai-fallback-notice': createElement(),
    'fallback-message': createElement(),
    'retry-ai-btn': createElement(),
    // System status
    'ss-analysis': createElement(),
    'ss-semantic': createElement(),
    'ss-ai': createElement(),
    // Window stats
    'window-current': createElement(),
    'window-max': createElement(),
  };

  globalThis.document = {
    getElementById: (id) => elements[id] || createElement(),
    createElement: () => createElement(),
    querySelectorAll: () => []
  };

  globalThis.window = {
    location: { href: 'chrome-extension://test/sidebar.html' },
    addEventListener: () => {},
    dispatchEvent: () => {}
  };

  // Mock DOMPurify (loaded as a global in the real sidebar.html)
  globalThis.DOMPurify = {
    sanitize: (html) => html
  };

  // Mock chrome APIs
  globalThis.chrome = {
    runtime: {
      getURL: (path) => `chrome-extension://test/${path}`,
      sendMessage: () => Promise.resolve(),
      onMessage: { addListener: () => {} }
    },
    storage: {
      sync: {
        get: async () => ({}),
        set: async () => {}
      },
      local: {
        get: async () => ({}),
        set: async () => {}
      },
      onChanged: { addListener: () => {} }
    },
    sidePanel: { open: () => {} },
    action: { onClicked: { addListener: () => {} } }
  };

  return elements;
}

function restoreGlobals() {
  globalThis.document = originalDocument;
  globalThis.window = originalWindow;
  globalThis.chrome = originalChrome;
  globalThis.DOMPurify = originalDOMPurify;
  globalThis.__CHAT_SIGNAL_RADAR_TEST__ = originalTestFlag;
}

describe('sidebar helpers', () => {
  it('renders real topics with size classes and emote markers', async () => {
    globalThis.__CHAT_SIGNAL_RADAR_TEST__ = true;
    const elements = setupSidebarDom();

    await import(`../extension/sidebar/sidebar.js?test=${Date.now()}`);

    const helpers = globalThis.ChatSignalRadarSidebar;
    const topics = [
      { term: 'gg', count: 18, is_emote: true },
      { term: 'audio delay', count: 9, is_emote: false },
      { term: 'new patch', count: 5, is_emote: false }
    ];

    helpers.updateTopics(topics);

    assert.equal(elements['topics-section'].classList.contains('hidden'), false);
    assert.equal(elements['topics-cloud'].children.length, 3);
    const [firstTag] = elements['topics-cloud'].children;
    assert.equal(firstTag.classList.contains('emote'), true);
    restoreGlobals();
  });

  it('updates mood indicator from real chat signals', async () => {
    globalThis.__CHAT_SIGNAL_RADAR_TEST__ = true;
    const elements = setupSidebarDom();

    await import(`../extension/sidebar/sidebar.js?test=${Date.now()}`);

    const helpers = globalThis.ChatSignalRadarSidebar;
    helpers.setSidebarState({
      llmEnabled: false
    });

    const messages = [
      { text: 'this boss fight is insane!', author: 'streamfan01', timestamp: 1712071200000 },
      { text: 'gg everyone', author: 'bluejay', timestamp: 1712071205000 },
      { text: 'lagging a bit but hype', author: 'pixelrush', timestamp: 1712071210000 }
    ];

    const sentimentSignals = {
      positive_count: 6,
      negative_count: 1,
      confused_count: 0,
      neutral_count: 2,
      sentiment_score: 35
    };

    const settings = {
      topicMinCount: 4,
      spamThreshold: 2,
      duplicateWindow: 20,
      sentimentSensitivity: 2,
      moodUpgradeThreshold: 25,
      aiSummariesEnabled: false
    };

    await helpers.updateMoodIndicator(messages, sentimentSignals, settings);

    assert.equal(elements['mood-section'].classList.contains('hidden'), false);
    assert.equal(elements['mood-label'].textContent, 'excited');
    assert.match(elements['mood-confidence'].textContent, /% confidence/);

    restoreGlobals();
  });

  it('builds a session summary using real analysis results', async () => {
    globalThis.__CHAT_SIGNAL_RADAR_TEST__ = true;
    const elements = setupSidebarDom();

    await import(`../extension/sidebar/sidebar.js?test=${Date.now()}`);

    const helpers = globalThis.ChatSignalRadarSidebar;

    const analysisResult = {
      processed_count: 42,
      topics: [
        { term: 'pog', count: 12, is_emote: true },
        { term: 'audio delay', count: 6, is_emote: false }
      ],
      buckets: [
        { label: 'Questions', count: 3, sample_messages: ['Is the update live?', 'What time is the tournament?'] },
        { label: 'Requests', count: 2, sample_messages: ['Play ranked next', 'Show loadout'] }
      ],
      sentiment_signals: {
        positive_count: 7,
        negative_count: 2,
        confused_count: 1,
        neutral_count: 4,
        sentiment_score: 18
      }
    };

    helpers.setSidebarState({
      sessionStartTime: Date.now() - 120000,
      lastAnalysisResult: analysisResult
    });

    const summaryText = helpers.generateSummaryText();
    assert.match(summaryText, /SESSION SUMMARY/);

    helpers.showSessionSummary();
    assert.equal(elements['summary-modal'].classList.contains('hidden'), false);
    // showSessionSummary uses safeCreateElement + appendChild, so check children
    const topicTexts = elements['summary-topics'].children.map(c => c.textContent);
    assert.ok(topicTexts.some(t => t.includes('audio delay')), 'Should contain "audio delay" topic');

    restoreGlobals();
  });

  it('hides AI summary when disabled', async () => {
    globalThis.__CHAT_SIGNAL_RADAR_TEST__ = true;
    const elements = setupSidebarDom();

    await import(`../extension/sidebar/sidebar.js?test=${Date.now()}`);

    const helpers = globalThis.ChatSignalRadarSidebar;
    helpers.setSidebarState({
      settings: {
        topicMinCount: 3,
        spamThreshold: 2,
        duplicateWindow: 20,
        sentimentSensitivity: 2,
        moodUpgradeThreshold: 25,
        aiSummariesEnabled: false
      },
      llmEnabled: false
    });

    helpers.updateAiSummaryState();

    assert.equal(elements['ai-summary'].classList.contains('hidden'), true);
    restoreGlobals();
  });
});

describe('session export (v2.3)', () => {
  async function loadSidebar() {
    globalThis.__CHAT_SIGNAL_RADAR_TEST__ = true;
    setupSidebarDom();
    await import(`../extension/sidebar/sidebar.js?test=${Date.now()}-${Math.random()}`);
    return globalThis.ChatSignalRadarSidebar;
  }

  const sampleSession = () => ({
    startTime: new Date(2026, 3, 2, 12, 0, 0).getTime(), // local 2026-04-02
    duration: 3661000,
    platform: 'twitch',
    streamTitle: 'Ranked grind',
    streamUrl: 'https://twitch.tv/foo',
    messageCount: 128,
    mood: 'excited',
    sentimentSignals: { positive_count: 40, negative_count: 5, confused_count: 3, neutral_count: 12 },
    topics: [{ term: 'pog', count: 9, is_emote: true }, { term: 'audio', count: 6, is_emote: false }],
    buckets: [{ label: 'Questions', count: 4, sample_messages: ['when is the next map?'] }],
    sessionQuestions: ['when is the next map?', 'what gpu?']
  });

  it('generateSessionMarkdown renders all sections with a correct score', async () => {
    const h = await loadSidebar();
    const md = h.generateSessionMarkdown(sampleSession());
    assert.match(md, /# Chat Signal - Session Summary/);
    assert.match(md, /\*\*Platform:\*\* twitch/);
    assert.match(md, /\*\*Mood:\*\* excited/);
    assert.match(md, /\| Positive \| 40 \|/);
    assert.match(md, /\| \*\*Score\*\* \| \*\*58\/100\*\* \|/); // (40-5)/60 => 58
    assert.match(md, /## Trending Topics/);
    assert.match(md, /- pog \(9\) \[emote\]/);
    assert.match(md, /### Questions \(4\)/);
    assert.match(md, /## Top Questions/);
    restoreGlobals();
  });

  it('generateSessionMarkdown omits optional sections and scores 0 with no signals', async () => {
    const h = await loadSidebar();
    const md = h.generateSessionMarkdown({
      startTime: Date.now(), duration: 1000, platform: 'youtube', messageCount: 0, mood: 'neutral',
      sentimentSignals: { positive_count: 0, negative_count: 0, confused_count: 0, neutral_count: 0 },
      topics: [], buckets: [], sessionQuestions: []
    });
    assert.match(md, /\*\*Score\*\* \| \*\*0\/100\*\*/);
    assert.doesNotMatch(md, /## Trending Topics/);
    assert.doesNotMatch(md, /## Clusters/);
    assert.doesNotMatch(md, /## Top Questions/);
    restoreGlobals();
  });

  it('sanitizePlatform whitelists known platforms', async () => {
    const h = await loadSidebar();
    assert.equal(h.sanitizePlatform('youtube'), 'youtube');
    assert.equal(h.sanitizePlatform('twitch'), 'twitch');
    assert.equal(h.sanitizePlatform('kick'), 'unknown');
    assert.equal(h.sanitizePlatform(undefined), 'unknown');
    assert.equal(h.sanitizePlatform('../../etc'), 'unknown');
    restoreGlobals();
  });

  it('buildExportFilename uses date, whitelisted platform, and format extension', async () => {
    const h = await loadSidebar();
    const s = sampleSession();
    assert.equal(h.buildExportFilename(s, 'json'), 'chatsignal-2026-04-02-twitch.json');
    assert.equal(h.buildExportFilename(s, 'markdown'), 'chatsignal-2026-04-02-twitch.md');
    assert.equal(h.buildExportFilename({ ...s, platform: 'kick' }, 'json'), 'chatsignal-2026-04-02-unknown.json');
    restoreGlobals();
  });

  it('pickDisplayBuckets prefers semantic buckets only when active and non-empty', async () => {
    const h = await loadSidebar();
    const kw = [{ label: 'General Chat', count: 3 }];
    const sem = [{ label: 'Questions', count: 2 }];
    assert.deepEqual(h.pickDisplayBuckets(kw, sem, true), sem);   // semantic active
    assert.deepEqual(h.pickDisplayBuckets(kw, sem, false), kw);   // keyword mode
    assert.deepEqual(h.pickDisplayBuckets(kw, [], true), kw);     // empty semantic
    assert.deepEqual(h.pickDisplayBuckets(undefined, null, false), []); // nothing
    restoreGlobals();
  });
});

describe('applyValidatedSettings (15.2 — onChanged validation)', () => {
  async function loadSidebar() {
    globalThis.__CHAT_SIGNAL_RADAR_TEST__ = true;
    setupSidebarDom();
    await import(`../extension/sidebar/sidebar.js?test=${Date.now()}-${Math.random()}`);
    return globalThis.ChatSignalRadarSidebar;
  }
  const DEFAULTS = {
    topicMinCount: 5, spamThreshold: 3, duplicateWindow: 30, sentimentSensitivity: 3,
    moodUpgradeThreshold: 30, aiSummariesEnabled: false, analysisWindowSize: 500, inactivityTimeout: 120,
    multilingualEnabled: false, chatLanguageHint: ''
  };

  it('applies a valid change merged over defaults', async () => {
    const h = await loadSidebar();
    const out = h.applyValidatedSettings({ spamThreshold: 7 });
    assert.equal(out.spamThreshold, 7);
    assert.equal(out.topicMinCount, DEFAULTS.topicMinCount); // untouched default preserved
    restoreGlobals();
  });

  it('falls back to defaults when a synced value is out of range', async () => {
    const h = await loadSidebar();
    assert.deepEqual(h.applyValidatedSettings({ topicMinCount: 9999 }), DEFAULTS);
    assert.deepEqual(h.applyValidatedSettings({ duplicateWindow: 'not-a-number' }), DEFAULTS);
    restoreGlobals();
  });

  it('returns defaults for missing/null synced settings', async () => {
    const h = await loadSidebar();
    assert.deepEqual(h.applyValidatedSettings(undefined), DEFAULTS);
    assert.deepEqual(h.applyValidatedSettings(null), DEFAULTS);
    restoreGlobals();
  });
});

describe('isMessageForThisWindow (15.1 — per-window routing)', () => {
  async function loadSidebar() {
    globalThis.__CHAT_SIGNAL_RADAR_TEST__ = true;
    setupSidebarDom();
    await import(`../extension/sidebar/sidebar.js?test=${Date.now()}-${Math.random()}`);
    return globalThis.ChatSignalRadarSidebar;
  }

  it('accepts a batch from the same window', async () => {
    const h = await loadSidebar();
    assert.equal(h.isMessageForThisWindow({ sourceWindowId: 5 }, 5), true);
    restoreGlobals();
  });

  it('drops a batch from a different window', async () => {
    const h = await loadSidebar();
    assert.equal(h.isMessageForThisWindow({ sourceWindowId: 9 }, 5), false);
    restoreGlobals();
  });

  it('fails open when this window id is unknown or the batch is unstamped', async () => {
    const h = await loadSidebar();
    assert.equal(h.isMessageForThisWindow({ sourceWindowId: 9 }, null), true); // own id unresolved
    assert.equal(h.isMessageForThisWindow({}, 5), true);                       // unstamped batch
    assert.equal(h.isMessageForThisWindow(null, 5), true);
    restoreGlobals();
  });
});

describe('translationDecision (v2.5 consent flow)', () => {
  async function load() {
    globalThis.__CHAT_SIGNAL_RADAR_TEST__ = true;
    setupSidebarDom();
    await import(`../extension/sidebar/sidebar.js?test=${Date.now()}-${Math.random()}`);
    return globalThis.ChatSignalRadarSidebar;
  }

  it('returns none when the feature is off', async () => {
    const h = await load();
    assert.equal(h.translationDecision('es', { enabled: false, dismissedLangs: new Set(), downloading: false, promptVisibleFor: null, pairAvailability: 'downloadable' }), 'none');
  });

  it('returns none for English or unknown language', async () => {
    const h = await load();
    const base = { enabled: true, dismissedLangs: new Set(), downloading: false, promptVisibleFor: null };
    assert.equal(h.translationDecision('en', { ...base, pairAvailability: 'downloadable' }), 'none');
    assert.equal(h.translationDecision(null, { ...base, pairAvailability: 'downloadable' }), 'none');
  });

  it('prompts for a downloadable pair', async () => {
    const h = await load();
    assert.equal(h.translationDecision('es', { enabled: true, dismissedLangs: new Set(), downloading: false, promptVisibleFor: null, pairAvailability: 'downloadable' }), 'prompt');
  });

  it('silent-creates for an already-downloaded pair', async () => {
    const h = await load();
    assert.equal(h.translationDecision('es', { enabled: true, dismissedLangs: new Set(), downloading: false, promptVisibleFor: null, pairAvailability: 'available' }), 'silent-create');
  });

  it('returns none for unavailable/downloading/unknown pairs', async () => {
    const h = await load();
    const base = { enabled: true, dismissedLangs: new Set(), downloading: false, promptVisibleFor: null };
    assert.equal(h.translationDecision('es', { ...base, pairAvailability: 'unavailable' }), 'none');
    assert.equal(h.translationDecision('es', { ...base, pairAvailability: 'downloading' }), 'none');
    assert.equal(h.translationDecision('es', { ...base, pairAvailability: null }), 'none');
  });

  it('never re-prompts a dismissed language this session', async () => {
    const h = await load();
    assert.equal(h.translationDecision('es', { enabled: true, dismissedLangs: new Set(['es']), downloading: false, promptVisibleFor: null, pairAvailability: 'downloadable' }), 'none');
  });

  it('returns none while a download is in progress or a prompt is visible', async () => {
    const h = await load();
    const base = { enabled: true, dismissedLangs: new Set(), pairAvailability: 'downloadable' };
    assert.equal(h.translationDecision('fr', { ...base, downloading: true, promptVisibleFor: null }), 'none');
    assert.equal(h.translationDecision('fr', { ...base, downloading: false, promptVisibleFor: 'es' }), 'none');
  });
});

describe('languageDisplayName (v2.5)', () => {
  async function load() {
    globalThis.__CHAT_SIGNAL_RADAR_TEST__ = true;
    setupSidebarDom();
    await import(`../extension/sidebar/sidebar.js?test=${Date.now()}-${Math.random()}`);
    return globalThis.ChatSignalRadarSidebar;
  }

  it('maps common chat languages', async () => {
    const h = await load();
    assert.equal(h.languageDisplayName('es'), 'Spanish');
    assert.equal(h.languageDisplayName('ja'), 'Japanese');
    assert.equal(h.languageDisplayName('zh-CN'), 'Chinese (Simplified)');
  });

  it('falls back to the base subtag, then the raw tag', async () => {
    const h = await load();
    assert.equal(h.languageDisplayName('pt-BR'), 'Portuguese');
    assert.equal(h.languageDisplayName('xx-YY'), 'xx-YY');
  });

  it('handles nullish input', async () => {
    const h = await load();
    assert.equal(h.languageDisplayName(null), 'the chat language');
  });
});

describe('buildAnalysisView (v2.5 Phase 19)', () => {
  async function load() {
    globalThis.__CHAT_SIGNAL_RADAR_TEST__ = true;
    setupSidebarDom();
    await import(`../extension/sidebar/sidebar.js?test=${Date.now()}-${Math.random()}`);
    return globalThis.ChatSignalRadarSidebar;
  }

  it('substitutes translated text for analysis and maps it back to originals', async () => {
    const h = await load();
    const messages = [
      { id: 'a', text: 'esto está roto', translatedText: 'This is broken', author: 'x', timestamp: 1 },
      { id: 'b', text: 'hello world', author: 'y', timestamp: 2 }
    ];
    const { analysisMessages, translatedToOriginal } = h.buildAnalysisView(messages);
    assert.equal(analysisMessages[0].text, 'This is broken');
    assert.equal(analysisMessages[1].text, 'hello world');
    assert.equal(translatedToOriginal.get('This is broken'), 'esto está roto');
    // Originals preserved on the source objects (display/topics use them).
    assert.equal(messages[0].text, 'esto está roto');
  });

  it('caps analysis text at the 1000-char validator limit', async () => {
    const h = await load();
    const long = 'x'.repeat(1500);
    const { analysisMessages } = h.buildAnalysisView([{ id: 'a', text: long }]);
    assert.equal(analysisMessages[0].text.length, 1000);
  });

  it('handles nullish input', async () => {
    const h = await load();
    const { analysisMessages, translatedToOriginal } = h.buildAnalysisView(null);
    assert.deepEqual(analysisMessages, []);
    assert.equal(translatedToOriginal.size, 0);
  });
});

describe('restoreOriginalSamples (v2.5 Phase 19)', () => {
  async function load() {
    globalThis.__CHAT_SIGNAL_RADAR_TEST__ = true;
    setupSidebarDom();
    await import(`../extension/sidebar/sidebar.js?test=${Date.now()}-${Math.random()}`);
    return globalThis.ChatSignalRadarSidebar;
  }

  it('restores originals in bucket samples, passing through unknown texts', async () => {
    const h = await load();
    const map = new Map([['This is broken', 'esto está roto']]);
    const buckets = [
      { label: 'Issues/Bugs', count: 2, sample_messages: ['This is broken', 'unknown text'] },
      { label: 'Questions', count: 0, sample_messages: [] }
    ];
    const restored = h.restoreOriginalSamples(buckets, map);
    assert.deepEqual(restored[0].sample_messages, ['esto está roto', 'unknown text']);
    assert.deepEqual(restored[1].sample_messages, []);
    // Input not mutated
    assert.deepEqual(buckets[0].sample_messages, ['This is broken', 'unknown text']);
  });

  it('handles nullish buckets', async () => {
    const h = await load();
    assert.deepEqual(h.restoreOriginalSamples(null, new Map()), []);
  });
});

const { _injectApisForTest, resetTranslation } = await import('../extension/sidebar/translation-adapter.js');


describe('enrichMessagesWithTranslation (v2.5 Phase 19)', () => {
  async function load() {
    globalThis.__CHAT_SIGNAL_RADAR_TEST__ = true;
    setupSidebarDom();
    await import(`../extension/sidebar/sidebar.js?test=${Date.now()}-${Math.random()}`);
    return globalThis.ChatSignalRadarSidebar;
  }

  // The translation adapter is a module singleton shared across sidebar test
  // loads (sidebar.js is cache-bust-reimported, the adapter is not) — reset
  // its state before every test so cached instances don't leak.
  function freshApis(overrides = {}) {
    resetTranslation();
    const apis = makeApis(overrides);
    _injectApisForTest(apis);
    return apis;
  }

  function makeApis({ detectorAvailable = 'available', translatorAvailability = 'available' } = {}) {
    return {
      LanguageDetector: {
        availability: async () => detectorAvailable,
        create: async () => ({
          detect: async (text) => (text.includes('¿') ? [{ detectedLanguage: 'es', confidence: 0.9 }] : [{ detectedLanguage: 'en', confidence: 0.95 }])
        }),
      },
      Translator: {
        availability: async () => translatorAvailability,
        create: async () => ({ translate: async (t) => `[en] ${t}` }),
      },
    };
  }

  it('translates non-English messages and keeps English untouched', async () => {
    const h = await load();
    _injectApisForTest(makeApis());
    const out = await h.enrichMessagesWithTranslation([
      { id: 'a', text: '¿cómo funciona esto?', author: 'x', timestamp: 1 },
      { id: 'b', text: 'hello world', author: 'y', timestamp: 2 }
    ]);
    assert.equal(out[0].lang, 'es');
    assert.equal(out[0].translatedText, '[en] ¿cómo funciona esto?');
    assert.equal(out[1].lang, 'en');
    assert.equal(out[1].translatedText, null);
    // Original preserved
    assert.equal(out[0].text, '¿cómo funciona esto?');
  });

  it('leaves messages untranslated when the pair is only downloadable', async () => {
    const h = await load();
    freshApis({ translatorAvailability: 'downloadable' });
    const out = await h.enrichMessagesWithTranslation([{ id: 'a', text: '¿hola?' }]);
    assert.equal(out[0].lang, 'es');
    assert.equal(out[0].translatedText, null); // consent flow handles the ask
  });

  it('degrades to unknown languages when the detector is unavailable', async () => {
    const h = await load();
    freshApis({ detectorAvailable: 'unavailable' });
    const out = await h.enrichMessagesWithTranslation([{ id: 'a', text: '¿hola?' }]);
    assert.equal(out[0].lang, null);
    assert.equal(out[0].translatedText, null);
    assert.equal(out[0].text, '¿hola?');
  });

  it('passes empty batches through', async () => {
    const h = await load();
    freshApis();
    assert.deepEqual(await h.enrichMessagesWithTranslation([]), []);
  });
});
