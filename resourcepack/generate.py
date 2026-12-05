#!/usr/bin/env python3
"""Generates the PartyGames resource packs (original pixel art) for Java and Bedrock.

Output:
  dist/PartyGames-pack.zip       (Java server resource pack)
  dist/PartyGames-bedrock.mcpack (Bedrock pack for Geyser)
"""
import json, os, shutil, uuid, zipfile
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(ROOT, "build")
DIST = os.path.join(ROOT, "..", "dist")
JAVA_FORMAT = 97  # Minecraft 26.3

# 3x5 pixel font for letters
FONT = {
    "A": ["010", "101", "111", "101", "101"],
    "B": ["110", "101", "110", "101", "110"],
    "C": ["011", "100", "100", "100", "011"],
    "D": ["110", "101", "101", "101", "110"],
    "?": ["111", "001", "010", "000", "010"],
    "1": ["010", "110", "010", "010", "111"],
    "2": ["110", "001", "010", "100", "111"],
    "3": ["110", "001", "010", "001", "110"],
}


def img():
    return Image.new("RGBA", (16, 16), (0, 0, 0, 0))


def shade(c, f):
    return tuple(max(0, min(255, int(v * f))) for v in c[:3]) + (255,)


def letter(d, ch, x, y, color, scale=2):
    for r, row in enumerate(FONT[ch]):
        for c, v in enumerate(row):
            if v == "1":
                d.rectangle([x + c * scale, y + r * scale, x + c * scale + scale - 1, y + r * scale + scale - 1], fill=color)



# ---------------------------------------------------------------- vanilla-style finishing
def _op(im, x, y):
    return 0 <= x < im.width and 0 <= y < im.height and im.getpixel((x, y))[3] > 0


def finish(im, outline=0.42, light=1.18, dark=0.72):
    """Vanilla item look: light top-left edges, dark bottom-right edges, then a dark outline."""
    src = im.copy()
    out = im.copy()
    for y in range(16):
        for x in range(16):
            c = src.getpixel((x, y))
            if c[3] == 0:
                continue
            if not _op(src, x, y - 1) or not _op(src, x - 1, y):
                out.putpixel((x, y), shade(c, light))
            elif not _op(src, x, y + 1) or not _op(src, x + 1, y):
                out.putpixel((x, y), shade(c, dark))
    res = out.copy()
    for y in range(16):
        for x in range(16):
            if out.getpixel((x, y))[3] > 0:
                continue
            nb = [out.getpixel((x + dx, y + dy)) for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)) if _op(out, x + dx, y + dy)]
            if nb:
                darkest = min(nb, key=lambda c: sum(c[:3]))
                res.putpixel((x, y), shade(darkest, outline))
    return res


def px(im, pts, color):
    for p in pts:
        im.putpixel(p, color)


def token(color, ch):
    """Round coin with a letter (Trivia answers, vote options)."""
    im = img(); d = ImageDraw.Draw(im)
    d.ellipse([2, 2, 13, 13], fill=color)
    d.ellipse([4, 4, 11, 11], fill=shade(color, 0.9))
    im = finish(im)
    d = ImageDraw.Draw(im)
    letter(d, ch, 6, 5, shade(color, 0.45), scale=1) if False else None
    # 3x5 letter at 2x would be too big - draw 1x letter scaled to 4x6 feel: use thick 1px font
    for r, row in enumerate(FONT[ch]):
        for c, v in enumerate(row):
            if v == "1":
                x, y = 6 + c, 5 + r
                im.putpixel((x + 1, y + 1), shade(color, 0.5))
    for r, row in enumerate(FONT[ch]):
        for c, v in enumerate(row):
            if v == "1":
                im.putpixel((6 + c, 5 + r), (255, 255, 255, 255))
    return im


def lucky_block():
    """Block texture (blocks DO fill the square): noisy gold with a bevel and a ? mark."""
    import random
    r = random.Random(3)
    tones = [(255, 214, 56), (247, 196, 33), (236, 180, 20), (255, 228, 92)]
    im = Image.new("RGBA", (16, 16))
    for y in range(16):
        for x in range(16):
            im.putpixel((x, y), tones[r.choice([0, 0, 1, 1, 2, 3])] + (255,))
    for i in range(16):
        im.putpixel((i, 0), (255, 240, 150, 255)); im.putpixel((0, i), (255, 240, 150, 255))
        im.putpixel((i, 15), (176, 112, 6, 255)); im.putpixel((15, i), (176, 112, 6, 255))
    for i in range(1, 15):
        im.putpixel((i, 14), (206, 140, 12, 255)); im.putpixel((14, i), (206, 140, 12, 255))
    q = ["01110", "10001", "00001", "00110", "00100", "00000", "00100"]
    for yy, row in enumerate(q):
        for xx, v in enumerate(row):
            if v == "1":
                im.putpixel((6 + xx, 4 + yy), (150, 90, 0, 255))   # shadow
    for yy, row in enumerate(q):
        for xx, v in enumerate(row):
            if v == "1":
                im.putpixel((5 + xx, 3 + yy), (255, 255, 255, 255))
    return im


def knife():
    im = img()
    blade, edge, handle, guard = (222, 226, 234, 255), (170, 176, 190, 255), (122, 74, 40, 255), (64, 64, 74, 255)
    for i in range(9):                      # blade: 3px wide diagonal, tip top-right
        px(im, [(13 - i, 1 + i), (12 - i, 1 + i)], blade)
        if i > 0: px(im, [(13 - i, 2 + i)], edge)
    px(im, [(13, 1)], (250, 252, 255, 255))
    px(im, [(3, 9), (4, 10), (5, 11), (6, 12), (4, 9), (5, 10), (6, 11)], guard)
    for i in range(3):
        px(im, [(3 - i, 11 + i), (2 - i + 1, 12 + i)], handle)
    return finish(im)


def tablet():
    im = img(); d = ImageDraw.Draw(im)
    d.rectangle([3, 2, 12, 13], fill=(58, 62, 80, 255))
    d.rectangle([4, 3, 11, 11], fill=(96, 196, 236, 255))
    im = finish(im)
    for y, done in [(4, True), (7, True), (10, False)]:
        im.putpixel((5, y), (70, 220, 90, 255) if done else (230, 230, 230, 255))
        for x in range(7, 11):
            im.putpixel((x, y), (235, 245, 255, 255))
    im.putpixel((7, 12), (180, 180, 190, 255)); im.putpixel((8, 12), (180, 180, 190, 255))
    return im


def ballot():
    im = img(); d = ImageDraw.Draw(im)
    d.rectangle([2, 8, 13, 13], fill=(70, 120, 210, 255))
    d.rectangle([5, 2, 10, 8], fill=(246, 244, 236, 255))
    im = finish(im)
    px(im, [(6, 5), (7, 6), (8, 5), (9, 4)], (50, 170, 70, 255))
    for x in range(4, 12):
        im.putpixel((x, 9), (30, 50, 100, 255))
    return im


def star(color=(255, 210, 40, 255)):
    im = img(); d = ImageDraw.Draw(im)
    pts = [(7.5, 1.5), (9.5, 5.5), (13.5, 6), (10.5, 9), (11.5, 13), (7.5, 11), (3.5, 13), (4.5, 9), (1.5, 6), (5.5, 5.5)]
    d.polygon(pts, fill=color)
    im = finish(im)
    px(im, [(7, 5), (7, 6), (6, 6)], (255, 250, 210, 255))
    return im


def gamepad():
    im = img(); d = ImageDraw.Draw(im)
    body = (128, 82, 216, 255)
    d.rectangle([2, 5, 13, 10], fill=body)
    d.rectangle([3, 11, 5, 12], fill=body); d.rectangle([10, 11, 12, 12], fill=body)
    im = finish(im)
    px(im, [(4, 7), (5, 7), (6, 7), (5, 6), (5, 8)], (240, 240, 250, 255))
    px(im, [(10, 6)], (255, 90, 90, 255)); px(im, [(11, 7)], (90, 230, 120, 255)); px(im, [(9, 7)], (90, 170, 255, 255)); px(im, [(10, 8)], (255, 220, 70, 255))
    return im


def trophy():
    im = img(); d = ImageDraw.Draw(im)
    g = (250, 196, 40, 255)
    d.rectangle([4, 2, 11, 6], fill=g)
    d.rectangle([5, 7, 10, 7], fill=g)
    d.rectangle([7, 8, 8, 10], fill=g)
    d.rectangle([5, 11, 10, 12], fill=(150, 96, 50, 255))
    px(im, [(2, 3), (2, 4), (3, 5), (13, 3), (13, 4), (12, 5)], g)
    im = finish(im)
    px(im, [(5, 3), (5, 4)], (255, 248, 200, 255))
    return im


def leave():
    im = img(); d = ImageDraw.Draw(im)
    d.rectangle([3, 1, 9, 14], fill=(150, 98, 54, 255))
    im = finish(im)
    d = ImageDraw.Draw(im)
    d.rectangle([5, 3, 7, 6], fill=(118, 76, 40, 255)); d.rectangle([5, 9, 7, 12], fill=(118, 76, 40, 255))
    im.putpixel((8, 8), (255, 220, 80, 255))
    arrow = img()
    px(arrow, [(11, 7), (12, 7), (13, 7), (12, 6), (12, 8), (11, 5), (11, 9)], (230, 60, 50, 255))
    arrow = finish(arrow)
    im.alpha_composite(arrow)
    return im


def magnifier():
    im = img(); d = ImageDraw.Draw(im)
    d.ellipse([6, 1, 14, 9], fill=(80, 80, 92, 255))
    d.ellipse([8, 3, 12, 7], fill=(0, 0, 0, 0))
    for i in range(5):
        px(im, [(2 + i, 13 - i), (3 + i, 13 - i)], (126, 78, 40, 255))
    im = finish(im)
    d = ImageDraw.Draw(im)
    d.ellipse([8, 3, 12, 7], fill=(176, 222, 255, 170))
    im.putpixel((9, 4), (255, 255, 255, 230))
    return im


def bomb():
    im = img(); d = ImageDraw.Draw(im)
    d.ellipse([2, 4, 12, 14], fill=(74, 176, 70, 255))
    px(im, [(10, 3), (11, 2), (12, 2)], (128, 98, 62, 255))
    im = finish(im)
    px(im, [(13, 1)], (255, 210, 60, 255)); px(im, [(13, 0), (14, 1)], (255, 110, 30, 255))
    face = (28, 70, 26, 255)
    px(im, [(5, 8), (6, 8), (5, 9), (6, 9), (9, 8), (10, 8), (9, 9), (10, 9), (7, 10), (8, 10), (6, 11), (7, 11), (8, 11), (9, 11), (6, 12), (9, 12)], face)
    return im


def book_q():
    im = img(); d = ImageDraw.Draw(im)
    d.rectangle([3, 2, 12, 13], fill=(206, 64, 56, 255))
    d.rectangle([3, 12, 12, 13], fill=(236, 230, 214, 255))
    im = finish(im)
    for x in range(4, 13):
        im.putpixel((x, 12), (236, 230, 214, 255))
    q = ["111", "001", "010", "000", "010"]
    for yy, row in enumerate(q):
        for xx, v in enumerate(row):
            if v == "1":
                im.putpixel((7 + xx, 4 + yy), (255, 222, 90, 255))
    return im


def globe():
    im = img(); d = ImageDraw.Draw(im)
    d.ellipse([2, 2, 13, 13], fill=(64, 132, 226, 255))
    im = finish(im)
    land = (84, 186, 86, 255)
    for x, y, w, h in [(5, 4, 3, 2), (4, 6, 3, 3), (9, 7, 2, 4), (10, 4, 2, 2)]:
        for xx in range(x, x + w):
            for yy in range(y, y + h):
                im.putpixel((xx, yy), land)
    im.putpixel((5, 4), (150, 230, 140, 255))
    return im


def pick():
    im = img()
    head, stick = (110, 222, 230, 255), (138, 94, 52, 255)
    px(im, [(4, 2), (5, 2), (6, 2), (7, 2), (8, 2), (9, 3), (10, 4), (11, 5), (12, 6), (12, 7), (12, 8),
            (5, 3), (6, 3), (7, 3), (8, 3), (9, 4), (10, 5), (11, 6), (11, 7), (11, 8)], head)
    for i in range(8):
        px(im, [(9 - i, 5 + i), (10 - i, 5 + i)], stick)
    return finish(im)


ICONS = {
    # key: (image, parent)
    "answer_a": (lambda: token((222, 60, 52, 255), "A"), "generated"),
    "answer_b": (lambda: token((58, 108, 222, 255), "B"), "generated"),
    "answer_c": (lambda: token((232, 186, 34, 255), "C"), "generated"),
    "answer_d": (lambda: token((62, 178, 74, 255), "D"), "generated"),
    "vote_1": (lambda: token((232, 150, 40, 255), "1"), "generated"),
    "vote_2": (lambda: token((66, 170, 70, 255), "2"), "generated"),
    "knife": (knife, "handheld"),
    "tablet": (tablet, "generated"),
    "ballot": (ballot, "generated"),
    "game_menu": (gamepad, "generated"),
    "stats": (trophy, "generated"),
    "leave": (leave, "generated"),
    "seeker": (magnifier, "handheld"),
    "mode_classic": (book_q, "generated"),
    "mode_creeper": (bomb, "generated"),
    "topic_minecraft": (pick, "generated"),
    "topic_general": (globe, "generated"),
    "topic_mixed": (lambda: star(), "generated"),
}


def save(im, path, scale=1):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    if scale > 1:
        im = im.resize((im.width * scale, im.height * scale), Image.NEAREST)
    im.save(path)


def write_json(path, obj):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w") as f:
        json.dump(obj, f, indent=2)


def zipdir(src, dst):
    with zipfile.ZipFile(dst, "w", zipfile.ZIP_DEFLATED) as z:
        for base, _, files in os.walk(src):
            for fn in sorted(files):
                full = os.path.join(base, fn)
                info = zipfile.ZipInfo(os.path.relpath(full, src), date_time=(2026, 1, 1, 0, 0, 0))
                info.compress_type = zipfile.ZIP_DEFLATED
                with open(full, "rb") as fh:
                    z.writestr(info, fh.read())


def pack_icon():
    im = Image.new("RGBA", (64, 64), (30, 20, 50, 255))
    big = lucky_block().resize((40, 40), Image.NEAREST)
    im.paste(big, (12, 12), big)
    return im


def java():
    root = os.path.join(OUT, "java")
    write_json(os.path.join(root, "pack.mcmeta"), {"pack": {
        "description": "PartyGames - custom items & lucky blocks",
        "min_format": JAVA_FORMAT, "max_format": JAVA_FORMAT}})
    save(pack_icon(), os.path.join(root, "pack.png"))
    a = os.path.join(root, "assets")
    save(lucky_block(), os.path.join(a, "minecraft/textures/block/sponge.png"))
    for key, (fn, parent) in ICONS.items():
        save(fn(), os.path.join(a, f"partygames/textures/item/{key}.png"))
        write_json(os.path.join(a, f"partygames/models/item/{key}.json"),
                   {"parent": f"minecraft:item/{parent}", "textures": {"layer0": f"partygames:item/{key}"}})
        write_json(os.path.join(a, f"partygames/items/{key}.json"),
                   {"model": {"type": "minecraft:model", "model": f"partygames:item/{key}"}})
    zipdir(root, os.path.join(DIST, "PartyGames-pack.zip"))


def bedrock():
    root = os.path.join(OUT, "bedrock")
    # fixed UUIDs so updates replace the same pack
    head, mod = "6f0c2a1e-3b5d-4c7a-9e21-7a3c5d1b2f01", "6f0c2a1e-3b5d-4c7a-9e21-7a3c5d1b2f02"
    write_json(os.path.join(root, "manifest.json"), {
        "format_version": 2,
        "header": {"name": "PartyGames", "description": "Lucky blocks for PartyGames", "uuid": head,
                   "version": [1, 0, 0], "min_engine_version": [1, 21, 0]},
        "modules": [{"type": "resources", "uuid": mod, "version": [1, 0, 0]}]})
    save(pack_icon(), os.path.join(root, "pack_icon.png"))
    save(lucky_block(), os.path.join(root, "textures/blocks/sponge.png"))
    zipdir(root, os.path.join(DIST, "PartyGames-bedrock.mcpack"))


def preview():
    keys = list(ICONS)
    sheet = Image.new("RGBA", (len(keys) * 18 + 18, 18), (40, 40, 40, 255))
    sheet.paste(lucky_block(), (1, 1))
    for i, k in enumerate(keys):
        im = ICONS[k][0]()
        sheet.paste(im, (19 + i * 18, 1), im)
    save(sheet, os.path.join(ROOT, "preview.png"), scale=6)


if __name__ == "__main__":
    shutil.rmtree(OUT, ignore_errors=True)
    os.makedirs(DIST, exist_ok=True)
    java(); bedrock(); preview()
    print("Built dist/PartyGames-pack.zip, dist/PartyGames-bedrock.mcpack and resourcepack/preview.png")
