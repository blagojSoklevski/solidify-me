#!/usr/bin/env python3
"""Generate docs/assets/demo.gif — colored solidify-me terminal walkthrough."""

from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

OUT = Path(__file__).resolve().parent / "demo.gif"
W, H = 960, 560
BG = (13, 17, 23)
CYAN = (34, 211, 238)
GREEN = (74, 222, 128)
FG = (230, 237, 243)
DIM = (139, 148, 158)
TITLEBAR = (22, 27, 34)

LOGO = [
    r" ____        _ _     _ _  __       __  __      ",
    r"/ ___|  ___ | (_) __| (_)/ _|_   _|  \/  | ___ ",
    r"\___ \ / _ \| | |/ _` | | |_| | | | |\/| |/ _ \\",
    r" ___) | (_) | | | (_| | |  _| |_| | |  | |  __/",
    r"|____/ \___/|_|_|\__,_|_|_|  \__, |_|  |_|\___|",
    r"                            |___/              ",
]

# Cyan → emerald across logo lines
LOGO_COLORS = [
    (34, 211, 238),
    (45, 212, 191),
    (52, 211, 153),
    (74, 222, 128),
    (34, 197, 94),
    (22, 163, 74),
]

TABLE = [
    "depth  path        component  hooks",
    "-----  ----------  ---------  --------",
    "0      Button.tsx  yes        useState",
    "1      App.tsx     yes        —",
]


def load_font(size: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    for path in (
        "/System/Library/Fonts/Menlo.ttc",
        "/System/Library/Fonts/Supplemental/Courier New.ttf",
        "/System/Library/Fonts/SFNSMono.ttf",
    ):
        try:
            return ImageFont.truetype(path, size=size, index=0)
        except OSError:
            continue
    return ImageFont.load_default()


def new_canvas() -> tuple[Image.Image, ImageDraw.ImageDraw]:
    img = Image.new("RGB", (W, H), BG)
    draw = ImageDraw.Draw(img)
    # Window chrome
    draw.rounded_rectangle((12, 12, W - 12, H - 12), radius=12, fill=TITLEBAR)
    draw.rounded_rectangle((12, 44, W - 12, H - 12), radius=12, fill=BG)
    draw.rectangle((12, 44, W - 12, 56), fill=BG)
    # Traffic lights
    for x, c in ((36, (255, 95, 86)), (56, (255, 189, 46)), (76, (39, 201, 63))):
        draw.ellipse((x, 22, x + 12, 34), fill=c)
    title = load_font(13)
    draw.text((100, 20), "solidify-me — zsh", fill=DIM, font=title)
    return img, draw


def draw_lines(
    draw: ImageDraw.ImageDraw,
    lines: list[tuple[str, tuple[int, int, int]]],
    start_y: int,
    size: int = 15,
    gap: int = 20,
) -> None:
    font = load_font(size)
    y = start_y
    for text, color in lines:
        draw.text((36, y), text, fill=color, font=font)
        y += gap


def frame_prompt(partial: str, cursor: bool = True) -> Image.Image:
    img, draw = new_canvas()
    suffix = "█" if cursor else " "
    draw_lines(
        draw,
        [
            (f"$ {partial}{suffix}", FG),
        ],
        start_y=72,
        size=16,
        gap=22,
    )
    return img


def frame_banner_and_cmd() -> Image.Image:
    img, draw = new_canvas()
    lines: list[tuple[str, tuple[int, int, int]]] = [
        *[(line, LOGO_COLORS[i]) for i, line in enumerate(LOGO)],
        ("", BG),
        (
            "solidify-me  v0.1.0  Ordered + verified React → Solid 2.0 (alpha)",
            GREEN,
        ),
        ("", BG),
        ("$ solidify-me scan ./fixtures/react-counter", FG),
    ]
    draw_lines(draw, lines, start_y=64, size=14, gap=18)
    return img


def frame_full(cursor: bool = True) -> Image.Image:
    img, draw = new_canvas()
    lines: list[tuple[str, tuple[int, int, int]]] = [
        *[(line, LOGO_COLORS[i]) for i, line in enumerate(LOGO)],
        ("", BG),
        (
            "solidify-me  v0.1.0  Ordered + verified React → Solid 2.0 (alpha)",
            GREEN,
        ),
        ("", BG),
        ("$ solidify-me scan ./fixtures/react-counter", FG),
        ("", BG),
        *[(line, DIM if i < 2 else FG) for i, line in enumerate(TABLE)],
        ("", BG),
        ("2 file(s), max depth 1", GREEN),
        ("", BG),
        (f"$ {'█' if cursor else ' '}", FG),
    ]
    draw_lines(draw, lines, start_y=56, size=13, gap=17)
    return img


def main() -> None:
    cmd = "solidify-me scan ./fixtures/react-counter"
    frames: list[Image.Image] = []
    durations: list[int] = []

    # Typing the command
    for i in range(0, len(cmd) + 1, 3):
        frames.append(frame_prompt(cmd[:i], cursor=True))
        durations.append(80)
    frames.append(frame_prompt(cmd, cursor=False))
    durations.append(350)

    # Banner appears
    frames.append(frame_banner_and_cmd())
    durations.append(700)

    # Full result + blink cursor
    frames.append(frame_full(cursor=True))
    durations.append(900)
    frames.append(frame_full(cursor=False))
    durations.append(450)
    frames.append(frame_full(cursor=True))
    durations.append(900)

    frames[0].save(
        OUT,
        save_all=True,
        append_images=frames[1:],
        duration=durations,
        loop=0,
        optimize=True,
    )
    print(f"Wrote {OUT} ({OUT.stat().st_size} bytes, {len(frames)} frames)")


if __name__ == "__main__":
    main()
