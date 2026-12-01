"""Generates the Alya Frost PvP resource pack (Minecraft 1.21.11). Run: python3 tools/build.py"""
import json, os, shutil, zipfile
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "pack")
A = os.path.join(OUT, "assets/minecraft/textures")

PAL = {
    ".": (0, 0, 0, 0), "K": (14, 14, 22, 255), "S": (226, 230, 240, 255), "s": (150, 160, 184, 255),
    "W": (255, 255, 255, 255), "B": (74, 168, 255, 255), "b": (31, 79, 158, 255), "I": (200, 236, 255, 255),
    "P": (255, 143, 192, 255), "p": (192, 80, 127, 255), "G": (255, 211, 77, 255), "g": (192, 138, 31, 255),
    "N": (107, 74, 42, 255), "D": (52, 52, 68, 255), "d": (34, 34, 46, 255), "V": (120, 110, 150, 255),
}

def art(rows, w=16, h=16, pal=PAL):
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    for y, r in enumerate(rows):
        assert len(r) <= w, (r, len(r))
        for x, c in enumerate(r):
            im.putpixel((x, y), pal[c])
    return im

def save(im, rel):
    p = os.path.join(A, rel)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    im.save(p)

def mcmeta(rel, data):
    with open(os.path.join(A, rel + ".mcmeta"), "w") as f:
        json.dump(data, f)

# ---------------- items ----------------
TOTEM = [
    "....KKKKKKK.....",
    "...KSSSSSSSK.BB.",
    "..KSSSSSSSSSKBIB",
    "..KSSWWWWWSSKBB.",
    "..KSWWWWWWWSK...",
    "..KSWBWWWBWSK...",
    "..KSPWWWWWPSK...",
    "..KSSWWpWWSSK...",
    "..KSsKdddKsSK...",
    "..KsKdDBDdKsK...",
    "...KdddBdddK....",
    "..KWdddBdddWK...",
    "...KdddBdddK....",
    "...KdddddddK....",
    "....KdK.KdK.....",
    "....KK...KK.....",
]
GAPPLE = [
    "................",
    ".......KK.KBB...",
    "......KNKKBIBK..",
    ".......KNKBBK...",
    "....KKKKNKKK....",
    "...KGGGGNGGGK...",
    "..KGIIGGGGGGgK..",
    "..KGIGGGGGGGgK..",
    "..KGGGGGGGGGgK..",
    "..KGGGGGGGGGgK..",
    "..KGGGGGGGGggK..",
    "..KgGGGGGGGggK..",
    "...KgGGGGGggK...",
    "....KggKKggK....",
    ".....KK..KK.....",
    "................",
]
SWORD = [
    "............KKK.",
    "...........KIWK.",
    "..........KIWsK.",
    ".........KIWsK..",
    "........KIWsK...",
    ".......KIWsK....",
    "......KIWsK.....",
    ".KK..KIWsK......",
    ".KBKKIWsK.......",
    "..KBKWsK........",
    "...KBPK.........",
    "...KbKBK........",
    "..KbK.KBK.......",
    ".KbK...KK.......",
    "KPK.............",
    "KK..............",
]
PEARL = [
    "", "", "",
    ".....KKKKKK.....",
    "....KbbBBbbK....",
    "...KbBIBBIBbK...",
    "...KbBBIIBBbK...",
    "...KBIIWWIIBK...",
    "...KBIIWWIIBK...",
    "...KbBBIIBBbK...",
    "...KbBIBBIBbK...",
    "....KbbBBbbK....",
    ".....KKKKKK.....",
]
save(art(TOTEM), "item/totem_of_undying.png")
save(art(GAPPLE), "item/golden_apple.png")
save(art(GAPPLE), "item/enchanted_golden_apple.png")
save(art(SWORD), "item/diamond_sword.png")
neth = dict(PAL, I=PAL["V"], W=PAL["s"], s=PAL["D"], B=PAL["P"])
save(art(SWORD, pal=neth), "item/netherite_sword.png")
iron = dict(PAL, I=PAL["S"], B=PAL["s"], b=PAL["D"])
save(art(SWORD, pal=iron), "item/iron_sword.png")
save(art(PEARL), "item/ender_pearl.png")

# ---------------- HUD ----------------
HEART = [
    ".........",
    ".KK...KK.",
    "KPWPKPPPK",
    "KPPPPPPPK",
    "KPPPPPPpK",
    ".KPPPPpK.",
    "..KPPpK..",
    "...KpK...",
    "....K....",
]
def recolor(rows, mapping, cols=None):
    out = []
    for r in rows:
        out.append("".join(mapping.get(c, c) if (cols is None or i in cols) and c != "." and c != "K" else c
                           for i, c in enumerate(r)))
    return out
dark = {"P": "d", "p": "d", "W": "D"}
save(art(HEART, 9, 9), "gui/sprites/hud/heart/full.png")
save(art(HEART, 9, 9), "gui/sprites/hud/heart/full_blinking.png")
save(art(recolor(HEART, dark, cols=range(5, 9)), 9, 9), "gui/sprites/hud/heart/half.png")
save(art(recolor(HEART, dark, cols=range(5, 9)), 9, 9), "gui/sprites/hud/heart/half_blinking.png")
save(art(recolor(HEART, dark), 9, 9), "gui/sprites/hud/heart/container.png")
save(art(recolor(HEART, dark), 9, 9), "gui/sprites/hud/heart/container_blinking.png")

FOOD = [
    "....KK...",
    "...KNK.K.",
    "..KKKKKBK",
    ".KGGGGGK.",
    "KGIGGGGgK",
    "KGGGGGGgK",
    "KGGGGGggK",
    ".KgGGggK.",
    "..KKKKK..",
]
save(art(FOOD, 9, 9), "gui/sprites/hud/food_full.png")
save(art(recolor(FOOD, {"G": "d", "g": "d", "I": "D"}, cols=range(0, 5)), 9, 9), "gui/sprites/hud/food_half.png")
save(art(recolor(FOOD, {"G": "d", "g": "d", "I": "D", "N": "D", "B": "D"}), 9, 9), "gui/sprites/hud/food_empty.png")

ARMOR = [
    "KKKK.KKKK",
    "KSSSKSSsK",
    "KSWSSSSsK",
    "KSSSSSSsK",
    ".KSSBSsK.",
    ".KSSSSsK.",
    "..KSSsK..",
    "..KSssK..",
    "...KKK...",
]
save(art(ARMOR, 9, 9), "gui/sprites/hud/armor_full.png")
save(art(recolor(ARMOR, {"S": "d", "s": "d", "W": "D", "B": "D"}, cols=range(5, 9)), 9, 9), "gui/sprites/hud/armor_half.png")
save(art(recolor(ARMOR, {"S": "d", "s": "d", "W": "D", "B": "D"}), 9, 9), "gui/sprites/hud/armor_empty.png")

# crosshair: tiny clean plus
ch = Image.new("RGBA", (15, 15), (0, 0, 0, 0))
for d in (-2, -1, 0, 1, 2):
    ch.putpixel((7 + d, 7), (255, 255, 255, 255)); ch.putpixel((7, 7 + d), (255, 255, 255, 255))
save(ch, "gui/sprites/hud/crosshair.png")

# hotbar: dark translucent, thin blue slot frames
BG = (12, 12, 20, 190); FRAME = (46, 74, 130, 255); EDGE = (74, 168, 255, 255)
hb = Image.new("RGBA", (182, 22), BG)
d = ImageDraw.Draw(hb)
d.rectangle([0, 0, 181, 21], outline=EDGE)
for i in range(9):
    x = 1 + 20 * i
    d.rectangle([x + 1, 2, x + 18, 19], outline=FRAME)
save(hb, "gui/sprites/hud/hotbar.png")
sel = Image.new("RGBA", (24, 23), (0, 0, 0, 0))
d = ImageDraw.Draw(sel)
d.rectangle([0, 0, 23, 22], outline=(200, 236, 255, 255))
d.rectangle([1, 1, 22, 21], outline=(74, 168, 255, 160))
for p in [(20, 2), (19, 3), (21, 3), (20, 4), (20, 3)]:  # tiny pink sparkle
    sel.putpixel(p, PAL["P"])
save(sel, "gui/sprites/hud/hotbar_selection.png")
off = Image.new("RGBA", (29, 24), (0, 0, 0, 0))
d = ImageDraw.Draw(off); d.rectangle([0, 1, 21, 22], fill=BG, outline=EDGE); d.rectangle([2, 3, 19, 20], outline=FRAME)
save(off, "gui/sprites/hud/hotbar_offhand_left.png")
off2 = Image.new("RGBA", (29, 24), (0, 0, 0, 0))
d = ImageDraw.Draw(off2); d.rectangle([7, 1, 28, 22], fill=BG, outline=EDGE); d.rectangle([9, 3, 26, 20], outline=FRAME)
save(off2, "gui/sprites/hud/hotbar_offhand_right.png")

xb = Image.new("RGBA", (182, 5), (12, 12, 20, 220))
ImageDraw.Draw(xb).rectangle([0, 0, 181, 4], outline=(46, 74, 130, 255))
save(xb, "gui/sprites/hud/experience_bar_background.png")
xp = Image.new("RGBA", (182, 5), (0, 0, 0, 0))
d = ImageDraw.Draw(xp); d.rectangle([1, 1, 180, 3], fill=EDGE); d.line([1, 1, 180, 1], fill=(200, 236, 255, 255))
save(xp, "gui/sprites/hud/experience_bar_progress.png")

# ---------------- containers (dark, clean) ----------------
PANEL = (24, 24, 34, 255); OUTL = (74, 168, 255, 255); SLOT = (12, 12, 18, 255); SLOTB = (46, 74, 130, 255)
LABEL = (198, 204, 220, 255)  # light tab behind vanilla's dark-grey label text so it stays readable

def slot(d, x, y, size=18):
    d.rectangle([x - 1, y - 1, x - 2 + size, y - 2 + size], fill=SLOT, outline=SLOTB)

def flake(im, cx, cy, col=(60, 80, 120, 255)):
    for k in range(-3, 4):
        for p in [(cx + k, cy), (cx, cy + k)] + ([(cx + k, cy + k), (cx + k, cy - k)] if abs(k) < 3 else []):
            im.putpixel(p, col)

def panel(w, h):
    im = Image.new("RGBA", (256, 256), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rectangle([0, 0, w - 1, h - 1], fill=PANEL, outline=OUTL)
    d.rectangle([1, 1, w - 2, h - 2], outline=(36, 40, 58, 255))
    return im, d

def label(d, x, y, w):
    d.rectangle([x - 2, y - 2, x + w, y + 8], fill=LABEL)

def player_rows(d, top):
    for r in range(3):
        for c in range(9):
            slot(d, 8 + c * 18, top + r * 18)
    for c in range(9):
        slot(d, 8 + c * 18, top + 58)

# player inventory
im, d = panel(176, 166)
for i in range(4):
    slot(d, 8, 8 + i * 18)
d.rectangle([25, 7, 75, 77], fill=(8, 8, 12, 255), outline=SLOTB)
slot(d, 77, 62)
for r in range(2):
    for c in range(2):
        slot(d, 98 + c * 18, 18 + r * 18)
slot(d, 154 - 4, 28 - 4, 26)
d.polygon([(135, 33), (144, 33), (144, 30), (148, 35), (144, 40), (144, 37), (135, 37)], fill=OUTL)
label(d, 97, 8, 50)
player_rows(d, 84)
flake(im, 164, 10)
save(im, "gui/container/inventory.png")

# chests (generic_54 serves 1-6 rows)
im, d = panel(176, 222)
label(d, 8, 6, 70)
for r in range(6):
    for c in range(9):
        slot(d, 8 + c * 18, 18 + r * 18)
label(d, 8, 128, 52)
player_rows(d, 140)
flake(im, 164, 8)
save(im, "gui/container/generic_54.png")

# ---------------- particles: blank as many as possible ----------------
blank = Image.new("RGBA", (8, 8), (0, 0, 0, 0))
names = ["critical_hit", "enchanted_hit", "damage", "heart", "angry", "bubble", "bubble_pop_0", "bubble_pop_1",
         "bubble_pop_2", "bubble_pop_3", "bubble_pop_4", "note", "drip_hang", "drip_fall", "drip_land", "lava",
         "flame", "soul_fire_flame", "small_flame", "glint", "sweep_0", "nautilus", "glow", "flash", "spark_0"]
names += [f"generic_{i}" for i in range(8)] + [f"splash_{i}" for i in range(4)]
names += [f"effect_{i}" for i in range(8)] + [f"entity_effect_{i}" for i in range(8)]
names += [f"spell_{i}" for i in range(8)] + [f"big_smoke_{i}" for i in range(12)]
names += [f"explosion_{i}" for i in range(16)] + [f"sweep_{i}" for i in range(8)]
names += [f"sga_{c}" for c in "abcdefghijklmnopqrstuvwxyz"] + [f"spark_{i}" for i in range(8)]
names += [f"poof_{i}" for i in range(8)]  # not vanilla but harmless
for n in sorted(set(names)):
    save(blank, f"particle/{n}.png")
save(Image.new("RGBA", (64, 64), (0, 0, 0, 0)), "environment/rain.png")  # no rain streaks/splash

# ---------------- fire: 1-2 px tall, blue ----------------
def low_fire(cols):
    frames = 4
    im = Image.new("RGBA", (16, 16 * frames), (0, 0, 0, 0))
    for f in range(frames):
        for x in range(16):
            h = 2 if (x + f) % 3 == 0 else 1
            for k in range(h):
                im.putpixel((x, 16 * f + 15 - k), cols[(x + f + k) % len(cols)] if k == 0 else cols[-1])
    return im
BLUE = [(40, 110, 255, 230), (74, 168, 255, 230), (200, 236, 255, 230)]
CYAN = [(30, 200, 210, 230), (120, 240, 255, 230), (220, 255, 255, 230)]
for n, c in [("fire_0", BLUE), ("fire_1", BLUE), ("soul_fire_0", CYAN), ("soul_fire_1", CYAN), ("campfire_fire", BLUE), ("soul_campfire_fire", CYAN)]:
    save(low_fire(c), f"block/{n}.png")
    mcmeta(f"block/{n}.png", {"animation": {"frametime": 3}})

# ---------------- pack meta ----------------
with open(os.path.join(OUT, "pack.mcmeta"), "w") as f:
    json.dump({"pack": {"pack_format": 75, "min_format": 69, "max_format": 99,
                        "supported_formats": [69, 99],
                        "description": "§bAlya Frost PvP §7✦ dark & clean"}}, f, indent=2)
icon = Image.new("RGBA", (16, 16), (16, 16, 24, 255))
icon.alpha_composite(art(TOTEM))
icon.resize((128, 128), Image.NEAREST).save(os.path.join(OUT, "pack.png"))

zpath = os.path.join(ROOT, "AlyaFrostPvP-1.21.11.zip")
with zipfile.ZipFile(zpath, "w", zipfile.ZIP_DEFLATED) as z:
    for base, _, files in os.walk(OUT):
        for fn in files:
            full = os.path.join(base, fn)
            z.write(full, os.path.relpath(full, OUT))
print("built", zpath)
