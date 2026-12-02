package com.texturestudio.screen;

import com.texturestudio.DynTex;
import com.texturestudio.TexImage;
import net.minecraft.client.gui.DrawContext;

/** Small drawing helpers shared by the screens. Colours are ARGB with full alpha. */
public final class Ui {
    private Ui() {}

    public static final int WHITE = 0xFFFFFFFF;
    public static final int GRAY = 0xFFA0A0A0;
    public static final int DIM = 0xFF707070;
    public static final int ACCENT = 0xFF55DDFF;
    public static final int OK = 0xFF66EE66;
    public static final int WARN = 0xFFFFBB44;
    public static final int PANEL = 0xC0101014;
    public static final int ROW_HOVER = 0x40FFFFFF;
    public static final int ROW_SELECTED = 0x6055DDFF;

    /** Text on a dark backdrop so it stays readable over bright pack backgrounds. */
    public static void label(DrawContext ctx, net.minecraft.client.font.TextRenderer tr, String s, int x, int y, int color) {
        ctx.fill(x - 2, y - 2, x + tr.getWidth(s) + 2, y + 9, 0xB0000000);
        ctx.drawText(tr, s, x, y, color, false);
    }

    public static void box(DrawContext ctx, int x, int y, int w, int h, int color) {
        ctx.fill(x, y, x + w, y + 1, color);
        ctx.fill(x, y + h - 1, x + w, y + h, color);
        ctx.fill(x, y, x + 1, y + h, color);
        ctx.fill(x + w - 1, y, x + w, y + h, color);
    }

    /** Light/dark checkerboard that shows transparency, clipped to the rectangle. */
    public static void checker(DrawContext ctx, int x, int y, int w, int h, int cell) {
        ctx.fill(x, y, x + w, y + h, 0xFF9A9A9A);
        for (int cy = 0; cy * cell < h; cy++)
            for (int cx = (cy & 1); cx * cell < w; cx += 2)
                ctx.fill(x + cx * cell, y + cy * cell,
                        Math.min(x + w, x + (cx + 1) * cell), Math.min(y + h, y + (cy + 1) * cell), 0xFF6E6E6E);
    }

    /** Draws frame 0 of an image fitted inside a box, keeping pixels square. */
    public static void preview(DrawContext ctx, DynTex tex, TexImage img, int x, int y, int maxW, int maxH, int frame) {
        if (img == null) return;
        int fw = img.frameWidth, fh = img.frameHeight;
        float scale = Math.min(maxW / (float) fw, maxH / (float) fh);
        if (scale >= 1) scale = (float) Math.floor(scale);
        int dw = Math.max(1, Math.round(fw * scale)), dh = Math.max(1, Math.round(fh * scale));
        int dx = x + (maxW - dw) / 2, dy = y + (maxH - dh) / 2;
        checker(ctx, dx, dy, dw, dh, 4);
        int f = frame % img.frameCount();
        tex.draw(ctx, dx, dy, dw, dh, img.frameX(f), img.frameY(f), fw, fh);
    }

    public static String hex(int argb) {
        int a = argb >>> 24;
        return a == 0xFF ? String.format("#%06X", argb & 0xFFFFFF) : String.format("#%08X", argb);
    }

    /** Parses #RGB, #RRGGBB or #AARRGGBB (the # is optional). Returns null when invalid. */
    public static Integer parseHex(String s) {
        if (s == null) return null;
        s = s.trim();
        if (s.startsWith("#")) s = s.substring(1);
        try {
            if (s.length() == 3) {
                int r = Integer.parseInt(s.substring(0, 1), 16), g = Integer.parseInt(s.substring(1, 2), 16),
                        b = Integer.parseInt(s.substring(2, 3), 16);
                return 0xFF000000 | (r * 17) << 16 | (g * 17) << 8 | (b * 17);
            }
            if (s.length() == 6) return 0xFF000000 | Integer.parseInt(s, 16);
            if (s.length() == 8) return (int) Long.parseLong(s, 16);
        } catch (NumberFormatException ignored) {
        }
        return null;
    }

    /** Shortens a string with "..." so it fits in maxWidth pixels. */
    public static String fit(net.minecraft.client.font.TextRenderer tr, String s, int maxWidth) {
        if (tr.getWidth(s) <= maxWidth) return s;
        String dots = "...";
        int keep = s.length();
        while (keep > 0 && tr.getWidth(s.substring(0, keep) + dots) > maxWidth) keep--;
        return s.substring(0, keep) + dots;
    }

    /** HSB (all 0..1) to 0xRRGGBB, same maths as java.awt.Color without needing AWT. */
    public static int hsbToRgb(float hue, float sat, float bri) {
        int r = 0, g = 0, b = 0;
        if (sat == 0) {
            r = g = b = (int) (bri * 255f + 0.5f);
        } else {
            float h = (hue - (float) Math.floor(hue)) * 6f;
            float f = h - (float) Math.floor(h);
            float p = bri * (1 - sat), q = bri * (1 - sat * f), t = bri * (1 - sat * (1 - f));
            switch ((int) h) {
                case 0 -> { r = (int) (bri * 255 + .5f); g = (int) (t * 255 + .5f); b = (int) (p * 255 + .5f); }
                case 1 -> { r = (int) (q * 255 + .5f); g = (int) (bri * 255 + .5f); b = (int) (p * 255 + .5f); }
                case 2 -> { r = (int) (p * 255 + .5f); g = (int) (bri * 255 + .5f); b = (int) (t * 255 + .5f); }
                case 3 -> { r = (int) (p * 255 + .5f); g = (int) (q * 255 + .5f); b = (int) (bri * 255 + .5f); }
                case 4 -> { r = (int) (t * 255 + .5f); g = (int) (p * 255 + .5f); b = (int) (bri * 255 + .5f); }
                default -> { r = (int) (bri * 255 + .5f); g = (int) (p * 255 + .5f); b = (int) (q * 255 + .5f); }
            }
        }
        return (r << 16) | (g << 8) | b;
    }

    /** 0..255 RGB to {hue, saturation, brightness}, each 0..1. */
    public static float[] rgbToHsb(int r, int g, int b) {
        int max = Math.max(r, Math.max(g, b)), min = Math.min(r, Math.min(g, b));
        float bri = max / 255f, sat = max == 0 ? 0 : (max - min) / (float) max, hue = 0;
        if (sat != 0) {
            float rc = (max - r) / (float) (max - min), gc = (max - g) / (float) (max - min), bc = (max - b) / (float) (max - min);
            if (r == max) hue = bc - gc;
            else if (g == max) hue = 2f + rc - bc;
            else hue = 4f + gc - rc;
            hue /= 6f;
            if (hue < 0) hue += 1f;
        }
        return new float[]{hue, sat, bri};
    }
}
