package com.texturestudio;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import net.minecraft.client.texture.NativeImage;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;

/** A texture held as plain ARGB pixels, plus its optional animation metadata. */
public final class TexImage {
    public final int width;
    public final int height;
    public final int[] px;
    /** Raw .png.mcmeta bytes from the source, or null when the texture is not animated. */
    public final byte[] mcmeta;
    public final int frameWidth;
    public final int frameHeight;

    private TexImage(int width, int height, int[] px, byte[] mcmeta) {
        this.width = width;
        this.height = height;
        this.px = px;
        this.mcmeta = mcmeta;
        int fw = width, fh = height;
        if (mcmeta != null) {
            try {
                JsonObject root = JsonParser.parseString(new String(mcmeta, StandardCharsets.UTF_8)).getAsJsonObject();
                if (root.has("animation")) {
                    // Same rules as vanilla: no size -> square frames of min(w, h);
                    // only width -> full height; only height -> full width.
                    JsonObject anim = root.getAsJsonObject("animation");
                    JsonElement w = anim.get("width"), h = anim.get("height");
                    if (w == null && h == null) {
                        fw = fh = Math.min(width, height);
                    } else {
                        if (w != null) fw = w.getAsInt();
                        if (h != null) fh = h.getAsInt();
                    }
                }
            } catch (Exception ignored) {
                // Broken metadata: treat the whole image as one frame.
            }
        }
        if (fw <= 0 || fw > width || width % fw != 0) fw = width;
        if (fh <= 0 || fh > height || height % fh != 0) fh = height;
        this.frameWidth = fw;
        this.frameHeight = fh;
    }

    public static TexImage fromPng(byte[] png, byte[] mcmeta) throws IOException {
        try (NativeImage img = NativeImage.read(png)) {
            int w = img.getWidth(), h = img.getHeight();
            int[] px = new int[w * h];
            for (int y = 0; y < h; y++)
                for (int x = 0; x < w; x++)
                    px[y * w + x] = img.getColorArgb(x, y);
            return new TexImage(w, h, px, mcmeta);
        }
    }

    public int framesX() { return width / frameWidth; }
    public int frameCount() { return (width / frameWidth) * (height / frameHeight); }
    /** Top-left pixel of a frame inside the strip (frames run left-to-right, then top-to-bottom). */
    public int frameX(int frame) { return (frame % framesX()) * frameWidth; }
    public int frameY(int frame) { return (frame / framesX()) * frameHeight; }

    public int get(int x, int y) { return px[y * width + x]; }
    public void set(int x, int y, int argb) { px[y * width + x] = argb; }

    public int[] snapshot() { return Arrays.copyOf(px, px.length); }
    public void restore(int[] data) { System.arraycopy(data, 0, px, 0, px.length); }

    public void copyInto(NativeImage img) {
        for (int y = 0; y < height; y++)
            for (int x = 0; x < width; x++)
                img.setColorArgb(x, y, px[y * width + x]);
    }

    public void writePng(Path file) throws IOException {
        Files.createDirectories(file.getParent());
        try (NativeImage img = new NativeImage(width, height, false)) {
            copyInto(img);
            img.writeTo(file);
        }
    }
}
