package com.texturestudio;

import net.minecraft.client.MinecraftClient;
import net.minecraft.client.gl.RenderPipelines;
import net.minecraft.client.gui.DrawContext;
import net.minecraft.client.texture.NativeImage;
import net.minecraft.client.texture.NativeImageBackedTexture;
import net.minecraft.util.Identifier;

/** A GPU texture that mirrors a {@link TexImage} so large images draw in one call. */
public final class DynTex implements AutoCloseable {
    private final Identifier id;
    private NativeImageBackedTexture tex;
    private int w = -1, h = -1;
    private boolean dirty;

    public DynTex(String name) {
        this.id = Identifier.of(TextureStudioClient.MOD_ID, "dyn/" + name);
    }

    /** Copies the pixels over; the upload happens on the next draw. */
    public void update(TexImage img) {
        if (img == null) return;
        if (tex == null || img.width != w || img.height != h) {
            release();
            w = img.width;
            h = img.height;
            tex = new NativeImageBackedTexture(id::toString, new NativeImage(w, h, false));
            MinecraftClient.getInstance().getTextureManager().registerTexture(id, tex);
        }
        img.copyInto(tex.getImage());
        dirty = true;
    }

    /** Draws one frame (region) of the image stretched to dw x dh. */
    public void draw(DrawContext ctx, int x, int y, int dw, int dh, int u, int v, int rw, int rh) {
        if (tex == null) return;
        if (dirty) {
            tex.upload();
            dirty = false;
        }
        ctx.drawTexture(RenderPipelines.GUI_TEXTURED, id, x, y, u, v, dw, dh, rw, rh, w, h);
    }

    private void release() {
        if (tex != null) {
            MinecraftClient.getInstance().getTextureManager().destroyTexture(id);
            tex = null;
        }
    }

    @Override
    public void close() { release(); }
}
