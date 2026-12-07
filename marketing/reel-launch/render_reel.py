"""BeYours launch reel: 10 s, 1080x1920, 30 fps.

Reads photos from assets/ (see CODEX_PROMPT.md), shows a gray placeholder for any that are missing,
and pipes frames into ffmpeg. Run through render.sh (it sets up Pillow with Arabic shaping).
"""

from __future__ import annotations

import math
import os
import subprocess
import sys
from functools import lru_cache

from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
ASSETS = os.path.join(HERE, "assets")
BRAND = os.path.join(ROOT, "public", "brand")
FONTS = os.path.join(ROOT, "node_modules", "@fontsource")
OUT = os.path.join(HERE, "out", "beyours-launch-reel.mp4")

W, H, FPS, DUR = 1080, 1920, 30, 10.0
PINK, YELLOW, BLUE = (246, 8, 131), (255, 191, 3), (36, 3, 184)

FONT_AR = os.path.join(FONTS, "baloo-bhaijaan-2", "files", "baloo-bhaijaan-2-arabic-800-normal.woff")
FONT_EN = os.path.join(FONTS, "fredoka", "files", "fredoka-latin-600-normal.woff")


# ---------- easing ----------
def clamp(x, a=0.0, b=1.0):
    return max(a, min(b, x))


def prog(t, start, length):
    return clamp((t - start) / length)


def ease_out(x):
    return 1 - (1 - x) ** 3


def ease_in_out(x):
    return 4 * x**3 if x < 0.5 else 1 - (-2 * x + 2) ** 3 / 2


def ease_back(x, s=1.9):
    x -= 1
    return 1 + (s + 1) * x**3 + s * x**2


# ---------- images ----------
@lru_cache(None)
def photo(name: str) -> Image.Image:
    path = os.path.join(ASSETS, name)
    if os.path.exists(path):
        return Image.open(path).convert("RGB")
    ph = Image.new("RGB", (1024, 1536), (70, 70, 78))
    d = ImageDraw.Draw(ph)
    d.rectangle((20, 20, 1003, 1515), outline=(130, 130, 140), width=6)
    d.text((512, 768), f"PLACEHOLDER\n{name}", font=ImageFont.truetype(FONT_EN, 64),
           fill=(200, 200, 210), anchor="mm", align="center")
    return ph


@lru_cache(None)
def brand(name: str, height: int) -> Image.Image:
    im = Image.open(os.path.join(BRAND, name)).convert("RGBA")
    w = round(im.width * height / im.height)
    return im.resize((w, height), Image.LANCZOS)


def cover(img: Image.Image, zoom: float, cx=0.5, cy=0.5) -> Image.Image:
    """Crop img to fill the 9:16 frame, zoomed in by `zoom`, centred near (cx, cy)."""
    s = max(W / img.width, H / img.height) * zoom
    cw, ch = W / s, H / s
    x0 = clamp(cx * img.width - cw / 2, 0, img.width - cw)
    y0 = clamp(cy * img.height - ch / 2, 0, img.height - ch)
    return img.resize((W, H), Image.BICUBIC, box=(x0, y0, x0 + cw, y0 + ch))


@lru_cache(None)
def vignette() -> Image.Image:
    """Soft dark edges + darker bottom/top so white text always reads."""
    small = Image.new("L", (108, 192), 0)
    px = small.load()
    for y in range(192):
        for x in range(108):
            dx, dy = (x - 54) / 54, (y - 96) / 96
            edge = clamp((math.hypot(dx, dy) - 0.75) / 0.7) * 120
            band = clamp((abs(dy) - 0.45) / 0.55) * 110
            px[x, y] = int(min(200, edge + band))
    mask = small.resize((W, H), Image.BICUBIC).filter(ImageFilter.GaussianBlur(8))
    v = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    v.putalpha(mask)
    return v


# ---------- text ----------
@lru_cache(None)
def text_sprite(text: str, size: int, arabic: bool, color=(255, 255, 255)) -> Image.Image:
    font = ImageFont.truetype(FONT_AR if arabic else FONT_EN, size)
    kw = {"direction": "rtl", "language": "ar"} if arabic else {}
    l, t, r, b = font.getbbox(text, **kw)
    pad = 40
    sw, sh = r - l + pad * 2, b - t + pad * 2
    shadow = Image.new("RGBA", (sw, sh), (0, 0, 0, 0))
    ImageDraw.Draw(shadow).text((pad - l + 4, pad - t + 6), text, font=font, fill=(0, 0, 0, 170), **kw)
    shadow = shadow.filter(ImageFilter.GaussianBlur(10))
    ImageDraw.Draw(shadow).text((pad - l, pad - t), text, font=font, fill=color + (255,), **kw)
    return shadow


@lru_cache(None)
def pill(text: str, size: int, arabic: bool, bg=(0, 0, 0), fg=(255, 255, 255)) -> Image.Image:
    """Brand 'sticker' pill: 3px black border, 4px offset black shadow."""
    font = ImageFont.truetype(FONT_AR if arabic else FONT_EN, size)
    kw = {"direction": "rtl", "language": "ar"} if arabic else {}
    l, t, r, b = font.getbbox(text, **kw)
    px, py = 34, 16
    w, h = r - l + px * 2, b - t + py * 2
    im = Image.new("RGBA", (w + 8, h + 8), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle((5, 5, w + 4, h + 4), radius=h // 2, fill=(0, 0, 0, 255))
    d.rounded_rectangle((0, 0, w, h), radius=h // 2, fill=bg + (255,), outline=(0, 0, 0, 255), width=3)
    d.text((px - l, py - t), text, font=font, fill=fg + (255,), **kw)
    return im


def with_alpha(sprite: Image.Image, a: float) -> Image.Image:
    if a >= 1:
        return sprite
    out = sprite.copy()
    out.putalpha(sprite.getchannel("A").point(lambda v: int(v * a)))
    return out


def place(frame: Image.Image, sprite: Image.Image, cx: float, cy: float, a=1.0, scale=1.0, rot=0.0):
    if a <= 0.01 or scale <= 0.01:
        return
    s = sprite
    if scale != 1.0:
        s = s.resize((max(1, round(s.width * scale)), max(1, round(s.height * scale))), Image.BICUBIC)
    if rot:
        s = s.rotate(rot, Image.BICUBIC, expand=True)
    s = with_alpha(s, a)
    frame.alpha_composite(s, (round(cx - s.width / 2), round(cy - s.height / 2)))


def caption(frame, t, start, end, ar: str, en: str, y: float):
    """Arabic line on top, English under it; slides up in, fades out."""
    a_in = ease_out(prog(t, start, 0.35))
    a_out = 1 - prog(t, end - 0.2, 0.2)
    a = a_in * a_out
    dy = (1 - a_in) * 40
    place(frame, text_sprite(ar, 104, True), W / 2, y + dy, a)
    en_in = ease_out(prog(t, start + 0.12, 0.35))
    place(frame, text_sprite(en, 54, False), W / 2, y + 112 + (1 - en_in) * 40, en_in * a_out)


def flash(frame, t, at, length=0.16, strength=0.85):
    p = prog(t, at, length)
    if 0 <= t - at < length:
        a = (1 - p) * strength
        frame.alpha_composite(Image.new("RGBA", (W, H), (255, 255, 255, int(255 * a))))


def sticker(frame, t, start, name, h, x, y, rot):
    p = prog(t, start, 0.45)
    if p <= 0:
        return
    wob = math.sin((t - start) * 5) * 3 * p
    place(frame, brand(name, h), x, y, min(1, p * 4), ease_back(p), rot + wob)


# ---------- timeline ----------
CUTS = [2.1, 3.1, 4.3, 5.3, 6.3, 7.3]


# (start, end, photo, crop centre x, y). A clip in assets/clips/<same name>.mp4 replaces the photo.
SHOTS = [(0.0, 2.1, "01-drawing.png", 0.5, 0.55), (2.1, 3.1, "02-phone-drawing.png", 0.5, 0.45),
         (3.1, 4.3, "03-phone-design.png", 0.5, 0.45), (4.3, 5.3, "04-kid-jump.png", 0.5, 0.45),
         (5.3, 6.3, "05-kid-print.png", 0.5, 0.55), (6.3, 7.3, "06-kid-proud.png", 0.5, 0.42),
         (7.3, DUR, "07-endcard.png", 0.5, 0.5)]
# Seconds into each clip where the reel starts using it (skip the still-looking first frames).
CLIP_START = {"01-drawing": 0.3, "02-phone-drawing": 0.4, "03-phone-design": 0.4, "04-kid-jump": 0.2,
              "05-kid-print": 0.3, "06-kid-proud": 0.3, "07-endcard": 0.2}
FRAMES = os.path.join(HERE, "out", "frames")


@lru_cache(None)
def clip_frames(stem: str, length: float) -> list[str]:
    """Decode the part of clips/<stem>.mp4 the reel uses into 1080x1920 JPEGs; [] if there is no clip."""
    src = os.path.join(ASSETS, "clips", stem + ".mp4")
    if not os.path.exists(src):
        return []
    folder = os.path.join(FRAMES, stem)
    os.makedirs(folder, exist_ok=True)
    for f in os.listdir(folder):
        os.remove(os.path.join(folder, f))
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-ss", str(CLIP_START.get(stem, 0.3)), "-i", src,
                    "-t", f"{length + 0.2:.2f}", "-an", "-vf",
                    f"fps={FPS},scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H}",
                    "-q:v", "2", os.path.join(folder, "%04d.jpg")], check=True)
    return sorted(os.path.join(folder, f) for f in os.listdir(folder))


def shot_image(start: float, end: float, name: str, t: float) -> tuple[Image.Image, bool]:
    frames = clip_frames(name[:-4], end - start)
    if frames:
        i = min(len(frames) - 1, int((t - start) * FPS))
        return Image.open(frames[i]).convert("RGB"), True
    return photo(name), False


def background(t: float) -> Image.Image:
    for start, end, name, cx, cy in SHOTS:
        if t < end or end == DUR:
            break
    img, moving = shot_image(start, end, name, t)
    lt, length = t - start, end - start
    if start in (4.3, 5.3, 6.3):  # kid shots: punch-in on the cut
        zoom = 1.0 + 0.10 * (1 - ease_out(clamp(lt / 0.35)))
        return cover(img, zoom + (0 if moving else 0.04 * lt), cx, cy)
    if moving:  # the clip has its own camera move
        return cover(img, 1.0 + 0.02 * lt / length, cx, cy)
    if start == 0.0:
        return cover(img, 1.06 + 0.10 * ease_in_out(lt / length), cx, cy)
    if start == 2.1:
        return cover(img, 1.04 + 0.05 * lt, cx, cy)
    if start == 3.1:
        return cover(img, 1.09 + 0.05 * lt, cx, cy)
    return cover(img, 1.0 + 0.04 * ease_in_out(lt / length), cx, cy)


def scan(frame, t):
    """Light sweep over the phone when the drawing turns into the design."""
    p = prog(t, 3.0, 0.35)
    if not 0 < p < 1:
        return
    band = Image.new("L", (1, 400))
    for i in range(400):
        band.putpixel((0, i), int(170 * math.sin(math.pi * i / 400)))
    band = band.resize((W, 400))
    glow = Image.new("RGBA", (W, 400), (255, 255, 255, 0))
    glow.putalpha(band)
    frame.alpha_composite(glow, (0, round(-400 + (H + 400) * ease_in_out(p))))


def render(t: float) -> Image.Image:
    frame = background(t).convert("RGBA")
    if t < 7.3:
        frame.alpha_composite(vignette())

    # S1
    caption(frame, t, 0.25, 2.1, "رسمة ابنك", "Your kid's drawing", 330)
    # S2
    scan(frame, t)
    caption(frame, t, 2.2, 4.3, "بقت تصميم في ثواني", "becomes a design in seconds", 330)
    if 2.1 <= t < 4.3:
        sticker(frame, t, 2.15, "bolt.png", 190, W - 210, 1330, -12)
    # S3
    caption(frame, t, 4.4, 7.3, "وبقت تيشيرت بتاعه", "...and a tee that's all theirs", 1330)
    if 4.3 <= t < 7.3:
        sticker(frame, t, 5.35, "lips.png", 130, 190, 1110, 10)
        sticker(frame, t, 6.35, "peace-hand.png", 150, W - 220, 1100, -8)
    # S4 end card
    if t >= 7.3:
        lp = prog(t, 7.45, 0.5)
        place(frame, brand("logo.png", 250), W / 2, 420, min(1, lp * 3), 1.0 + 1.2 * (1 - ease_back(lp, 1.4)))
        sticker(frame, t, 7.85, "bolt.png", 150, 150, 215, -14)
        sticker(frame, t, 8.0, "lips.png", 100, W - 150, 640, 12)
        sticker(frame, t, 8.15, "peace-hand.png", 110, W - 200, 215, 8)
        tp = ease_out(prog(t, 8.1, 0.35))
        place(frame, pill("صمّم تيشيرتك", 80, True), W / 2, 690 + (1 - tp) * 40, tp)
        ep = ease_out(prog(t, 8.25, 0.35))
        place(frame, text_sprite("Design your own tee", 58, False), W / 2, 815 + (1 - ep) * 40, ep)
        bp = prog(t, 8.6, 0.45)
        place(frame, pill("اللينك في البايو", 56, True, bg=(255, 255, 255), fg=(0, 0, 0)),
              W / 2, 1380, min(1, bp * 3), ease_back(bp))
        place(frame, text_sprite("Link in bio", 46, False), W / 2, 1480, min(1, bp * 3))

    for c in CUTS:
        flash(frame, t, c, 0.14, 0.55 if c in (4.3, 7.3) else 0.35)
    return frame.convert("RGB")


def main():
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    if len(sys.argv) > 1 and sys.argv[1] == "--stills":  # one still per scene, for checking
        for t in (1.2, 2.6, 3.7, 4.8, 5.8, 6.8, 9.5):
            render(t).save(os.path.join(HERE, "out", f"still-{t:.1f}s.jpg"), quality=88)
        return
    missing = [n for n in ("01-drawing.png", "02-phone-drawing.png", "03-phone-design.png", "04-kid-jump.png",
                           "05-kid-print.png", "06-kid-proud.png", "07-endcard.png")
               if not os.path.exists(os.path.join(ASSETS, n))]
    if missing:
        print("Using placeholders for:", ", ".join(missing))
    clips = [s[2][:-4] for s in SHOTS if os.path.exists(os.path.join(ASSETS, "clips", s[2][:-4] + ".mp4"))]
    print("Video clips:", ", ".join(clips) or "none (photos only)")
    ff = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24",
                           "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
                           "-c:v", "libx264", "-preset", "slow", "-crf", "17", "-pix_fmt", "yuv420p",
                           "-movflags", "+faststart", OUT], stdin=subprocess.PIPE)
    n = int(DUR * FPS)
    for i in range(n):
        ff.stdin.write(render(i / FPS).tobytes())
        if i % 30 == 0:
            print(f"  {i // FPS}s / {int(DUR)}s", flush=True)
    ff.stdin.close()
    ff.wait()
    print("Saved", OUT)


if __name__ == "__main__":
    main()
