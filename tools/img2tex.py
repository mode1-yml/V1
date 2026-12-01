"""Turn your own picture into a pixel texture.
Usage: python3 tools/img2tex.py my_picture.png pack/assets/minecraft/textures/item/totem_of_undying.png [size] [colours]
Then re-zip (or just rerun build.py after adding the call to your art)."""
import sys
from PIL import Image
src, dst = sys.argv[1], sys.argv[2]
size = int(sys.argv[3]) if len(sys.argv) > 3 else 16
colours = int(sys.argv[4]) if len(sys.argv) > 4 else 16
im = Image.open(src).convert("RGBA")
im.thumbnail((size, size), Image.LANCZOS)
canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
canvas.paste(im, ((size - im.width) // 2, (size - im.height) // 2), im)
alpha = canvas.getchannel("A").point(lambda a: 255 if a > 128 else 0)
q = canvas.convert("RGB").quantize(colours).convert("RGBA")
q.putalpha(alpha)
q.save(dst)
print("saved", dst)
