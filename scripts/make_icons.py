from pathlib import Path

from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parent.parent / "public" / "icons"
OUT.mkdir(parents=True, exist_ok=True)

BG = (89, 33, 0, 255)
FG = (255, 230, 216, 255)


def draw_icon(size: int, padding_ratio: float) -> Image.Image:
    scale = 4
    big = size * scale
    image = Image.new("RGBA", (big, big), BG)
    draw = ImageDraw.Draw(image)
    inset = big * padding_ratio
    stroke = max(2, int(big * 0.045))
    draw.ellipse([inset, inset, big - inset, big - inset], outline=FG, width=stroke)
    cx = cy = big / 2
    radius = (big - 2 * inset) / 2
    draw.line([cx, cy, cx, cy - radius * 0.58], fill=FG, width=stroke)
    draw.line([cx, cy, cx + radius * 0.4, cy + radius * 0.12], fill=FG, width=stroke)
    dot = max(2, int(big * 0.022))
    draw.ellipse([cx - dot, cy - dot, cx + dot, cy + dot], fill=FG)
    return image.resize((size, size), Image.LANCZOS)


for size, pad, name in [
    (192, 0.20, "icon-192.png"),
    (512, 0.20, "icon-512.png"),
    (512, 0.30, "maskable-512.png"),
    (180, 0.22, "apple-touch-icon.png"),
]:
    draw_icon(size, pad).save(OUT / name)

print("written:", ", ".join(p.name for p in sorted(OUT.glob("*.png"))))
