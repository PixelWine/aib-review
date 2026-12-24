# -*- coding: utf-8 -*-
"""Generate PWA icons for the review page (no external dependencies beyond Pillow)."""
import os
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "icons")
os.makedirs(OUT, exist_ok=True)


def font(size, bold=True):
    for p in [r"C:\Windows\Fonts\seguisb.ttf", r"C:\Windows\Fonts\segoeuib.ttf", r"C:\Windows\Fonts\arialbd.ttf"]:
        if os.path.exists(p):
            try:
                return ImageFont.truetype(p, size)
            except Exception:
                pass
    return ImageFont.load_default()


def make(size):
    s = 4  # supersample
    W = size * s
    img = Image.new("RGB", (W, W), "#171a21")
    d = ImageDraw.Draw(img)
    # warm radial-ish glow top-left
    for i in range(40):
        a = int(70 * (1 - i / 40) ** 2)
        r = int(W * (0.55 - i * 0.01))
        d.ellipse([-r * 0.45, -r * 0.5, r, r * 0.65], fill=(23 + a // 3, 26 + a // 4, 33 + a // 5))
    for i in range(30):
        a = int(40 * (1 - i / 30) ** 2)
        r = int(W * (0.45 - i * 0.01))
        d.ellipse([W - r * 0.85, W - r * 0.85, W + r * 0.45, W + r * 0.45], fill=(23 + a // 5, 26 + a // 2, 33 + a // 2))
    # network nodes + edges (stylised deep net)
    amber = (253, 186, 116)
    teal = (94, 234, 212)
    pts = [(0.26, 0.30), (0.26, 0.52), (0.26, 0.74), (0.52, 0.40), (0.52, 0.64), (0.78, 0.50)]
    for a in pts[:3]:
        for b in pts[3:5]:
            d.line([a[0] * W, a[1] * W, b[0] * W, b[1] * W], fill=(110, 112, 120), width=max(1, int(W * 0.012)))
    for a in pts[3:5]:
        d.line([a[0] * W, a[1] * W, pts[5][0] * W, pts[5][1] * W], fill=(140, 130, 110), width=max(1, int(W * 0.014)))
    for (x, y) in pts[:3]:
        r = W * 0.062
        d.ellipse([x * W - r, y * W - r, x * W + r, y * W + r], fill=amber)
    for (x, y) in pts[3:5]:
        r = W * 0.062
        d.ellipse([x * W - r, y * W - r, x * W + r, y * W + r], fill=(250, 246, 238))
    x, y = pts[5]
    r = W * 0.082
    d.ellipse([x * W - r, y * W - r, x * W + r, y * W + r], fill=teal)
    # small "A" mark bottom-left
    f = font(int(W * 0.17))
    d.text((W * 0.105, W * 0.75), "AIB", font=font(int(W * 0.115)), fill=(246, 241, 231))
    img = img.resize((size, size), Image.LANCZOS)
    return img


def main():
    make(192).save(os.path.join(OUT, "icon-192.png"), optimize=True)
    make(512).save(os.path.join(OUT, "icon-512.png"), optimize=True)
    make(180).save(os.path.join(OUT, "apple-touch-icon.png"), optimize=True)
    print("icons written to", OUT)


if __name__ == "__main__":
    main()
