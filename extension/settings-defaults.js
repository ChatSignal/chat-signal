// Shared default settings — single source of truth
// Imported by sidebar.js and options.js

export const DEFAULT_SETTINGS = {
  topicMinCount: 5,
  spamThreshold: 3,
  duplicateWindow: 30,
  sentimentSensitivity: 3,
  moodUpgradeThreshold: 30,
  aiSummariesEnabled: false,
  analysisWindowSize: 500,
  inactivityTimeout: 120,
  multilingualEnabled: false,
  chatLanguageHint: ''
};

// Display names for the language hint selector (options page) and consent
// notice (sidebar). Tags are BCP-47; the sidebar falls back to base subtags
// and raw tags for anything not listed.
export const LANGUAGE_DISPLAY_NAMES = {
  ar: 'Arabic', de: 'German', en: 'English', es: 'Spanish', fr: 'French',
  hi: 'Hindi', id: 'Indonesian', it: 'Italian', ja: 'Japanese', ko: 'Korean',
  ms: 'Malay', nl: 'Dutch', pl: 'Polish', pt: 'Portuguese', ru: 'Russian',
  th: 'Thai', tl: 'Tagalog', tr: 'Turkish', vi: 'Vietnamese',
  'zh-CN': 'Chinese (Simplified)', 'zh-TW': 'Chinese (Traditional)', zh: 'Chinese'
};
