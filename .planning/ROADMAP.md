# Roadmap: Chat Signal

## Milestones

- ✅ **v1.0 Short-Term Improvements** — Phases 1-3 (shipped 2026-02-19)
- ✅ **v1.1 CWS Readiness** — Phases 4-6 (shipped 2026-02-20, Phase 7 deferred)
- ✅ **v1.2 Semantic AI Pipeline** — Phases 8-12 (shipped 2026-02-21)
- ✅ **v2.1 CWS Launch / v2.2 Landing Page** — shipped out-of-band (git log; see AGENTS.md)
- ✅ **v2.3 Session Export** — shipped: nits fixed, export tests added, committed
- ✅ **v2.4 Security Review Hardening** — Phases 13-16 all complete (13, 14, 16 incl. Nano migration 16.1–16.3 + MiniLM bundling; 15 shipped 2026-09-07)

- ✅ **v2.2.0** — released 2026-12-20 (tag + GitHub release; CWS submission pending review)
- ✅ **v2.5 Multilingual Chat Support** — Phases 17-20 complete (spike evidence: `.planning/research/translator-spike-findings.md`); pending: manual verification on a real non-English stream + CWS listing refresh in the next submission

## Phases

<details>
<summary>✅ v1.0 Short-Term Improvements (Phases 1-3) — SHIPPED 2026-02-19</summary>

- [x] Phase 1: Analysis Window (2/2 plans) — completed 2026-02-19
- [x] Phase 2: DOMPurify Integration (2/2 plans) — completed 2026-02-19
- [x] Phase 3: Configurable Thresholds (3/3 plans) — completed 2026-02-19

</details>

<details>
<summary>✅ v1.1 CWS Readiness (Phases 4-6) — SHIPPED 2026-02-20</summary>

- [x] Phase 4: Privacy and Dashboard Compliance (2/2 plans) — completed 2026-02-20
- [x] Phase 5: Manifest Audit and Disclosure UI (2/2 plans) — completed 2026-02-20
- [x] Phase 6: Store Listing Assets (2/2 plans) — completed 2026-02-20
- [ ] Phase 7: Verification and Submission — deferred (VERIF-01, VERIF-02 pending)

</details>

<details>
<summary>✅ v1.2 Semantic AI Pipeline (Phases 8-12) — SHIPPED 2026-02-21</summary>

- [x] Phase 8: Encoder Foundation (2/2 plans) — completed 2026-02-20
- [x] Phase 9: GPU Scheduler (1/1 plan) — completed 2026-02-20
- [x] Phase 10: Semantic Cosine Routing (2/2 plans) — completed 2026-02-20
- [x] Phase 11: Qwen SLM Swap (2/2 plans) — completed 2026-02-20
- [x] Phase 12: Integration and Hardening (2/2 plans) — completed 2026-02-21

</details>

## Progress

| Phase | Milestone | Plans Complete | Status | Completed |
|-------|-----------|----------------|--------|-----------|
| 1. Analysis Window | v1.0 | 2/2 | Complete | 2026-02-19 |
| 2. DOMPurify Integration | v1.0 | 2/2 | Complete | 2026-02-19 |
| 3. Configurable Thresholds | v1.0 | 3/3 | Complete | 2026-02-19 |
| 4. Privacy and Dashboard Compliance | v1.1 | 2/2 | Complete | 2026-02-20 |
| 5. Manifest Audit and Disclosure UI | v1.1 | 2/2 | Complete | 2026-02-20 |
| 6. Store Listing Assets | v1.1 | 2/2 | Complete | 2026-02-20 |
| 7. Verification and Submission | v1.1 | 0/? | Deferred | - |
| 8. Encoder Foundation | v1.2 | 2/2 | Complete | 2026-02-20 |
| 9. GPU Scheduler | v1.2 | 1/1 | Complete | 2026-02-20 |
| 10. Semantic Cosine Routing | v1.2 | 2/2 | Complete | 2026-02-20 |
| 11. Qwen SLM Swap | v1.2 | 2/2 | Complete | 2026-02-20 |
| 12. Integration and Hardening | v1.2 | 2/2 | Complete | 2026-02-21 |

## Post-v1.2 Work (tracked per AGENTS.md roadmap)

### v2.5 Multilingual Chat Support — IN PROGRESS (started 2026-12-20)

Goal: non-English chat messages are translated on-device (Chrome built-in
Translator API) before analysis, so clustering/sentiment work for global
audiences. Original text preserved for topics/emotes/display. Spike evidence:
`.planning/research/translator-spike-findings.md` (translation 3–53ms/msg,
quality lands on existing seed phrases, gesture-required downloads,
LanguageDetector unreliable → fallback design).

- [x] Phase 17: Translation adapter groundwork — `translation-adapter.js`
      (detector-first language detection with silent degradation,
      per-pair translator cache, gesture-documented `createTranslator()`,
      per-item translate fallback), `multilingualEnabled` setting
      (optional-boolean validation for pre-existing stored settings),
      +22 tests
- [x] Phase 18: Consent UX + settings UI — multilingual toggle in options,
      in-sidebar "download language support" consent (user click →
      `createTranslator()`, download progress, per-session instance cache)
- [x] Phase 19: Pipeline integration — per-batch enrichment (parallel
      detection, grouped translation for 'available' pairs), analysis view
      (translated text) for WASM buckets/sentiment + MiniLM semantic
      routing, ORIGINAL text for topics (`extract_topics`), cluster
      samples, session questions, and mood display; degradation =
      untranslated originals throughout
- [x] Phase 20: Fixtures/tests + docs — multilingual-batches.json fixture
      replay through the composed pipeline (enrich → analysis view →
      restore, incl. downloadable-pair degradation + hint fallback),
      privacy-policy + store-listing disclosure updates, Gemma 4
      readiness marker in llm-adapter.js (widen `expectedInputs` when
      Chrome ~162 ships multilingual Nano), language-hint setting
      (`chatLanguageHint`) as the detector-unavailable fallback

### v2.3 Session Export — IMPLEMENTED 2026-04-02 (uncommitted)

Files: `extension/sidebar/sidebar.js`, `sidebar.html`, `sidebar.css` (+173 lines).

- [x] Export session as JSON (blob download, `exportSession`)
- [x] Export session as Markdown (`generateSessionMarkdown`)
- [x] Export dropdown UI in summary modal; `currentDetailSession` bridging live + history views
- [x] Unit tests for `generateSessionMarkdown` + pure export helpers (`sanitizePlatform`, `buildExportFilename`, `pickDisplayBuckets`) — 5 tests, 68/68 passing
- [x] Fix review nits: (a) defer `URL.revokeObjectURL` past `a.click()`; (b) whitelist `session.platform` in filename via `sanitizePlatform`; (c) hide export menu on backdrop-dismiss + new session; (d) capture semantic buckets (`lastSemanticBuckets`) so export/save reflect what was displayed
- [x] Commit

### v2.4 Security Review Hardening — IN PROGRESS (started 2026-09-06)

Full-repo security review conducted 2026-04-02. Re-verification 2026-09-06: commits `bb5ea62` + `49052f1` landed on main.

- [x] Phase 13: LLM Prompt-Injection Hardening (HIGH-1) — COMPLETE 2026-09-06 (commit `bb5ea62`, +20 adversarial tests, 63/63 passing)
  - [x] `sanitizeChatSample()`: newline collapse, fence-marker strip, control-token neutralization (MOOD/CONFIDENCE/REASON/SYSTEM/ASSISTANT/USER), code-fence strip, 200-char cap — applied to all chat samples
  - [x] Untrusted-data fence (`<<<CHAT>>>…<<<END>>>`) + anti-instruction wording in both prompts and system messages
  - [x] `reconcileMoodWithSignals()`: LLM mood cross-checked against WASM lexicon polarity majority; contradiction → rule-based fallback
  - [x] Parser prefers LAST `MOOD:` (real answer beats echoed preamble); null-guarded
  - [x] `hasSummaryFormat` requires emoji/known-category prefix — injected prose can't render
  - Residual: tastefully-formatted injected lines (emoji + colon) can still pass validation; semantic instruction-following is reduced, not eliminated — acceptable given fallback layers
- [x] Phase 14: Model Supply-Chain Integrity (HIGH-2) — COMPLETE (2026-09-07)
  - [x] MiniLM pinned to revision `751bff37182d3f1213fa05d7196b954e230abad9` on both pipeline calls; rotation documented in-code (commit `49052f1`) — verified SHA resolves on HF
  - [x] Dependabot group configured; `sharp` bumped (commit `6981a52`)
  - [x] DOMPurify pinned 3.3.1 + provenance/SHA-256 in `VENDORED.md`; web-llm provenance moot (bundle removed in Phase 16)
  - [x] Un-ignored `package-lock.json`; `npm ci` in `scripts/package.sh`
  - [x] WebLLM/Qwen weight pinning — obsolete (WebLLM removed in Phase 16)
  - [x] (optional follow-up) Bundle MiniLM (~23MB) — DONE 2026-09-07 `7ee5a11` (+`54f2a19` interim Xet-CDN CSP repair): MiniLM vendored at pinned SHA `751bff3…` via `scripts/vendor-minilm.sh`, `allowLocalModels`+`localModelPath`, `allowRemoteModels=false`; runtime HF fetch eliminated; CSP `connect-src` now `'self'` — zero third-party network surface remains
- [x] Phase 15: Trust-Boundary Mediums — COMPLETE 2026-09-07 (rescoped post-Nano; shipped as minimal fixes)
  - [x] 15.1 Sender validation + per-tab port routing — shipped minimal: sender.id + sender.tab checks + per-window sourceWindowId routing (`445a8b1`); full idle-pause optimization deliberately deferred ("minimal-now/idle-later")
  - [x] 15.2 Validate settings in `chrome.storage.onChanged` listener (`e9bddcc` — shared applyValidatedSettings)
  - [x] 15.3 Consent leftovers tidy (`3906104` — options toggle marks aiConsentShown; stale 'no-gpu' copy refreshed)
- [x] Phase 16: Gemini Nano migration — SHIPPED 2026-09-07
  - **Gemini Nano feasibility spike (Prompt API) — PASSED (2026-09-07).** Gate-2 replay of 72-batch fixture through live Nano, scored with the extension's own machinery (tests/fixtures/nano-batches.json + scripts/nano-spike-oneshot.js). Results: mood garbage/OOV 0%, summary hasFormat 100%, injection flips 0/8, mood p95 4.8s (<10s), summary p95 5.6s (<30s), reconcile agreement ~96% (caught 2-3 injection baits/run). Design rules learned: (1) clone a pristine session per call — sharing one stateful session across calls bloated latency 7x (30-57s); (2) keep the signal-authoritative fenced prompt (kept Nano on-enum + injection-resistant); (3) parseSentimentResponse + reconcileMoodWithSignals are load-bearing — Nano's own injection resistance is only ~60-75%.
  - **Migrated (16.1→16.3):** NanoEngine behind the existing interface (availability-gated, pristine-session-per-call), all hardening retained; WebLLM/Qwen fully removed (6.5MB bundle, gpu-scheduler SLM path + dead registerDevice, heavy consent modal → lightweight on-device note, unlimitedStorage, raw.githubusercontent.com CSP); docs updated. Encoder/MiniLM (and gpu-scheduler, HF CSP) deliberately kept — they belong to embeddings, not WebLLM. 79/79 tests green.

| Phase | Milestone | Plans Complete | Status | Completed |
|-------|-----------|----------------|--------|-----------|
| 13. LLM Prompt-Injection Hardening | v2.4 | 2/2 | **Complete** | 2026-09-06 (`bb5ea62`, +20 adversarial tests, 63/63 pass) |
| 14. Model Supply-Chain Integrity | v2.4 | Complete | **Complete** | 2026-09-07 (pin + provenance + lockfile; WebLLM items obsoleted) |
| 15. Trust-Boundary Mediums | v2.4 | Complete | **Complete** | 2026-09-07 (`445a8b1`, `e9bddcc`, `3906104`) |
| 16. Gemini Nano migration | v2.4 | Complete | **Complete** | 2026-09-07 (Nano live; WebLLM removed; 79/79) |

## Backlog — Moderation / Deleted-Message Handling

### Deleted / moderated messages — PLANNED (foundation landed 2026-09-07)

Deleted/moderated messages are currently never removed from analysis, so
mod-deleted spam still skews clustering and session-wide stats. Belongs with the
broader "Moderator-specific features" backlog item.

**Foundation — DONE 2026-09-07 (`8038465`):** every captured message now carries
a stable, DOM-anchored `id` — the platform's native element id when present
(YouTube renderers), else a synthesized id cached per element via a `WeakMap`
(kept off the page DOM, GC-friendly with the chat's virtualized list). No
behavior change; nothing consumes `id` yet. It's the anchor a future deletion
handler needs to correlate a mutation back to a captured message.

**Remaining work (deferred — milestone-shaped, not a patch):**

- **Detection — per-platform, attribute-based, NOT `removedNodes`.** Live chat
  virtualizes: the platforms constantly rip old messages out of the DOM as they
  scroll off, so `removedNodes` is ~all pruning, not moderation. Wiring
  "removed node → drop from analysis" would corrupt stats on every scroll. Real
  signals:
  - YouTube: tombstone / `is-deleted` attribute on the message renderer.
  - Twitch: `chat-line__message--deleted` class (or a "message deleted" text
    swap) on the *persisting* node.
  - Requires an attribute/`characterData` observer mode alongside the current
    `childList` one.
- **Propagation:** emit a deletion signal from the content script (keyed by the
  message `id`) → background relay → sidebar.
- **Removal — the design fork:** forward-only is near-useless (the message is
  already counted); the useful version is *retroactive* — subtract from the
  rolling window AND the session-wide accumulators, then re-derive clustering.
  That touches the WASM analysis and the stats accumulators, neither of which
  supports removal/recompute today.
