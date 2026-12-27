# My Card Writer — AI Character-Card Authoring Extension for SillyTavern

**My Card Writer** is an AI-assisted authoring extension for [SillyTavern](https://docs.sillytavern.app/). Describe the character you want in natural language, and the extension writes the card fields, world-info entries, regex scripts and embedded scripts directly into SillyTavern — in the same places you would edit them by hand. It also generates and maintains the fixed assets of the **MVU (MagVarUpdate)** variable framework.

- **Current version:** v3.2.4 (the authoritative version is `package.json` / `manifest.json`)
- **Repository:** <https://github.com/Neohero521/sillytavern-card-writer>
- **Issues:** <https://github.com/Neohero521/sillytavern-card-writer/issues>
- **Chinese documentation:** [README.md](./README.md) (the primary, fully detailed documentation, including the full changelog and deployment notes)
- **License:** [MIT](./LICENSE)

> This extension runs inside your SillyTavern page with the same privileges as the SillyTavern frontend. Please read [Security & deployment prerequisites](#security--deployment-prerequisites) before exposing your instance to a network.

---

## Requirements

- **SillyTavern ≥ 1.17.0** (`minimum_client_version` in `manifest.json`; the lifecycle hooks used by the extension require this line). It has been **tested on SillyTavern 1.19.1**.
- **No server plugin is required** (SillyTavern-Content rule 4). The extension works with the stock SillyTavern server.
- **Zero runtime npm dependencies.** The shipped extension is native ES modules with no build step; `package.json` only lists `devDependencies` (`acorn`, `jsdom`, `jquery`) used by the optional test/toolchain (`npm test`). Node.js is only needed if you run the tests yourself.
- A chat-completion backend configured in SillyTavern is needed for the AI authoring features; the extension uses SillyTavern's own generation pipeline and never asks for or stores your API key.

## Install

1. Open SillyTavern.
2. Go to **Extensions** (the puzzle-piece icon) → **Install Extension**.
3. Paste the repository URL:

   ```text
   https://github.com/Neohero521/sillytavern-card-writer
   ```

4. Click **Install**, then refresh the page (or click **Reload**).
5. A floating writer button appears at the lower-left of the chat screen. It can be dragged, and its position is remembered in your browser.

Notes:

- The extension directory may be renamed after installation (since v3.2.1); the entry script resolves its own base URL instead of depending on a fixed folder name. Keep `manifest.json`, `index.js` and `src/` together at the extension root.
- `auto_update` is enabled in `manifest.json`. SillyTavern updates the extension by running `git fetch` + `git pull` on the branch currently checked out. If you installed the `feat/modular-plugin` development branch, updates follow that branch; switch to `main` with `git checkout main` if you want stable releases.
- To install without a `.git` directory (for example from a release archive or a `git archive` export), see [Security & deployment prerequisites](#security--deployment-prerequisites).

## Features

- **Character-card fields** — generates and writes `name`, `description`, `personality`, `scenario`, `first_mes`, alternate greetings, `mes_example`, creator notes, tags, avatar handling and the full V2/V3 card payload. Writing goes through the host's character APIs (and same-origin REST fallbacks), and can create a new card when none exists.
- **World-info (lorebook) entries** — creates, edits, deletes, renames and merges entries, including keys, constants, positions, insertion depth (`@D`), order, trigger percentage, scan depth, disabled state and extensions. Depth/position/order you adjusted manually in SillyTavern are preserved unless the AI explicitly writes a new value; the extension never blindly overwrites your tuned depth. It can also create a whole world book when the card does not have one.
- **Regex scripts** — exports native SillyTavern `RegexScript` objects (`scriptName`, `findRegex`, `replaceString`, `placement`, `markdownOnly`, `promptOnly`, `runOnEdit`, `minDepth`/`maxDepth`, `substituteRegex`, `trimStrings`), including the MVU status-bar regex and the default body-beautification rules.
- **Embedded scripts** — generates card embedded scripts and TavernHelper-style scripts, and understands the `::: upsert script:`, `::: upsert regex:`, `::: upsert entry:`, `::: delete …` operation blocks used by the AI to update card data in place.
- **MVU / MagVarUpdate support** — generates the eight fixed workflow assets of the MagVarUpdate variable framework: the Zod schema registration script (`mvu_zod`), the MVU bundle import script, `[InitVar]`, update rules, variable list, output format, emphasis and placeholder reminders, plus the status-bar HTML. Fixed MVU assets are protected from accidental overwrites.
- **Authoring workspace** — multi-session editor with history, writing-skill library, per-section collapse state, streaming mode, deep-think/reasoning display, reference priority, auto-retry and timeout settings, preview panel, and a mobile-portrait-first layout with touch-friendly controls.
- **Persistence** — small preferences in `localStorage`; large editor drafts and archives in IndexedDB. The extension does **not** store its configuration in `extensionSettings`, so it does not bloat `settings.json`; the trade-off is that its data is not migrated by SillyTavern's settings export.

## How to use

1. Open the writer from the floating button.
2. Describe the character or the change you want in natural language (for example: *"Create a calm, sarcastic detective card with a world book of three locations and a status bar."*).
3. Review the generated plan and the proposed card fields / entries / scripts in the editor.
4. Click **Write to SillyTavern** (or the equivalent save action). The extension writes through the host APIs and reports which fields, world-info entries, regex scripts and embedded scripts were created or updated.
5. You can keep iterating in the same conversation; the AI uses operation blocks to patch only what changed, and your manual depth/order edits are preserved.

The full Chinese guide, every setting, and the complete changelog live in [README.md](./README.md).

<!-- TODO(screenshots): SillyTavern-Content rule 8 asks for a screenshot when the extension has an interface. No image assets are currently tracked in this repository; add PC and mobile-portrait screenshots (and ideally the editor + world-info/regex write results) before opening the listing PR. -->

---

## Permissions & data touched

The extension is third-party code running inside the SillyTavern page, so it has the same capabilities as the SillyTavern frontend. It only acts on data needed for authoring.

### Browser storage

**`localStorage` keys (same browser profile as SillyTavern):**

- `szxq_*` — extension preferences and state, including `szxq_stream_mode`, `szxq_deep_think`, `szxq_show_reasoning`, `szxq_ref_priority`, `szxq_default_expand_body`, `szxq_import_open_char`, `szxq_delete_same_name_before_save`, `szxq_float_badge_when_open`, `szxq_send_toggles`, `szxq_send_toggles_touched`, `szxq_writing_skill_history_v1`, `szxq_writing_rule_deleted_v1`, `szxq_pv_sec_collapsed_v1`, `szxq_swipe_gesture_hint_v2`, `szxq_gen_timeout_sec`, `szxq_auto_retry`, `szxq_model_out_cap`.
- `cw_*` — `cw-theme`, `cw_persona`, `cw_session_title`, `cw_session_title_off`, `cw_context_window`, `cw_system_prompt_tokens`.
- Legacy/migration keys from older versions: `modelo_char_generator_state` (old editor draft) and `modelo_char_generator_agent_state` (current draft key). The old key is removed after migration or when a new card is cleared.
- Read-only access to host keys `aiPersona` and `userPersona` so generated content can respect the active personas.

**IndexedDB:**

- Database name: **`my_carder_db`**, version `1`, object store **`state`** (key/value) — large editor drafts, session archives and related state.

No `sessionStorage` and no cookies are used. The clipboard is written only when you explicitly click a copy action.

### SillyTavern host APIs

The extension calls same-origin SillyTavern REST endpoints (all `POST` unless noted), and otherwise uses the host's `getContext()` APIs:

- Characters: `/api/characters/all`, `/api/characters/get`, `/api/characters/create` (multipart), `/api/characters/edit`, `/api/characters/edit-avatar` (multipart), `/api/characters/merge-attributes`, `/api/characters/delete`.
- World info: `/api/worldinfo/get`, `/api/worldinfo/edit`, `/api/worldinfo/delete`.
- Generation: the host's `generateRaw` / `generate` path, which the host routes to its configured backend (the `/api/backends/chat-completions/generate` route is used by the host internally).
- Context APIs via `getContext()`: reading and writing characters, chats and messages, world info, settings and extension settings, plus the host event source.

All requests to `/api/*` carry the host's CSRF token when CSRF protection is enabled (see below). The extension does not store API keys, passwords or provider credentials (SillyTavern-Content rule 9); keys remain in SillyTavern's own settings.

---

## Security & deployment prerequisites

1. **Run SillyTavern behind access control; do not expose an unauthenticated instance to the public internet.** SillyTavern listens on loopback by default, and the host's user authentication and/or a reverse-proxy allowlist are the main boundary. Do not run it behind an unauthenticated public reverse proxy, tunnel or temporary public domain. The extension can read chats and cards and call `/api/*` with the frontend's privileges.
2. **The extension static route serves the whole extension directory, and the host's dotfile check only looks at the last path segment.** The host extension route (`createExtensionsRouteHandler`, `src/users.js` around lines 1092–1120 in SillyTavern 1.19.1) calls `res.sendFile(...)` without a `dotfiles` option. The underlying `send@0.19.0` dotfile check (`node_modules/send/index.js` around lines 559–577) only inspects the final path segment: a request for `/.gitignore` is rejected as a dotfile, but `/.git/config`, `/.git/HEAD`, `/.git/logs/HEAD` and `/.git/objects/pack/*` have a non-dotfile final segment and are served. This was verified on SillyTavern 1.19.1 with the same `send@0.19.0`: `/.git/config → 200`, `/.git/HEAD → 200`, `/.gitignore → 404`, `/README.md → 200`; an independent real-machine audit also retrieved `.git` pack files and reflogs with `200`. A `git clone` installation necessarily contains `.git` (needed by `auto_update`), so exposing the instance publicly can leak the entire repository history — including files deleted from the current tree and internal audit documents. This extension does not modify SillyTavern source; mitigate by keeping the instance private/authenticated, or by installing from a release archive / `git archive` export that contains only published files.
3. **`node_modules/`, `tools/`, `tests/` and `docs/` are excluded from release archives but remain in a clone.** The repository's `.gitattributes` marks `docs/`, `tests/`, `tools/`, `.github/`, `audit*/` and all Markdown except `README.md` as `export-ignore`. `git archive` and GitHub source archives therefore contain only the root runtime files plus `src/`. This is archive semantics only: `git clone`/`git pull` and local `npm test` still need those directories, and `export-ignore` does **not** protect a served clone from the static-route issue in point 2.
4. **CSRF and host-function wrapping.** SillyTavern 1.19.1 enables CSRF protection by default. A small compatibility patch layer adds the host's `X-CSRF-Token` header to same-origin `/api/*` requests that lack it (token sourced from `window.getRequestHeaders`, the named export of `/script.js`, or the `<meta name="csrf-token">` tag; it skips when the host reports CSRF disabled). For the optional request-capture feature, `window.fetch` is temporarily wrapped; the patch layer keeps the pristine `fetch` and restores it on disable, clean, delete and hot reload, and never modifies request bodies. The wrapper exists only while the feature is active.
5. **No hidden tracking.** The extension has no analytics, telemetry, remote configuration or update-check service of its own. `auto_update` uses SillyTavern's normal `git pull` mechanism against this public repository.

---

## Remote resources & third-party runtimes

### What the extension itself loads

The extension's own runtime code (`index.js` and `src/**`) loads **no remote code**: all imports are same-origin relative modules, every `fetch` targets same-origin `/api/*`, and there is no remote `<script>`, remote `<iframe>` or CSS `@import`. The preview iframe uses a sandboxed `srcdoc` document with only local mock data. (A CDN image URL appears only in a code comment; the runtime icon is an inlined data URI.)

### What generated card content references

The extension authors **card-side scripts and world-info entries** that import third-party runtimes from the public **jsDelivr** CDN (the source currently uses the `testingcf.jsdelivr.net` edge mirror). These scripts are saved into the user's character card / world book and execute inside SillyTavern's script runner when that card is used — they are not imported by the extension during its own activation. All references are pinned to full 40-character commit SHAs:

| Upstream repository | Pinned commit | File | Used for |
| --- | --- | --- | --- |
| [`StageDog/tavern_resource`](https://github.com/StageDog/tavern_resource) | `1d4ff741c1a11646a4466e4e5b1211d06f783ca6` | `dist/util/mvu_zod.js` | `registerMvuSchema` for generated MVU Zod schemas |
| [`StageDog/tavern_resource`](https://github.com/StageDog/tavern_resource) | `1d4ff741c1a11646a4466e4e5b1211d06f783ca6` | `dist/酒馆助手/自动安装插件/index.js` | TavernHelper / EJS auto-installer snippet written into a fixed world-info entry |
| [`MagicalAstrogy/MagVarUpdate`](https://github.com/MagicalAstrogy/MagVarUpdate) | `008f155167284a2201dd68c700199eef195845cb` (tag `v0.201.0`) | `artifact/bundle.js` | The MVU variable-framework runtime bundle |

Full pinned URLs:

```text
https://testingcf.jsdelivr.net/gh/StageDog/tavern_resource@1d4ff741c1a11646a4466e4e5b1211d06f783ca6/dist/util/mvu_zod.js
https://testingcf.jsdelivr.net/gh/StageDog/tavern_resource@1d4ff741c1a11646a4466e4e5b1211d06f783ca6/dist/酒馆助手/自动安装插件/index.js
https://testingcf.jsdelivr.net/gh/MagicalAstrogy/MagVarUpdate@008f155167284a2201dd68c700199eef195845cb/artifact/bundle.js
```

The pinned responses are served with `x-jsd-version-type: commit` and `immutable` cache headers, so the entry URLs cannot float to a newer upstream version. Pinning the entry commit does **not** lock the transitive dependency tree: the MagVarUpdate bundle still contains 51 static remote imports (7 npm packages unpinned at build time), and `mvu_zod.js` depends on 5 remote ESM modules (including an unpinned `zod`).

### Relationship to SillyTavern-Content rule 10

SillyTavern-Content listing **rule 10** states that an extension *"does not load or run code from other servers, and does not use `eval` on text from outside."* The official `writing-extensions` documentation does not contain this prohibition; it is a listing rule for the SillyTavern-Content repository.

Pinning to a commit fixes supply-chain floating and makes the referenced bytes immutable, but it does **not** change the literal fact that the generated card scripts import code from another server. It remains for the SillyTavern-Content maintainers to determine whether these user-saved card scripts count as "the extension loading/running code from other servers" — the extension itself does not execute them at activation, and they are equivalent to the card-level runtime dependencies (such as MVU itself) that SillyTavern cards commonly carry. We will disclose this explicitly in the listing pull request rather than claim the pin satisfies the letter of rule 10.

### Why these runtimes are not vendored into the repository

- `mvu_zod.js` and the EJS auto-installer are licensed under **PolyForm Noncommercial 1.0.0**, which is incompatible with this extension's **MIT** license for commercial redistribution. Bundling them would create a license conflict.
- The MagVarUpdate bundle is MIT-licensed, but it is about **599 KiB** (`613,702` bytes) with 51 static remote imports and unpinned transitive npm dependencies. Inlining it would require maintaining an upstream `yarn build` pipeline, would add roughly 600 KB to every card that uses MVU, and would hurt card portability. It is therefore referenced as a card-level runtime dependency and disclosed here.

---

## Data sent to services

- **LLM generation:** when you use the AI authoring features, the prompts, card content, world-info content and chat context needed for generation are sent to the chat-completion backend **you configured in SillyTavern**, through SillyTavern's normal generation pipeline — exactly as when you chat normally. The extension does not operate its own model service and has no author-run backend.
- **jsDelivr:** the CDN requests above fetch public library files by path. No chat content, character data or API keys are included in those requests.
- **Same-origin host API calls** stay on your own SillyTavern server.
- There is no telemetry, analytics, crash reporting, hidden tracking, account system or paid service (SillyTavern-Content rules 11 and 12).

## License

MIT License — Copyright (c) 2026 Neohero521. See [LICENSE](./LICENSE). Third-party runtimes referenced by generated cards retain their own licenses (see [Remote resources](#remote-resources--third-party-runtimes)).

## Issues

Bug reports and feature requests: <https://github.com/Neohero521/sillytavern-card-writer/issues>. Please include your SillyTavern version, extension version/commit, and the relevant console output when reporting a problem.
