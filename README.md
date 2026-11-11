# tap-p100

Turn a Tapo P110 smart plug on and off from the command line, so it can be
triggered from an Elgato Stream Deck. The script talks to the plug over the
local network; no cloud involved.

```sh
./plug.sh on | off | toggle | status   # prints "on" or "off"
./plug.sh state                        # full device info
```

## Setup (new machine)

1. **Tapo app:** Me → Third-Party Services → enable **Third-Party
   Compatibility**. Local control fails without it.
2. **Network:** give the plug a DHCP reservation, then create your
   (git-ignored) config and set `PLUG_HOST` to the plug's IP:
   ```sh
   cp plug.conf.example plug.conf
   ```
3. **Install python-kasa** into a venv inside this folder (the script expects
   `.venv/bin/kasa`):
   ```sh
   brew install python@3.15
   /opt/homebrew/opt/python@3.15/bin/python3.15 -m venv .venv
   .venv/bin/pip install python-kasa
   ```
   Building from the versioned `python@3.15` path (and installing it
   explicitly) stops a Homebrew Python upgrade or `brew autoremove` from
   breaking the venv.
4. **Store your Tapo account in the Keychain.** `-w` with no value prompts for
   the password, so it stays out of shell history:
   ```sh
   security add-generic-password -s tapo-plug -a YOUR_TAPO_EMAIL -w
   ```
5. **Test:** `./plug.sh state`

## Stream Deck

A private plugin in `streamdeck-plugin/` adds a **Tapo Toggle** key that shows
the plug's state as a studio "ON AIR" sign (lit red = on, dark = off, amber
`?` badge = unreachable) and toggles it when pressed. It polls once a minute, so changes made elsewhere can take up to
a minute to show. Needs Node 20+ to build.

```sh
cd streamdeck-plugin
npm install
npm run build
npx streamdeck link net.fishbowler.tapo-toggler.sdPlugin
```

Then drag **Tapo Toggler → Tapo Toggle** onto a key. Keep the plugin's own
images: a custom image set on the key hides the unreachable state. After code changes, run
`npm run build && npx streamdeck restart net.fishbowler.tapo-toggler`.
The plugin finds `plug.sh` by following the link back into this repo, so
install it with `link` rather than a packed `.streamDeckPlugin`, and re-link
if you move the repo.

No plugin? A macOS Shortcut with a **Run Shell Script** action running
`plug.sh toggle`, assigned via Stream Deck's Shortcuts action, also works
(without the state display).

## Troubleshooting

- **Stops working after a Tapo firmware update:** upgrade the library
  (`.venv/bin/pip install -U python-kasa`), then re-check the connection
  settings:
  ```sh
  KASA_USERNAME=you@example.com KASA_PASSWORD=... \
    .venv/bin/kasa --host <plug IP> discover config
  ```
  If you've pinned `KASA_TYPE` / `KASA_ENCRYPT_TYPE` / `KASA_LOGIN_VERSION` /
  `KASA_HTTPS` in `plug.conf`, update them to match, or remove them to let
  kasa work them out on each call.
- **Occasional timeouts / `?` on the key:** the plug's Wi-Fi signal is weak
  (RSSI around −71). The key recovers on the next poll or press.
- **Keychain prompts:** if macOS asks for Keychain access when the plugin
  runs, choose **Always Allow**; a prompt left unanswered makes the key show
  `?`.
