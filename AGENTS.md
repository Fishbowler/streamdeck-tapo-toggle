# Agent notes

Personal utility: a bash wrapper (`plug.sh`) around the python-kasa CLI to
switch one Tapo P110 plug, plus a private Stream Deck plugin that shows the
plug's state on a key and toggles it. See README.md for setup and usage.

## Layout

- `plug.sh` — reads creds from Keychain, settings from `plug.conf`, runs
  `.venv/bin/kasa`.
  `on|off|toggle|status` print exactly `on`/`off` (the plugin's contract;
  `toggle` gets the new state from kasa's "Turning on/off" line, so one
  handshake). `state` is the human-readable dump. Non-zero exit + stderr on
  failure.
- `plug.conf` — git-ignored local settings: `PLUG_HOST` (required) plus
  optional pinned `KASA_TYPE` / `KASA_ENCRYPT_TYPE` / `KASA_LOGIN_VERSION` /
  `KASA_HTTPS`. Parsed, not sourced: only those keys are accepted, and env
  vars of the same name win. Without the pins kasa auto-detects (~0.44s vs
  ~0.39s pinned on this plug), so `plug.sh` has no connection defaults.
  `plug.conf.example` is the tracked template; keep it in step with the keys
  `plug.sh` accepts.
- `.venv/` — project-local venv with python-kasa (0.12.0 at time of writing),
  built from `/opt/homebrew/opt/python@3.15` (marked installed-on-request in
  Homebrew so autoremove keeps it). Don't install Python packages globally.
- `streamdeck-plugin/` — Stream Deck plugin `net.fishbowler.tapo-toggler`
  (SDK v3, `@elgato/streamdeck` 3.0.4, TypeScript + rollup, from the
  `@elgato/cli` template; CLI is a local dev dependency, use `npx streamdeck`).
  - `src/controller.ts` — state + scheduling, no Stream Deck imports; unit
    tested in `test/` (`npm test`, Node type stripping, so no TS-only runtime
    syntax in that file).
  - `src/plug.ts` — runs `plug.sh`, 15s kill timeout. Locates it by
    resolving the `streamdeck link` symlink from `bin/plugin.js` and going up
    three levels (`locatePlugScript`, tested in `test/plug.test.ts`), so it
    only works linked, not packed; a missing script fails with a message
    saying so.
  - `src/actions/tapo-toggle.ts` — the one action.
  - `net.fishbowler.tapo-toggler.sdPlugin/` — manifest, images; `bin/` is
    build output.
  - `scripts/gen-images.py` — generates all images (edit this, not the
    SVGs): neon "ON AIR" sign, lit red = on, dark = off, dark + amber `?`
    corner badge = unknown. Letters are stroked paths and the glow is layered
    strokes (no `<text>`, no SVG filters) so Stream Deck renders them
    reliably. The marketplace icon must be PNG (`streamdeck validate`
    enforces it), so the script renders it with ImageMagick.

## Device facts

- Host `192.168.20.118` (DHCP reservation, set in `plug.conf`), alias "Plug 5 - P110",
  hardware 1.0, firmware 1.4.0 Build 251020.
- Connection: `SMART.TAPOPLUG`, KLAP v2, plain http, port 80; pinned in the
  user's `plug.conf`. A call takes ~0.4s, ~0.2s of that Python startup.
- Requires "Third-Party Compatibility" enabled in the Tapo app.
- Weak Wi-Fi (RSSI −71), so expect occasional timeouts.

## Plugin workflow

Installed via `streamdeck link` (symlink to the `.sdPlugin` folder here),
not a packed copy, so Stream Deck runs this working tree directly. From
`streamdeck-plugin/`:

- `npm test` — controller unit tests.
- `npm run build && npx streamdeck restart net.fishbowler.tapo-toggler` —
  rebuild and reload the live key.
- `npm run validate` — manifest/layout check; `npm run pack` — writes a
  `.streamDeckPlugin` to `dist/`.
- `npx streamdeck list` — confirm it's linked.
- Logs: `net.fishbowler.tapo-toggler.sdPlugin/logs/` (warn level and up;
  empty means no plug.sh failures).

## Plugin design decisions

Agreed with the user; don't change without asking.

- Two-state key: state 0 = off, 1 = on. `DisableAutomaticStates: true` so the
  key only changes once the plug confirms. Unreachable shows
  `unknown.svg` via `setImage` (never shown as "off"); failed press shows
  `showAlert()`. A user-set custom image on the key overrides `setImage`, so
  the unknown state only shows with the plugin's own images.
- Purpose: the plug drives an "On Air" light, hence the sign imagery and red
  for live.
- Press sends `toggle` (not on/off from cached state) and waits for the reply;
  no optimistic update. One command at a time; presses during a pending
  toggle are ignored; a press during a poll waits for it.
- Polls every 60s, only while a key is visible, and refreshes on appear. No
  wake-from-sleep refresh and no power-draw display (both declined).

## Conventions

- Credentials: Keychain generic password, service `tapo-plug`; account is
  the Tapo email. Passed to kasa via `KASA_USERNAME` / `KASA_PASSWORD` env
  vars, never argv. Never print, log or echo the password.
- The plug controls a real device. Use `state`/`status` freely to test, but
  don't run `on`/`off`/`toggle` (or press the key) without the user's say-so.
- Reading the Keychain from a new context (e.g. an agent's shell) can pop
  macOS prompts for the user; mention it when you do.
- `streamdeck link` writes into Stream Deck's Application Support folder
  (outside the project), so ask first.
- Keep docs in sync as part of every change, in the same piece of work:
  - **AGENTS.md:** update whenever a change affects anything recorded here
    (layout, device facts, settings, conventions). Remove stale entries
    rather than appending contradictions.
  - **README.md:** update only when user-facing setup, usage or
    troubleshooting changes. Keep it short: edit existing sections in
    preference to adding new ones, and leave implementation detail to
    AGENTS.md or the code.
- Re-derive connection settings with
  `.venv/bin/kasa --host <PLUG_HOST> discover config` (needs the env creds)
  if a firmware update breaks things, and update `plug.conf`.
- Intended to be shareable (MIT, see LICENSE) with users like the author
  (similar Mac, comfortable following the README): one plug, fixed artwork
  and manual setup are fine. Keep personal values in `plug.conf`, not in
  tracked files.
