# Translator API spike — findings (2026-12-20)

Feasibility spike for multilingual chat support: Chrome's built-in
**Language Detector** + **Translator** APIs (both stable for extensions since
Chrome 138), driven against a 25-message multilingual chat fixture set
(es/fr/de/pt/ja + English controls + slang/emote mixes) covering the four
classification buckets. Script: `scripts/translator-spike.mjs` +
`scripts/translator-spike-page.html`; raw data:
`translator-spike-results.json`. Environment: the maintainer's Chrome 158
(branded), fresh throwaway profile, headed (the on-device AI stack is
unavailable in headless Chrome).

## Headline: the pipeline is viable, with two design constraints

**Translation quality and latency are production-viable.** With a pair's
model present, `Translator.create()` takes ~80–130ms and each short chat
message translates in **3–53ms** — trivially affordable per-message in real
time. Translated output lands squarely on the existing cosine-router seed
phrases (see table below).

**Constraint 1 — `Translator.create()` requires a user gesture** when the
pair's model is `downloadable`. Chrome rejects with: *"Requires a user gesture
when availability is 'downloading' or 'downloadable'."* The consent UX is not
optional polish — the "download language support" action must be a real user
click. This matches Google's "inform users of model download" guidance and
reuses the consent-modal pattern deleted with WebLLM (recoverable from git
history).

**Constraint 2 — LanguageDetector was 'unavailable' on this machine** even
after full component warm-up (`Optimization Guide On Device Models` manifest
1.20261108.2 up-to-date, `Chrome TranslateKit` 2025.11.24.0 installed);
`create()` fails with "Model not available". The detector's model delivery is
unreliable in the wild, so the pipeline **cannot hard-depend on it**. Fallback
options (implementation decision): per-stream user language hint, script-range
heuristics (CJK → ja/zh/ko), or try-translate probing. Note the extension's
own Gemini Nano spike passed on this same machine — Nano's delivery path is
independent and healthy.

## What the spike established

| Question | Result |
|---|---|
| Translator API present in stable Chrome? | Yes (Chrome 158, desktop) |
| Per-pair availability before download | `downloadable` (es/ja/fr/de/pt → en) |
| Model delivery mechanism | Chrome components: `Chrome TranslateKit <pair>` (e.g. 2024.9.9.1), fetched via the component updater — **22s per pair** when nudged |
| `create()` gesture requirement | **Yes** while `downloadable`; after download, `create()` works with **no gesture** and returns in **0ms** (cache the instance per session) |
| Translation latency | 3–53ms per short message; create ~80–130ms |
| Detection latency | n/a — detector unavailable on this machine |

### Translation quality → classification mapping (es→en, ja→en)

| Original | Translated | Intended bucket | Lands? |
|---|---|---|---|
| ¿cómo funciona esto? | "How does this work?" | Questions | ✅ exact seed-phrase match |
| no me funciona el stream | "the stream doesn't work for me" | Issues/Bugs | ✅ near-exact ("not working for me") |
| por favor agrega esa función | "Please add that function" | Requests | ✅ near-exact ("please add this feature") |
| esto está roto | "This is broken" | Issues/Bugs | ✅ exact ("this is broken") |
| vamos que se puede | "let's go, it's possible" | General/hype | ✅ reasonable |
| これはどうやって動くの？ | "How does this work?" | Questions | ✅ exact |
| この機能を追加してほしい | "Please add this feature" | Requests | ✅ exact |
| すごい！ | "Amazing!" | positive | ✅ |
| 動かないんだけど | "It doesn't move" | Issues/Bugs | ⚠️ literal — intent ("doesn't work") partially lost; still semantically adjacent to the Issues prototype |

Spanish quality is excellent across all four buckets. Japanese is strong for
questions/requests/sentiment; bug phrasing can translate literally — acceptable
for v1, revisit with multilingual seed phrases if ja/zh users report misses.

## Spike-environment lessons (for whoever reruns this)

- Playwright's default Chromium args include `--disable-component-update` and
  `--disable-background-networking`, which silently prevent the component
  updater from delivering every on-device model — every built-in AI API then
  reports unavailable or stalls on `create()`. The spike passes
  `ignoreDefaultArgs` to re-enable them; without this, results are garbage.
- The vanilla Playwright Chromium build has no on-device models at all; the
  spike must drive **branded Chrome** (`channel: 'chrome'`), headed.
- The API-triggered download path (`create()` with gesture) stalled in this
  automation context even with components enabled; component-level delivery
  (nudging `chrome://components`) worked in 22s. In real user browsers the
  API path is the supported one — the stall is likely an automation artifact,
  but the implementation should treat "download started but never completes"
  as a handled state (offer retry, degrade to keyword mode).
- Headless Chrome has no on-device AI stack; don't attempt it.

## Implementation shape (feeds the v2.5 plan)

1. **Settings**: "Multilingual chat support" toggle (default off) + optional
   per-stream language hint (detector fallback).
2. **Consent UX**: user click → `Translator.create()` per pair (gesture
   requirement); show download progress via `monitor`; cache instances per
   session (second create is free).
3. **Pipeline hook**: sidebar ingestion — for messages whose detected/hinted
   language ≠ en, translate before MiniLM/lexicon; keep the **original text**
   for topic extraction and emote handling (emotes/slang must not be
   translated), use the translation for classification + Nano mood context.
4. **Degradation**: detector unavailable → language hint or skip; translator
   unavailable/download-stalled → keyword/semantic mode as today; every path
   silently degrades to current behavior.
5. **Gemma 4 readiness** (separate, trivial): widen `expectedInputs`
   languages in `llm-adapter.js` when Chrome ~162 ships the multilingual Nano.

Estimate: ~4–5 plans (translation adapter + consent UX + pipeline integration
+ fixtures/tests + docs/disclosure). Bundle impact: zero (translation models
are Chrome-managed, not bundled).
