# Changelog

All notable changes to Chat Signal are documented here. This project
follows semantic versioning.

## [2.3.0] — 2026-12-20

### Added
- **Multilingual chat support (opt-in)**: non-English messages are translated
  on-device via Chrome's built-in Translator before analysis, so clustering,
  sentiment, and AI summaries work for global chats. Original text is kept for
  trending topics, cluster samples, and exports. Each language's model
  downloads only after you approve it in the sidebar (per-session consent,
  Chrome-managed download); a chat-language-hint setting covers devices where
  Chrome's language detector is unavailable. Everything degrades silently to
  untranslated analysis.
- Language-hint setting (`chatLanguageHint`) with a shared language-name map
  used by both the options page and the sidebar consent notice.

## [2.2.0] — 2026-12-20

Quality, security, and infrastructure release. No user-facing feature
changes; behavior and privacy posture are unchanged (still 100% local,
zero network egress).

### Changed
- **Repo guidance moved from `CLAUDE.md` to `AGENTS.md`** (the cross-tool
  standard) with tool-neutral wording, and Claude-specific residue removed:
  the untracked `.claude/` local settings dir deleted, a "Claude's
  discretion" code comment neutralized, and the mandated skill-routing table
  (which pointed at skills not installed in any current environment) replaced
  with an accurate note. Historical `.planning/milestones/**` documents keep
  their original wording — they are a decision log, not live instructions.
- **Sentiment analysis now uses Prompt API structured output**
  (`responseConstraint`, JSON Schema, Chrome 137+): Nano is constrained to
  `{mood, confidence, reason}` instead of free-form `MOOD:/CONFIDENCE:/REASON:`
  lines. The keyword-scan parser remains as the fallback path for builds
  without structured output, and `reconcileMoodWithSignals` still has the
  final word. JSON-first parsing also closes the last-match echo vector: a
  chat-injected `MOOD:` token echoed inside a reason string can no longer win.
- **Nano sessions use `initialPrompts` for the system role.** Each distinct
  system prompt (summary, sentiment) is installed once on its own base
  session; per-call clones inherit it. The system instruction now lives in a
  separate turn from the untrusted chat data instead of being folded into the
  same string, and is no longer re-sent on every call. Builds without
  `initialPrompts` support transparently fall back to the legacy fold.
- **Fallback notice is honest about the new Chrome 160 on-device AI settings
  page**: "unavailable" copy now points at `chrome://settings/ai` (on-device
  AI can be turned off there, or be unsupported on the device) instead of
  only telling users to update Chrome.
- **Embedding cache is keyed by the raw message text** instead of a 32-bit
  djb2 hash — a hash collision could previously hand one message another
  message's embedding vector; exact-text keys make that impossible.

### Security
- **Shipped DOMPurify updated 3.4.15 → 3.4.16** in the vendored runtime
  boundary (`extension/libs/dompurify/purify.min.js`, byte-identical to the
  npm dist, SHA-256 re-recorded in `VENDORED.md`). 3.4.16 fixes `IN_PLACE`
  node removal with hooks and `IN_PLACE` sanitization with raw-text roots;
  this extension's usage (static config, no hooks) does not exercise those
  paths — carried for hygiene, not exposure.
- **Removed `web_accessible_resources` from the manifest.** Analysis runs
  entirely in the sidebar's extension-origin context; the content script is
  DOM-only and loads nothing. Exposing `transformers.js`, the ORT wasm, and
  `wasm_engine*` to youtube.com/twitch.tv page scripts was an
  extension-fingerprinting vector with no compensating function. Verified by
  a new Playwright smoke test (`scripts/smoke-extension.mjs`) that loads the
  real unpacked extension and confirms the WASM engine and the full encoder
  stack initialize from the extension origin with zero failed requests.
- **Content-script frame guard**: only the frame that owns the chat container
  observes it. YouTube's same-origin live-chat iframe was reachable from both
  the top frame (via `iframe.contentDocument`) and the iframe's own
  content-script instance (`all_frames: true`), so both attached observers to
  the same nodes and every message was captured twice — masked in counts by
  the duplicate filter, but doubling observer work and skewing session-wide
  accumulators across batch boundaries.
- **Belt-and-braces duplicate-delivery guard** in the sidebar: incoming
  batches are filtered by stable message id (`createMessageDeduper` in
  `ValidationHelpers.js`, FIFO-capped at 10k ids, reset on new session).

### Fixed
- `.planning/ROADMAP.md` Phase 15 now reflects reality (shipped 2026-09-07
  via `445a8b1`, `e9bddcc`, `3906104`) instead of showing "Planned".

### Added
- **GitHub Actions CI** (`.github/workflows/ci.yml`): JS tests, Rust engine
  tests, and a full extension build + Playwright smoke on every PR and push
  to `main`. All third-party actions pinned to commit SHAs; least-privilege
  permissions.
- `scripts/smoke-extension.mjs`: Playwright smoke test that loads the real
  unpacked extension in Chromium and verifies WASM + encoder initialization
  from the extension origin. The regression guard for manifest/resource
  changes. Requires `npx playwright install chromium` once; uses Playwright's
  Chromium because branded Chrome ignores `--load-extension` (since 137).
- 31 new tests (110 total): structured-JSON parsing incl. injected-token
  echo resistance and 0-100 confidence tolerance, message deduper semantics,
  and container-ownership frame guard.

## [2.1.1] — 2026-09-07

Follow-up fixes after the 2.1.0 on-device migration.

### Fixed
- Chat messages containing `&`, `<`, `>`, or quotes no longer display
  escaped HTML entities (e.g. `<3` rendering as `&lt;3`) in cluster
  buckets, the AI summary list, or trending topics. Text bound via
  `textContent` is no longer pre-escaped (double-encoding).
- The chat observer no longer silently drops messages during burst
  inserts. When one added subtree carried multiple messages, only the
  first was captured (`querySelector`); it now gathers every match, so
  fast-moving chats are counted completely.

### Changed
- The Settings AI toggle and the sidebar fallback notice now guide users
  to update Chrome to enable built-in AI, rather than only reporting that
  on-device AI is unavailable.
- Removed a stale "~400 MB language model download" description from the
  Settings AI toggle — the AI backend is Chrome's built-in Gemini Nano
  (on-device, no download).

### Security
- Bumped the shipped DOMPurify from 3.3.1 to 3.4.15 (non-major) to clear
  the sanitizer advisories affecting <=3.3.1 — notably general
  mutation-XSS (GHSA-h8r8-wccr-v5f2). DOMPurify sanitizes chat-derived
  HTML at runtime, so this is the extension's XSS boundary. Provenance and
  SHA-256 updated in `extension/libs/VENDORED.md`.

### Added
- Each captured chat message now carries a stable, DOM-anchored `id`
  (native element id where the platform provides one, else a synthesized
  id cached per element via a `WeakMap`). Foundation for future
  moderation/deletion handling — nothing consumes it yet, and there is no
  behavior change.
- `minimum_chrome_version` (114) in the manifest — the extension's true
  floor (Side Panel API), so older browsers get a clear message instead
  of a broken install. AI summaries remain a runtime, gracefully
  degrading feature, not an install gate.

## [2.1.0] — 2026-09-07

On-device AI migration and a reduced permission/network footprint,
prepared for Chrome Web Store re-submission.

### Changed
- **AI backend → Chrome built-in AI (Gemini Nano).** Summaries and mood
  analysis now run on-device via the Prompt API using a
  pristine-session-per-call pattern. WebLLM/Qwen removed entirely — no
  ~400 MB model download.
- **MiniLM encoder bundled.** The semantic-clustering model ships inside
  the extension package and loads from the extension's own origin; no
  runtime download from HuggingFace.
- **CSP tightened** to `connect-src 'self'` — the extension makes no
  external network connections.

### Removed
- `unlimitedStorage` permission (permissions are now just `sidePanel`
  and `storage`).
- WebLLM bundle, the SLM path in the GPU scheduler, the model-download
  consent modal, and the HuggingFace CSP allowances.

### Security
- Prompt-injection hardening retained end to end: chat-sample
  sanitization, untrusted-data fences, a last-match parser with
  out-of-vocabulary coercion, mood/signal polarity reconciliation, and
  strict summary validation.
- Trust boundaries: sender validation with per-window chat routing;
  settings validated on the `storage.onChanged` path.
- Supply chain: MiniLM pinned to a HuggingFace commit; DOMPurify pinned
  with provenance recorded in `extension/libs/VENDORED.md`;
  `package-lock.json` committed and `npm ci` used in packaging.

## Earlier releases

Earlier milestones — the v2.0 semantic AI pipeline, the v1.x
CWS-readiness and configurability work, and the initial MVP — predate
this changelog. See `.planning/ROADMAP.md` for the full history.
