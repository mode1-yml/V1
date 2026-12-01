"""Builds the Alya PvP resource pack for Minecraft 1.21.11.
Source pictures live in art/. Run: python3 tools/build.py"""
import json, math, os, random, shutil, subprocess, wave, zipfile
from collections import deque
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageEnhance

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ART = os.path.join(ROOT, "art")
OUT = os.path.join(ROOT, "pack")
MC = os.path.join(OUT, "assets/minecraft")
TEX = os.path.join(MC, "textures")

# Alya palette (taken from the pictures)
SILVER = (226, 224, 236); LAV = (176, 170, 200); RIBBON = (190, 52, 64); RIBBON_D = (120, 28, 40)
EYE = (140, 208, 226); ICE = (214, 240, 250); NAVY = (20, 22, 34); BLUSH = (240, 170, 160)


def path(rel):
    p = os.path.join(TEX, rel); os.makedirs(os.path.dirname(p), exist_ok=True); return p

def save(im, rel): im.save(path(rel))

def meta(rel, anim):
    with open(path(rel) + ".mcmeta", "w") as f: json.dump({"animation": anim}, f)

def wjson(rel, data):
    p = os.path.join(MC, rel); os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, "w") as f: json.dump(data, f, indent=2)

def strip(frames):
    w, h = frames[0].size
    s = Image.new("RGBA", (w, h * len(frames)), (0, 0, 0, 0))
    for i, f in enumerate(frames): s.paste(f, (0, i * h))
    return s

def cutout(src, thresh=236):
    """Remove the white background that touches the picture's edge (keeps white inside the outline)."""
    im = Image.open(src).convert("RGBA"); a = np.array(im); h, w = a.shape[:2]
    bright = (a[..., :3].min(axis=2) >= thresh)
    bg = np.zeros((h, w), bool); q = deque()
    for x in range(w): q.extend([(0, x), (h - 1, x)])
    for y in range(h): q.extend([(y, 0), (y, w - 1)])
    while q:
        y, x = q.popleft()
        if 0 <= y < h and 0 <= x < w and not bg[y, x] and bright[y, x]:
            bg[y, x] = True; q.extend([(y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)])
    alpha = Image.fromarray(np.where(bg, 0, 255).astype(np.uint8)).filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.8))
    im.putalpha(alpha)
    return im.crop(im.getbbox())

def square(im, size, pad=0.04, anchor_bottom=False):
    im = im.copy(); inner = int(size * (1 - 2 * pad)); im.thumbnail((inner, inner), Image.LANCZOS)
    c = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    y = size - im.height - int(size * pad) if anchor_bottom else (size - im.height) // 2
    c.alpha_composite(im, ((size - im.width) // 2, y)); return c

def outline(im, px, col=(255, 255, 255, 255)):
    a = im.getchannel("A").filter(ImageFilter.MaxFilter(px * 2 + 1))
    o = Image.new("RGBA", im.size, col); o.putalpha(a); o.alpha_composite(im); return o

def cover(im, w, h, focus=(0.5, 0.5)):
    r = max(w / im.width, h / im.height); im = im.resize((math.ceil(im.width * r), math.ceil(im.height * r)), Image.LANCZOS)
    x = int((im.width - w) * focus[0]); y = int((im.height - h) * focus[1]); return im.crop((x, y, x + w, y + h))

def rrect(size, box, r, fill=None, outline=None, width=1, ss=4):
    """Anti-aliased rounded rectangle layer."""
    W, H = size; L = Image.new("RGBA", (W * ss, H * ss), (0, 0, 0, 0)); d = ImageDraw.Draw(L)
    d.rounded_rectangle([v * ss for v in box], r * ss, fill=fill, outline=outline, width=width * ss)
    return L.resize(size, Image.LANCZOS)

def vgrad(w, h, top, bot):
    a = np.linspace(0, 1, h)[:, None, None]; t = np.array(top, float); b = np.array(bot, float)
    g = (t * (1 - a) + b * a).repeat(w, axis=1); return Image.fromarray(g.astype(np.uint8), "RGBA")

def sparkle(d, cx, cy, r, col, ss=1):
    k = r * 0.28
    d.polygon([(cx, cy - r), (cx + k, cy - k), (cx + r, cy), (cx + k, cy + k), (cx, cy + r), (cx - k, cy + k), (cx - r, cy), (cx - k, cy - k)], fill=col)


shutil.rmtree(OUT, ignore_errors=True)

# ================= TOTEM (picture 1) + POP (picture 3) =================
totem = cutout(os.path.join(ART, "totem.jpg"))
save(outline(square(totem, 256, 0.05), 3), "item/totem_of_undying.png")
pop = cutout(os.path.join(ART, "pop.jpg"))
save(outline(square(pop, 256, 0.05), 3), "item/totem_pop.png")

held = {"thirdperson_righthand": {"translation": [0, 3, 1], "scale": [0.55] * 3},
        "thirdperson_lefthand": {"translation": [0, 3, 1], "scale": [0.55] * 3},
        "firstperson_righthand": {"rotation": [0, -45, 10], "translation": [1.25, 3.2, 0], "scale": [0.6] * 3},
        "firstperson_lefthand": {"rotation": [0, -45, 10], "translation": [1.25, 3.2, 0], "scale": [0.6] * 3},
        "ground": {"translation": [0, 2, 0], "scale": [0.5] * 3}}
wjson("models/item/totem_of_undying.json", {"parent": "minecraft:item/generated", "textures": {"layer0": "minecraft:item/totem_of_undying"}, "display": held})
# The pop animation draws the totem in the "fixed" context: smaller (0.62) and lowered below the middle.
wjson("models/item/totem_pop.json", {"parent": "minecraft:item/generated", "textures": {"layer0": "minecraft:item/totem_pop"},
       "display": {"fixed": {"rotation": [0, 180, 0], "translation": [0, -5, 0], "scale": [0.62] * 3}}})
wjson("items/totem_of_undying.json", {"model": {"type": "minecraft:select", "property": "minecraft:display_context",
       "cases": [{"when": "fixed", "model": {"type": "minecraft:model", "model": "minecraft:item/totem_pop"}}],
       "fallback": {"type": "minecraft:model", "model": "minecraft:item/totem_of_undying"}}})

# ================= ENDER PEARL (picture 2, animated wobble + twinkle) =================
src = Image.open(os.path.join(ART, "pearl.jpg")).convert("RGBA")
g = np.array(src.convert("L")); h, w = g.shape
cx, cy, r = w * 0.505, h * 0.50, min(w, h) * 0.485
src = src.crop((int(cx - r), int(cy - r), int(cx + r), int(cy + r))).resize((512, 512), Image.LANCZOS)
m = Image.new("L", (512, 512), 0); ImageDraw.Draw(m).ellipse([6, 6, 505, 505], fill=255); src.putalpha(m)
frames = []
N = 16
for i in range(N):
    t = i / N * 2 * math.pi
    f = src.rotate(7 * math.sin(t), Image.BICUBIC)
    s = 1 + 0.035 * math.sin(2 * t)
    f = f.resize((int(512 * s),) * 2, Image.LANCZOS)
    c = Image.new("RGBA", (512, 512), (0, 0, 0, 0)); c.alpha_composite(f.crop(((f.width - 512) // 2,) * 2 + ((f.width + 512) // 2,) * 2) if s > 1 else f, ((512 - min(f.width, 512)) // 2,) * 2)
    d = ImageDraw.Draw(c)
    tw = max(0, math.sin(t)) * 46
    if tw > 4: sparkle(d, 395, 120, tw, (255, 255, 255, 235))
    tw2 = max(0, math.sin(t + 2.4)) * 30
    if tw2 > 4: sparkle(d, 110, 380, tw2, ICE + (220,))
    frames.append(c.resize((128, 128), Image.LANCZOS))
save(strip(frames), "item/ender_pearl.png"); meta("item/ender_pearl.png", {"frametime": 2, "interpolate": True})

# ================= GOLDEN APPLE (drawn, red ribbon, shine sweep) =================
def apple(body, shade, glow):
    S = 512; fr = []
    for i in range(12):
        im = Image.new("RGBA", (S, S), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
        d.ellipse([76, 136, 436, 476], fill=NAVY + (255,))
        d.ellipse([92, 152, 420, 460], fill=shade)
        d.ellipse([102, 156, 400, 420], fill=body)
        d.ellipse([226, 136, 290, 176], fill=NAVY + (255,))
        d.rounded_rectangle([244, 70, 268, 170], 10, fill=(90, 62, 44, 255), outline=NAVY + (255,), width=8)
        d.polygon([(258, 130), (360, 70), (350, 150)], fill=RIBBON + (255,), outline=NAVY + (255,))   # ribbon bow
        d.polygon([(258, 130), (170, 64), (176, 146)], fill=RIBBON + (255,), outline=NAVY + (255,))
        d.ellipse([236, 110, 280, 152], fill=RIBBON_D + (255,))
        d.ellipse([140, 200, 196, 280], fill=(255, 255, 255, 200))
        x = -150 + i * 70  # moving shine
        sh = Image.new("RGBA", (S, S), (0, 0, 0, 0)); ImageDraw.Draw(sh).polygon([(x, 470), (x + 60, 470), (x + 220, 130), (x + 160, 130)], fill=glow)
        mask = im.getchannel("A").point(lambda v: 255 if v > 0 else 0); sh.putalpha(Image.fromarray(np.minimum(np.array(sh.getchannel("A")), np.array(mask))))
        im.alpha_composite(sh); fr.append(im.resize((64, 64), Image.LANCZOS))
    return strip(fr)
save(apple((246, 206, 96, 255), (196, 140, 50, 255), (255, 255, 255, 90)), "item/golden_apple.png")
meta("item/golden_apple.png", {"frametime": 3})
save(apple((240, 170, 190, 255), (180, 100, 140, 255), ICE + (110,)), "item/enchanted_golden_apple.png")
meta("item/enchanted_golden_apple.png", {"frametime": 3})

# ================= SWORDS (slim silver blade, ribbon guard, glint sweep) =================
def sword(blade, edge, grip, gem):
    S = 512; fr = []
    for i in range(14):
        im = Image.new("RGBA", (S, S), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
        d.line([(150, 362), (470, 42)], fill=NAVY + (255,), width=54)
        d.line([(156, 356), (462, 50)], fill=blade, width=32)
        d.line([(170, 350), (464, 56)], fill=edge, width=10)
        d.line([(92, 300), (212, 420)], fill=NAVY + (255,), width=46)          # guard
        d.line([(100, 308), (204, 412)], fill=RIBBON + (255,), width=26)
        d.line([(50, 462), (150, 362)], fill=NAVY + (255,), width=40)          # grip
        d.line([(56, 456), (148, 364)], fill=grip, width=20)
        d.ellipse([20, 440, 84, 504], fill=NAVY + (255,)); d.ellipse([30, 450, 74, 494], fill=gem)
        t = i / 14; px, py = 156 + (462 - 156) * t, 356 - (356 - 50) * t
        if i < 11: sparkle(d, px, py, 40, (255, 255, 255, 230))
        fr.append(im.resize((64, 64), Image.LANCZOS))
    return strip(fr)
for name, args in {"netherite_sword": ((72, 70, 92, 255), (150, 146, 176, 255), (30, 30, 44, 255), RIBBON + (255,)),
                   "diamond_sword": ((200, 232, 242, 255), (255, 255, 255, 255), (60, 64, 90, 255), EYE + (255,)),
                   "iron_sword": (SILVER + (255,), (255, 255, 255, 255), (80, 76, 100, 255), LAV + (255,))}.items():
    save(sword(*args), f"item/{name}.png"); meta(f"item/{name}.png", {"frametime": 2})

# ================= HUD (4x resolution, glassy) =================
def hotbar():
    W, H = 728, 88
    im = vgrad(W, H, (52, 54, 74, 205), (22, 22, 32, 215))
    m = rrect((W, H), [0, 0, W - 1, H - 1], 14, fill=(255, 255, 255, 255)); im.putalpha(Image.fromarray(np.minimum(np.array(im.getchannel("A")), np.array(m.getchannel("A")))))
    im.alpha_composite(rrect((W, H), [2, 2, W - 3, H - 3], 13, outline=(200, 206, 230, 210), width=3))
    im.alpha_composite(rrect((W, H), [6, 6, W - 7, 30], 10, fill=(255, 255, 255, 18)))   # glass shine
    for i in range(1, 9):
        x = 4 + 80 * i
        ImageDraw.Draw(im).line([(x, 16), (x, H - 16)], fill=(200, 206, 230, 60), width=2)
    return im
save(hotbar(), "gui/sprites/hud/hotbar.png")

def selection():
    W, H = 96, 92; fr = []
    for i in range(8):
        im = rrect((W, H), [3, 3, W - 4, H - 4], 12, fill=(214, 240, 250, 40), outline=(245, 246, 255, 255), width=4)
        im.alpha_composite(rrect((W, H), [8, 8, W - 9, H - 9], 9, outline=RIBBON + (150,), width=2))
        d = ImageDraw.Draw(im); t = i / 8 * 2 * math.pi
        sparkle(d, 76, 20, 9 + 4 * math.sin(t), (255, 255, 255, 255))
        sparkle(d, 20, 72, 5 + 3 * math.sin(t + 3), RIBBON + (255,))
        fr.append(im)
    return strip(fr)
save(selection(), "gui/sprites/hud/hotbar_selection.png")
meta("gui/sprites/hud/hotbar_selection.png", {"frametime": 3, "width": 96, "height": 92})

for side, x0 in (("left", 0), ("right", 28)):
    im = Image.new("RGBA", (116, 96), (0, 0, 0, 0))
    im.alpha_composite(rrect((116, 96), [x0, 4, x0 + 87, 91], 14, fill=(30, 30, 44, 205), outline=(200, 206, 230, 210), width=3))
    save(im, f"gui/sprites/hud/hotbar_offhand_{side}.png")

xb = rrect((728, 20), [0, 0, 727, 19], 9, fill=(22, 22, 32, 210), outline=(200, 206, 230, 160), width=2)
save(xb, "gui/sprites/hud/experience_bar_background.png")
xg = np.zeros((20, 728, 4), np.uint8); a = np.linspace(0, 1, 728)[None, :, None]
xg[..., :3] = (np.array(EYE) * (1 - a) + np.array((200, 170, 230)) * a).astype(np.uint8); xg[..., 3] = 255
xp = Image.fromarray(xg, "RGBA"); m = rrect((728, 20), [3, 4, 724, 15], 6, fill=(255, 255, 255, 255)).getchannel("A"); xp.putalpha(m)
ImageDraw.Draw(xp).line([(10, 6), (718, 6)], fill=(255, 255, 255, 120), width=2)
save(xp, "gui/sprites/hud/experience_bar_progress.png")

def heart(fill, shade, half=False):
    S = 288; im = Image.new("RGBA", (S, S), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    def shape(dd, o, col):
        dd.ellipse([20 + o, 34 + o, 152 - o, 166 - o], fill=col); dd.ellipse([136 + o, 34 + o, 268 - o, 166 - o], fill=col)
        dd.polygon([(28 + o, 128), (260 - o, 128), (144, 262 - o * 1.4)], fill=col)
    shape(d, 0, NAVY + (255,)); shape(d, 14, shade); shape(d, 26, fill)
    d.ellipse([62, 70, 104, 106], fill=(255, 255, 255, 210))
    if half:
        dark = heart((54, 54, 72, 255), (40, 40, 56, 255)); dark = dark.resize((S, S))
        im.paste(dark.crop((S // 2, 0, S, S)), (S // 2, 0))
    return im.resize((36, 36), Image.LANCZOS) if not half else im.resize((36, 36), Image.LANCZOS)
full = heart((236, 92, 112, 255), RIBBON + (255,))
half = heart((236, 92, 112, 255), RIBBON + (255,), half=True)
cont = heart((54, 54, 72, 255), (40, 40, 56, 255))
for n, im in {"full": full, "full_blinking": full, "half": half, "half_blinking": half, "container": cont, "container_blinking": cont}.items():
    save(im, f"gui/sprites/hud/heart/{n}.png")

ch = Image.new("RGBA", (60, 60), (0, 0, 0, 0)); d = ImageDraw.Draw(ch)
d.rectangle([28, 18, 31, 41], fill=(255, 255, 255, 255)); d.rectangle([18, 28, 41, 31], fill=(255, 255, 255, 255))
save(ch, "gui/sprites/hud/crosshair.png")

# ================= INVENTORY + CHEST (picture 4 behind dark glass) =================
scr = Image.open(os.path.join(ART, "screen.jpg")).convert("RGB").rotate(90, expand=True)  # picture is sideways

def panel_bg(w, h, focus):
    bg = cover(scr, w, h, focus).filter(ImageFilter.GaussianBlur(1.2))
    bg = ImageEnhance.Brightness(bg).enhance(0.55).convert("RGBA")
    bg.alpha_composite(vgrad(w, h, (10, 10, 20, 70), (10, 10, 20, 170)))
    m = rrect((w, h), [0, 0, w - 1, h - 1], 16, fill=(255, 255, 255, 255)).getchannel("A"); bg.putalpha(m)
    bg.alpha_composite(rrect((w, h), [2, 2, w - 3, h - 3], 15, outline=(214, 218, 236, 230), width=4))
    return bg

def slot(im, x, y, s=18):
    X, Y, S = (x - 1) * 4, (y - 1) * 4, s * 4
    im.alpha_composite(rrect((S, S), [3, 3, S - 4, S - 4], 8, fill=(12, 12, 22, 170), outline=(214, 218, 236, 110), width=2), (X, Y))

def tab(im, x, y, w):
    im.alpha_composite(rrect((w * 4, 44), [0, 0, w * 4 - 1, 43], 12, fill=(222, 224, 238, 225)), ((x - 3) * 4, (y - 3) * 4))

def player_rows(im, top):
    for rr in range(3):
        for c in range(9): slot(im, 8 + c * 18, top + rr * 18)
    for c in range(9): slot(im, 8 + c * 18, top + 58)

inv = Image.new("RGBA", (1024, 1024), (0, 0, 0, 0)); inv.alpha_composite(panel_bg(704, 664, (0.5, 0.35)))
for i in range(4): slot(inv, 8, 8 + i * 18)
inv.alpha_composite(rrect((208, 288), [0, 0, 207, 287], 10, fill=(8, 8, 14, 120), outline=(214, 218, 236, 90), width=2), (100, 28))
slot(inv, 77, 62)
for rr in range(2):
    for c in range(2): slot(inv, 98 + c * 18, 18 + rr * 18)
slot(inv, 150, 24, 26)
d = ImageDraw.Draw(inv); d.polygon([(540, 132), (572, 132), (572, 120), (594, 140), (572, 160), (572, 148), (540, 148)], fill=(230, 232, 245, 230))
tab(inv, 97, 6, 52)
player_rows(inv, 84)
save(inv, "gui/container/inventory.png")

chest = Image.new("RGBA", (1024, 1024), (0, 0, 0, 0)); chest.alpha_composite(panel_bg(704, 888, (0.45, 0.4)))
tab(chest, 8, 6, 74)
for rr in range(6):
    for c in range(9): slot(chest, 8 + c * 18, 18 + rr * 18)
tab(chest, 8, 128, 54)
player_rows(chest, 140)
save(chest, "gui/container/generic_54.png")

# ================= TITLE SCREEN (picture 4) =================
title = cover(scr, 1920, 1080, (0.5, 0.3)).convert("RGBA")
title.alpha_composite(vgrad(1920, 1080, (0, 0, 0, 20), (10, 10, 24, 120)))
save(title, "gui/title/background/panorama_overlay.png")
face = cover(scr, 1024, 1024, (0.5, 0.3))
for i in range(6): save(face, f"gui/title/background/panorama_{i}.png")

# ================= FIRE: 1-2 px, blue =================
def low_fire(cols):
    im = Image.new("RGBA", (16, 64), (0, 0, 0, 0))
    for f in range(4):
        for x in range(16):
            hgt = 2 if (x + f) % 3 == 0 else 1
            for k in range(hgt): im.putpixel((x, 16 * f + 15 - k), cols[(x + f + k) % len(cols)] if k == 0 else cols[-1])
    return im
BLUE = [(40, 110, 255, 230), (74, 168, 255, 230), (200, 236, 255, 230)]
CYAN = [(30, 200, 210, 230), (120, 240, 255, 230), (220, 255, 255, 230)]
for n, c in [("fire_0", BLUE), ("fire_1", BLUE), ("soul_fire_0", CYAN), ("soul_fire_1", CYAN), ("campfire_fire", BLUE), ("soul_campfire_fire", CYAN)]:
    save(low_fire(c), f"block/{n}.png"); meta(f"block/{n}.png", {"frametime": 3})

# ================= PARTICLES: blank =================
blank = Image.new("RGBA", (8, 8), (0, 0, 0, 0))
names = ["critical_hit", "enchanted_hit", "damage", "heart", "angry", "bubble", "note", "drip_hang", "drip_fall", "drip_land",
         "lava", "flame", "soul_fire_flame", "small_flame", "glint", "nautilus", "glow", "flash"]
names += [f"bubble_pop_{i}" for i in range(5)] + [f"generic_{i}" for i in range(8)] + [f"splash_{i}" for i in range(4)]
names += [f"effect_{i}" for i in range(8)] + [f"entity_effect_{i}" for i in range(8)] + [f"spell_{i}" for i in range(8)]
names += [f"big_smoke_{i}" for i in range(12)] + [f"explosion_{i}" for i in range(16)] + [f"sweep_{i}" for i in range(8)]
names += [f"spark_{i}" for i in range(8)] + [f"sga_{c}" for c in "abcdefghijklmnopqrstuvwxyz"]
for n in sorted(set(names)): save(blank, f"particle/{n}.png")
save(Image.new("RGBA", (64, 256), (0, 0, 0, 0)), "environment/rain.png")

# ================= TOTEM POP SOUND: soft pop + sparkly bell arpeggio =================
SR = 44100; dur = 1.6; n = int(SR * dur); t = np.arange(n) / SR; s = np.zeros(n)
pe = np.exp(-t * 38); s += 0.7 * np.sin(2 * np.pi * (900 * t - 2600 * t * t) * (t < 0.12)) * pe          # bubbly "pop"
for k, (f0, st) in enumerate([(1046.5, 0.05), (1318.5, 0.12), (1568.0, 0.19), (2093.0, 0.26), (2637.0, 0.33)]):
    tt = np.clip(t - st, 0, None); env = (t >= st) * np.exp(-tt * 5.5) * (1 - np.exp(-tt * 400))
    s += 0.32 * env * (np.sin(2 * np.pi * f0 * tt) + 0.35 * np.sin(2 * np.pi * f0 * 2.01 * tt) + 0.15 * np.sin(2 * np.pi * f0 * 3.0 * tt))
rng = np.random.default_rng(7); sh = rng.standard_normal(n); sh = np.convolve(sh, np.ones(3) / 3, "same") - np.convolve(sh, np.ones(30) / 30, "same")
s += 0.10 * sh * np.exp(-t * 3) * (t > 0.05)                                                     # glittery shimmer
s *= np.minimum(1, (dur - t) * 6); s = s / np.abs(s).max() * 0.85
wav = os.path.join(ROOT, "build_tmp.wav")
with wave.open(wav, "wb") as wf:
    wf.setnchannels(1); wf.setsampwidth(2); wf.setframerate(SR); wf.writeframes((s * 32767).astype(np.int16).tobytes())
ogg = os.path.join(MC, "sounds/item/totem/use_totem.ogg"); os.makedirs(os.path.dirname(ogg), exist_ok=True)
subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", wav, "-c:a", "libvorbis", "-q:a", "6", ogg], check=True)
os.remove(wav)

# ================= PACK META =================
with open(os.path.join(OUT, "pack.mcmeta"), "w") as f:
    json.dump({"pack": {"pack_format": 75, "supported_formats": {"min_inclusive": 18, "max_inclusive": 99},
                        "min_format": 18, "max_format": 99, "description": "§f§lAlya §c❤ §bPvP §7dark & clean"}}, f, indent=2)
icon = Image.new("RGBA", (256, 256), NAVY + (255,)); icon.alpha_composite(square(totem, 256, 0.04)); icon.save(os.path.join(OUT, "pack.png"))

zpath = os.path.join(ROOT, "AlyaPvP-1.21.11.zip")
with zipfile.ZipFile(zpath, "w", zipfile.ZIP_DEFLATED) as z:
    for base, _, files in os.walk(OUT):
        for fn in files:
            full = os.path.join(base, fn); z.write(full, os.path.relpath(full, OUT))
print("built", zpath)
