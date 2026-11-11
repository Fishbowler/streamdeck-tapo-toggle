#!/usr/bin/env python3
"""Generate the key and icon SVGs for the Tapo Toggle action.

The key shows a studio "ON AIR" neon sign: lit red when the plug is on, dark
when off, dark with an amber "?" when the plug can't be reached.

Letters are stroked paths (neon tubes) rather than <text>, so they don't
depend on fonts, and the glow is layered translucent strokes rather than SVG
filters, which Stream Deck's renderer may not support.

Run from streamdeck-plugin/:  python3 scripts/gen-images.py
Needs ImageMagick (`magick`) for the plugin icon, which must be PNG.
"""
import shutil
import subprocess
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "net.fishbowler.tapo-toggler.sdPlugin" / "imgs"

# Letter strokes on a 144x144 key. Two lines, cap height 30.
LETTERS = " ".join([
    # O N
    "M55 30a12 15 0 1 0 0.01 0z",
    "M78 60V30L100 60V30",
    # A I R
    "M36 114L48 84L60 114M40.8 102H55.2",
    "M72 84V114",
    "M84 114V84H96a7.5 7.5 0 0 1 0 15H84M95 99L106 114",
])
FRAME = "M26 14H118A14 14 0 0 1 132 28V116A14 14 0 0 1 118 130H26A14 14 0 0 1 12 116V28A14 14 0 0 1 26 14Z"


def tube(d: str, layers: list[tuple[str, float, float]]) -> str:
    """Draw path d once per (colour, width, opacity) layer, widest first."""
    return "".join(
        f'<path d="{d}" fill="none" stroke="{c}" stroke-width="{w}" stroke-opacity="{o}" '
        f'stroke-linecap="round" stroke-linejoin="round"/>'
        for c, w, o in layers
    )


def svg(body: str, size: int = 144) -> str:
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{size}" height="{size}" '
            f'viewBox="0 0 144 144">{body}</svg>\n')


LIT = [("#ff1a1a", 20, 0.10), ("#ff2020", 13, 0.22), ("#ff3030", 7, 1), ("#ffd6d6", 2.4, 0.9)]
LIT_FRAME = [("#ff1a1a", 14, 0.10), ("#ff2020", 9, 0.22), ("#ff3030", 4.5, 1), ("#ffd6d6", 1.4, 0.8)]
DARK = [("#3b2326", 7, 1), ("#4f3034", 2.4, 0.8)]
DARK_FRAME = [("#2e2224", 4.5, 1)]

on = svg(
    '<defs><radialGradient id="g" cx="50%" cy="50%" r="60%">'
    '<stop offset="0" stop-color="#ff2020" stop-opacity="0.28"/>'
    '<stop offset="1" stop-color="#ff2020" stop-opacity="0"/></radialGradient></defs>'
    '<rect width="144" height="144" fill="#140405"/>'
    '<rect width="144" height="144" fill="url(#g)"/>'
    + tube(FRAME, LIT_FRAME) + tube(LETTERS, LIT)
)

off_body = '<rect width="144" height="144" fill="#0e0d0e"/>' + tube(FRAME, DARK_FRAME) + tube(LETTERS, DARK)
off = svg(off_body)

# Unknown: the dark sign with an amber "?" badge in the corner, so it reads as
# "this sign, state unknown" without obscuring the letters.
BADGE_Q = "M113.5 22a5.5 5.5 0 1 1 7.5 5c-1.6 0.9-2.5 1.9-2.5 3.8"
unknown = svg(
    off_body
    + '<circle cx="118" cy="27" r="17" fill="#0e0d0e"/>'
    + '<circle cx="118" cy="27" r="14" fill="#e3b341"/>'
    + tube(BADGE_Q, [("#1a1406", 3.6, 1)])
    + '<circle cx="118.5" cy="35.6" r="2.1" fill="#1a1406"/>'
)

# Monochrome list icons: a tiny sign frame with a "live" dot and two bars.
small = ('<rect x="2" y="4.5" width="16" height="11" rx="2.5" fill="none" stroke="#ffffff" stroke-width="1.6"/>'
         '<circle cx="6.5" cy="10" r="1.8" fill="#ffffff"/>'
         '<path d="M10 8.2H15M10 11.8H14" stroke="#ffffff" stroke-width="1.6" stroke-linecap="round"/>')


def icon(size: int) -> str:
    return f'<svg xmlns="http://www.w3.org/2000/svg" width="{size}" height="{size}" viewBox="0 0 20 20">{small}</svg>\n'


files = {
    "actions/toggle/on.svg": on,
    "actions/toggle/off.svg": off,
    "actions/toggle/unknown.svg": unknown,
    "actions/toggle/icon.svg": icon(20),
    "plugin/category-icon.svg": icon(28),
}
for rel, content in files.items():
    path = OUT / rel
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(content)
    print("wrote", path.relative_to(OUT.parent.parent))

# The plugin (marketplace) icon must be PNG: render the lit sign at 288 and 576.
if not shutil.which("magick"):
    raise SystemExit("magick not found: brew install imagemagick")
for name, size in (("marketplace.png", 288), ("marketplace@2x.png", 576)):
    path = OUT / "plugin" / name
    subprocess.run(["magick", "-background", "none", "-density", str(size), str(OUT / "actions/toggle/on.svg"),
                    "-resize", f"{size}x{size}", str(path)], check=True)
    print("wrote", path.relative_to(OUT.parent.parent))
