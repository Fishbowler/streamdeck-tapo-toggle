#!/bin/bash
# Control a Tapo P110 smart plug on the local network.
#
# Usage: plug.sh on|off|toggle|status|state
#
#   on, off, toggle, status  print the resulting state as exactly "on" or "off"
#                            (machine-readable; used by the Stream Deck plugin)
#   state                    full human-readable device info
#
# Exits non-zero on any failure (unreachable, auth error, timeout), with the
# error on stderr.
#
# Settings come from plug.conf next to this script (not committed), one
# KEY=value per line. Environment variables of the same name take precedence.
#   PLUG_HOST=192.168.1.50      required: the plug's IP address
#   KASA_TYPE=smart             optional: pin the connection settings reported
#   KASA_ENCRYPT_TYPE=klap        by `kasa discover config` to skip discovery
#   KASA_LOGIN_VERSION=2          on each call (faster); without them kasa
#   KASA_HTTPS=false              works them out every time
#
# Credentials come from the macOS login Keychain (service "tapo-plug"):
#   security add-generic-password -s tapo-plug -a you@example.com -w
# (-w with no value prompts for the password, so it never hits shell history.)

set -euo pipefail

KEYCHAIN_SERVICE="tapo-plug"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
KASA="$SCRIPT_DIR/.venv/bin/kasa"
CONF="$SCRIPT_DIR/plug.conf"

usage() {
  echo "Usage: $(basename "$0") on|off|toggle|status|state" >&2
  exit 2
}

[[ $# -eq 1 ]] || usage
case "$1" in
  on|off|toggle|status|state) action="$1" ;;
  *) usage ;;
esac

# Load plug.conf. Parsed rather than sourced, so it can only set known keys.
if [[ -f "$CONF" ]]; then
  lineno=0
  while IFS= read -r line || [[ -n "$line" ]]; do
    lineno=$((lineno + 1))
    [[ "$line" =~ ^[[:space:]]*(#|$) ]] && continue
    if [[ ! "$line" =~ ^[[:space:]]*([A-Z_]+)[[:space:]]*=[[:space:]]*\"?([^\"]*)\"?[[:space:]]*$ ]]; then
      echo "plug.conf line $lineno: expected KEY=value: $line" >&2
      exit 1
    fi
    key="${BASH_REMATCH[1]}" value="${BASH_REMATCH[2]}"
    case "$key" in
      PLUG_HOST|KASA_TYPE|KASA_ENCRYPT_TYPE|KASA_LOGIN_VERSION|KASA_HTTPS)
        # Environment wins over the file.
        [[ -n "${!key:-}" ]] || declare "$key=$value" ;;
      *) echo "plug.conf line $lineno: unknown setting '$key'" >&2; exit 1 ;;
    esac
  done < "$CONF"
fi

if [[ -z "${PLUG_HOST:-}" ]]; then
  echo "PLUG_HOST is not set. Copy plug.conf.example to $CONF and set" >&2
  echo "PLUG_HOST to your plug's IP address." >&2
  exit 1
fi

[[ -x "$KASA" ]] || { echo "kasa not found at $KASA; run: python3 -m venv .venv && .venv/bin/pip install python-kasa" >&2; exit 1; }

# Read the account (email) and password from Keychain.
if ! entry="$(security find-generic-password -s "$KEYCHAIN_SERVICE" 2>/dev/null)"; then
  echo "No Keychain entry for service '$KEYCHAIN_SERVICE'. Add one with:" >&2
  echo "  security add-generic-password -s $KEYCHAIN_SERVICE -a you@example.com -w" >&2
  exit 1
fi
KASA_USERNAME="$(awk -F'"' '/"acct"/ {print $4}' <<<"$entry")"
KASA_PASSWORD="$(security find-generic-password -s "$KEYCHAIN_SERVICE" -w)"

# Passed via environment rather than argv so the password isn't visible in `ps`.
export KASA_HOST="$PLUG_HOST" KASA_USERNAME KASA_PASSWORD

# Optional connection settings (see plug.conf above); unset means kasa
# discovers them on each call.
for key in KASA_TYPE KASA_ENCRYPT_TYPE KASA_LOGIN_VERSION KASA_HTTPS; do
  if [[ -n "${!key:-}" ]]; then export "$key"; else unset "$key"; fi
done

# Run kasa, capturing stdout; on failure, pass its output to stderr and exit.
run_kasa() {
  local out
  if ! out="$("$KASA" "$@" 2>&1)"; then
    echo "$out" >&2
    exit 1
  fi
  printf '%s\n' "$out"
}

case "$action" in
  state)
    exec "$KASA" state
    ;;
  status)
    out="$(run_kasa feature state)"
    case "$out" in
      *": True")  echo on ;;
      *": False") echo off ;;
      *) echo "Unexpected output from kasa: $out" >&2; exit 1 ;;
    esac
    ;;
  toggle)
    # kasa reads the current state, flips it and reports which way it went,
    # so the new state comes back from a single handshake.
    out="$(run_kasa toggle)"
    case "$out" in
      "Turning on "*)  echo on ;;
      "Turning off "*) echo off ;;
      *) echo "Unexpected output from kasa: $out" >&2; exit 1 ;;
    esac
    ;;
  on|off)
    run_kasa "$action" >/dev/null
    echo "$action"
    ;;
esac
