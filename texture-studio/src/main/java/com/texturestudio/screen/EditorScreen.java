package com.texturestudio.screen;

import com.texturestudio.DynTex;
import com.texturestudio.PackIO;
import com.texturestudio.TexImage;
import com.texturestudio.TextureStudioClient;
import net.minecraft.client.gui.Click;
import net.minecraft.client.gui.DrawContext;
import net.minecraft.client.gui.screen.Screen;
import net.minecraft.client.gui.tooltip.Tooltip;
import net.minecraft.client.gui.widget.ButtonWidget;
import net.minecraft.client.input.KeyInput;
import net.minecraft.text.Text;
import net.minecraft.util.Identifier;
import net.minecraft.util.Util;
import org.lwjgl.glfw.GLFW;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Deque;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/** A simple pixel editor: draw, erase, fill, pick a colour, undo, save. */
public class EditorScreen extends Screen {
    private enum Tool { DRAW, ERASE, FILL, PICK }
    private enum Drag { NONE, PAINT, PAN, SV, HUE }

    private static final int MAX_UNDO = 100;
    private static final int SV = 64;
    private static final List<Integer> BASIC = Arrays.stream(new int[]{
            0xFF000000, 0xFF404040, 0xFF808080, 0xFFC0C0C0, 0xFFFFFFFF, 0xFF6B3E1E, 0xFFB5651D, 0xFFF0C080,
            0xFFE02020, 0xFFFF8020, 0xFFFFE030, 0xFF40C040, 0xFF20D0D0, 0xFF3060F0, 0xFF9040E0, 0xFFF060C0}).boxed().toList();

    private final Screen parent;
    private final Identifier texId;
    private final Identifier loadId;
    private final String source;
    private final String itemName;
    private final String fromLabel;

    private TexImage img;
    private final DynTex tex = new DynTex("editor_canvas");
    private int frame;
    private boolean allFrames = true;
    private Tool tool = Tool.DRAW;
    private final Deque<int[]> undo = new ArrayDeque<>(), redo = new ArrayDeque<>();
    private boolean dirty;

    private float hue, sat = 1f, val = 1f;
    private int alpha = 255;

    private float zoom = -1, panX, panY;
    private Drag drag = Drag.NONE;
    private int lastPx, lastPy, paintColor;

    private int areaX, areaY, areaW, areaH, rx, svY;
    private List<Integer> textureColors = List.of();
    private boolean textureColorsDirty = true;

    private String status = "";
    private int statusColor = Ui.GRAY;
    private long confirmUntil;

    private final Map<Tool, ButtonWidget> toolButtons = new HashMap<>();
    private ButtonWidget allFramesButton, prevFrame, nextFrame;

    /** From the main screen: one item's texture as found in one pack. */
    public EditorScreen(Screen parent, Identifier texId, String source, String itemName, String fromLabel) {
        this(parent, texId, source, texId, itemName, fromLabel);
    }

    /** Edits the picture stored at {@code loadId} in {@code source} and saves it as {@code texId}. */
    public EditorScreen(Screen parent, Identifier texId, String source, Identifier loadId, String itemName, String fromLabel) {
        super(Text.literal("Texture Studio - Draw"));
        this.parent = parent;
        this.texId = texId;
        this.loadId = loadId;
        this.source = source;
        this.itemName = itemName;
        this.fromLabel = fromLabel;
        setColor(0xFF000000);
        load();
    }

    /** From the texture list: any texture, from the active game or one pack. */
    public EditorScreen(Screen parent, Identifier texId, String source) {
        this(parent, texId, source, TexList.label(new PackIO.TexRef(texId, "")),
                PackIO.ACTIVE.equals(source) ? "what you see now" : PackIO.displayName(source).getString());
    }

    private void load() {
        try {
            PackIO.TexData d = PackIO.read(source, loadId);
            img = TexImage.fromPng(d.png(), d.mcmeta());
            tex.update(img);
        } catch (Exception e) {
            TextureStudioClient.LOG.error("Could not load {} from {}", texId, source, e);
            img = null;
            setStatus("Couldn't load this texture: " + e.getMessage(), Ui.WARN);
        }
    }

    // ------------------------------------------------------------ layout

    @Override
    protected void init() {
        if (img != null) tex.update(img); // the GPU copy is released while another screen is open
        int x = 6, w = 64, y = 22;
        toolButtons.clear();
        toolButtons.put(Tool.DRAW, button(x, y, w, "Draw", () -> setTool(Tool.DRAW)));
        toolButtons.put(Tool.ERASE, button(x, y + 22, w, "Erase", () -> setTool(Tool.ERASE)));
        toolButtons.put(Tool.FILL, button(x, y + 44, w, "Fill", () -> setTool(Tool.FILL)));
        toolButtons.put(Tool.PICK, button(x, y + 66, w, "Pick colour", () -> setTool(Tool.PICK)));
        button(x, y + 96, 30, "Undo", this::undo).setTooltip(Tooltip.of(Text.literal("Undo (Ctrl+Z)")));
        button(x + 34, y + 96, 30, "Redo", this::redo).setTooltip(Tooltip.of(Text.literal("Redo (Ctrl+Y)")));

        boolean anim = img != null && img.frameCount() > 1;
        allFramesButton = button(x, y + 126, w, "", () -> { allFrames = !allFrames; refreshLabels(); });
        prevFrame = button(x, y + 148, 30, "<", () -> stepFrame(-1));
        nextFrame = button(x + 34, y + 148, 30, ">", () -> stepFrame(1));
        allFramesButton.visible = prevFrame.visible = nextFrame.visible = anim;

        int by = height - 24;
        addDrawableChild(ButtonWidget.builder(Text.literal("Save"), b -> save()).dimensions(width / 2 - 104, by, 100, 20).build());
        addDrawableChild(ButtonWidget.builder(Text.literal("Cancel"), b -> close()).dimensions(width / 2 + 4, by, 100, 20).build());

        rx = width - 6 - 112;
        svY = 40;
        areaX = x + w + 10;
        areaY = 22;
        areaW = rx - 10 - areaX;
        areaH = height - 30 - areaY - 12;
        refreshLabels();
    }

    private ButtonWidget button(int x, int y, int w, String label, Runnable action) {
        return addDrawableChild(ButtonWidget.builder(Text.literal(label), b -> action.run()).dimensions(x, y, w, 20).build());
    }

    private void refreshLabels() {
        Map<Tool, String> names = Map.of(Tool.DRAW, "Draw", Tool.ERASE, "Erase", Tool.FILL, "Fill", Tool.PICK, "Pick colour");
        toolButtons.forEach((t, b) -> b.setMessage(Text.literal(t == tool ? "> " + names.get(t) : names.get(t))));
        if (allFramesButton == null) return;
        allFramesButton.setMessage(Text.literal(allFrames ? "All frames" : "One frame"));
        allFramesButton.setTooltip(Tooltip.of(Text.literal(allFrames
                ? "Drawing changes every animation frame. Click to draw on one frame at a time."
                : "Drawing changes only the frame shown. Click to draw on every frame.")));
        prevFrame.active = nextFrame.active = !allFrames;
    }

    private void setTool(Tool t) { tool = t; refreshLabels(); }
    private void setStatus(String s, int c) { status = s; statusColor = c; }

    // ------------------------------------------------------------ colour

    private int color() { return (alpha << 24) | Ui.hsbToRgb(hue / 360f, sat, val); }

    private void setColor(int argb) {
        alpha = (argb >>> 24) == 0 ? 255 : argb >>> 24;
        float[] hsb = Ui.rgbToHsb((argb >> 16) & 0xFF, (argb >> 8) & 0xFF, argb & 0xFF);
        if (hsb[1] > 0.001f && hsb[2] > 0.001f) hue = hsb[0] * 360f;
        sat = hsb[1];
        val = hsb[2];
    }

    private List<Integer> textureColors() {
        if (textureColorsDirty && img != null) {
            Map<Integer, Integer> counts = new HashMap<>();
            for (int c : img.px) if ((c >>> 24) != 0) counts.merge(c, 1, Integer::sum);
            textureColors = counts.entrySet().stream().sorted((a, b) -> b.getValue() - a.getValue())
                    .limit(16).map(Map.Entry::getKey).toList();
            textureColorsDirty = false;
        }
        return textureColors;
    }

    // ------------------------------------------------------------ canvas

    private float z() {
        if (zoom <= 0 && img != null) {
            float f = Math.min(areaW / (float) img.frameWidth, areaH / (float) img.frameHeight);
            zoom = f >= 1 ? (float) Math.floor(f) : f;
        }
        return Math.max(zoom, 0.01f);
    }

    private int canvasX() { return Math.round(areaX + areaW / 2f - img.frameWidth * z() / 2f + panX); }
    private int canvasY() { return Math.round(areaY + areaH / 2f - img.frameHeight * z() / 2f + panY); }

    private int[] pixelAt(double mx, double my) {
        if (img == null || !inside(mx, my, areaX, areaY, areaW, areaH)) return null;
        int px = (int) Math.floor((mx - canvasX()) / z()), py = (int) Math.floor((my - canvasY()) / z());
        if (px < 0 || py < 0 || px >= img.frameWidth || py >= img.frameHeight) return null;
        return new int[]{px, py};
    }

    // ------------------------------------------------------------ editing

    private void pushUndo() {
        undo.push(img.snapshot());
        while (undo.size() > MAX_UNDO) undo.removeLast();
        redo.clear();
    }

    private void changed() {
        dirty = true;
        textureColorsDirty = true;
        tex.update(img);
    }

    private void undo() {
        if (img == null || undo.isEmpty()) return;
        redo.push(img.snapshot());
        img.restore(undo.pop());
        changed();
    }

    private void redo() {
        if (img == null || redo.isEmpty()) return;
        undo.push(img.snapshot());
        img.restore(redo.pop());
        changed();
    }

    /** Sets a pixel in the shown frame, or in every frame when "All frames" is on. */
    private void plot(int fx, int fy, int argb) {
        if (allFrames) {
            for (int f = 0; f < img.frameCount(); f++) img.set(img.frameX(f) + fx, img.frameY(f) + fy, argb);
        } else {
            img.set(img.frameX(frame) + fx, img.frameY(frame) + fy, argb);
        }
    }

    private void line(int x0, int y0, int x1, int y1, int argb) {
        int dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1, err = dx + dy;
        while (true) {
            plot(x0, y0, argb);
            if (x0 == x1 && y0 == y1) break;
            int e2 = 2 * err;
            if (e2 >= dy) { err += dy; x0 += sx; }
            if (e2 <= dx) { err += dx; y0 += sy; }
        }
    }

    /** Fills the touching area of the same colour in the shown frame (same pixels in all frames if enabled). */
    private void fill(int fx, int fy, int argb) {
        int ox = img.frameX(frame), oy = img.frameY(frame), fw = img.frameWidth, fh = img.frameHeight;
        int target = img.get(ox + fx, oy + fy);
        if (target == argb) return;
        boolean[] seen = new boolean[fw * fh];
        List<int[]> area = new ArrayList<>();
        ArrayDeque<int[]> q = new ArrayDeque<>();
        q.add(new int[]{fx, fy});
        while (!q.isEmpty()) {
            int[] p = q.poll();
            int x = p[0], y = p[1];
            if (x < 0 || y < 0 || x >= fw || y >= fh || seen[y * fw + x] || img.get(ox + x, oy + y) != target) continue;
            seen[y * fw + x] = true;
            area.add(p);
            q.add(new int[]{x + 1, y});
            q.add(new int[]{x - 1, y});
            q.add(new int[]{x, y + 1});
            q.add(new int[]{x, y - 1});
        }
        for (int[] p : area) plot(p[0], p[1], argb);
    }

    private void stepFrame(int d) {
        if (img == null) return;
        int n = img.frameCount();
        frame = ((frame + d) % n + n) % n;
    }

    // ------------------------------------------------------------ save / close

    private void save() {
        if (img == null) return;
        try {
            PackIO.ensureEditsPack();
            img.writePng(PackIO.assetPath(PackIO.editsRoot(), texId));
            PackIO.writeMcmeta(PackIO.editsRoot(), texId, img.mcmeta);
            dirty = false;
            PackIO.apply(PackIO.EDITS_ID);
            if (parent instanceof StudioScreen studio) studio.afterSave("Saved your " + itemName + ", it's in the game now");
            client.setScreen(parent);
        } catch (Exception e) {
            TextureStudioClient.LOG.error("Save failed for {}", texId, e);
            setStatus("Save failed: " + e.getMessage(), Ui.WARN);
        }
    }

    @Override
    public void close() {
        if (dirty) {
            long now = Util.getMeasuringTimeMs();
            if (now > confirmUntil) {
                confirmUntil = now + 3000;
                setStatus("Not saved! Press Cancel again to throw the changes away.", Ui.WARN);
                return;
            }
        }
        client.setScreen(parent);
    }

    @Override
    public void removed() { tex.close(); }

    // ------------------------------------------------------------ input

    private static boolean inside(double mx, double my, int x, int y, int w, int h) {
        return mx >= x && my >= y && mx < x + w && my < y + h;
    }

    @Override
    public boolean mouseClicked(Click click, boolean doubled) {
        if (super.mouseClicked(click, doubled)) return true;
        double mx = click.x(), my = click.y();
        int btn = click.button();
        if (inside(mx, my, rx, svY, SV, SV)) { drag = Drag.SV; pickSV(mx, my); return true; }
        if (inside(mx, my, rx + SV + 6, svY, 12, SV)) { drag = Drag.HUE; pickHue(my); return true; }
        Integer sw = swatchAt(mx, my);
        if (sw != null) {
            setColor(sw);
            if (tool == Tool.ERASE || tool == Tool.PICK) setTool(Tool.DRAW);
            return true;
        }
        if (img == null || !inside(mx, my, areaX, areaY, areaW, areaH)) return false;
        if (btn == GLFW.GLFW_MOUSE_BUTTON_MIDDLE) { drag = Drag.PAN; return true; }
        int[] p = pixelAt(mx, my);
        if (p == null) return true;
        Tool t = btn == GLFW.GLFW_MOUSE_BUTTON_RIGHT ? Tool.ERASE : click.hasAlt() ? Tool.PICK : tool;
        switch (t) {
            case PICK -> {
                int c = img.get(img.frameX(frame) + p[0], img.frameY(frame) + p[1]);
                if ((c >>> 24) != 0) setColor(c);
                setTool(Tool.DRAW);
            }
            case FILL -> {
                pushUndo();
                fill(p[0], p[1], color());
                changed();
            }
            default -> {
                pushUndo();
                paintColor = t == Tool.ERASE ? 0 : color();
                plot(p[0], p[1], paintColor);
                lastPx = p[0];
                lastPy = p[1];
                drag = Drag.PAINT;
                changed();
            }
        }
        return true;
    }

    @Override
    public boolean mouseDragged(Click click, double dx, double dy) {
        double mx = click.x(), my = click.y();
        switch (drag) {
            case SV -> pickSV(mx, my);
            case HUE -> pickHue(my);
            case PAN -> { panX += (float) dx; panY += (float) dy; }
            case PAINT -> {
                int fx = Math.max(0, Math.min(img.frameWidth - 1, (int) Math.floor((mx - canvasX()) / z())));
                int fy = Math.max(0, Math.min(img.frameHeight - 1, (int) Math.floor((my - canvasY()) / z())));
                if (fx != lastPx || fy != lastPy) {
                    line(lastPx, lastPy, fx, fy, paintColor);
                    lastPx = fx;
                    lastPy = fy;
                    changed();
                }
            }
            default -> { return super.mouseDragged(click, dx, dy); }
        }
        return true;
    }

    @Override
    public boolean mouseReleased(Click click) {
        drag = Drag.NONE;
        return super.mouseReleased(click);
    }

    @Override
    public boolean mouseScrolled(double mx, double my, double h, double v) {
        if (img != null && v != 0 && inside(mx, my, areaX, areaY, areaW, areaH)) {
            float old = z();
            float nz = v > 0 ? (old < 1 ? old * 2 : old + Math.max(1, Math.round(old * 0.25f)))
                             : (old <= 1 ? old / 2 : Math.max(1, old - Math.max(1, Math.round(old * 0.2f))));
            nz = Math.max(0.125f, Math.min(64f, nz));
            float cx = areaX + areaW / 2f + panX, cy = areaY + areaH / 2f + panY;
            panX += (float) ((mx - cx) * (1 - nz / old));
            panY += (float) ((my - cy) * (1 - nz / old));
            zoom = nz;
            return true;
        }
        return super.mouseScrolled(mx, my, h, v);
    }

    @Override
    public boolean keyPressed(KeyInput input) {
        int k = input.key();
        if (input.hasCtrlOrCmd()) {
            if (k == GLFW.GLFW_KEY_Y || (k == GLFW.GLFW_KEY_Z && input.hasShift())) { redo(); return true; }
            if (k == GLFW.GLFW_KEY_Z) { undo(); return true; }
            if (k == GLFW.GLFW_KEY_S) { save(); return true; }
        }
        return super.keyPressed(input);
    }

    private void pickSV(double mx, double my) {
        sat = (float) Math.max(0, Math.min(1, (mx - rx) / (SV - 1)));
        val = (float) Math.max(0, Math.min(1, 1 - (my - svY) / (SV - 1)));
        alpha = 255;
        if (tool == Tool.ERASE || tool == Tool.PICK) setTool(Tool.DRAW);
    }

    private void pickHue(double my) {
        hue = (float) Math.max(0, Math.min(359.9, (my - svY) / SV * 360));
        if (sat < 0.05f) sat = 1f; // choosing a hue while on grey should show that hue
        if (val < 0.05f) val = 1f;
        alpha = 255;
        if (tool == Tool.ERASE || tool == Tool.PICK) setTool(Tool.DRAW);
    }

    private int paletteY(int group) { return svY + SV + 16 + group * 40; }

    private Integer swatchAt(double mx, double my) {
        for (int g = 0; g < 2; g++) {
            List<Integer> src = g == 0 ? textureColors() : BASIC;
            for (int i = 0; i < src.size(); i++) {
                int x = rx + (i % 8) * 14, y = paletteY(g) + (i / 8) * 13;
                if (inside(mx, my, x, y, 13, 12)) return src.get(i);
            }
        }
        return null;
    }

    // ------------------------------------------------------------ drawing

    @Override
    public void render(DrawContext ctx, int mouseX, int mouseY, float delta) {
        super.render(ctx, mouseX, mouseY, delta);
        String head = itemName + "  -  from " + fromLabel + (dirty ? "  (not saved)" : "");
        ctx.drawTextWithShadow(textRenderer, Ui.fit(textRenderer, head, width - 12), 6, 7, Ui.ACCENT);

        ctx.fill(areaX, areaY, areaX + areaW, areaY + areaH, 0xFF1A1A20);
        if (img != null) drawCanvas(ctx, mouseX, mouseY);
        Ui.box(ctx, areaX - 1, areaY - 1, areaW + 2, areaH + 2, 0xFF303038);
        drawColours(ctx);

        if (img != null && img.frameCount() > 1) {
            String fr = allFrames ? img.frameCount() + " frames" : "Frame " + (frame + 1) + "/" + img.frameCount();
            Ui.label(ctx, textRenderer, fr, 8, 22 + 172, Ui.GRAY);
        }
        String help = !status.isEmpty() ? status : switch (tool) {
            case DRAW -> "Drag to draw, right-click erases";
            case ERASE -> "Drag to erase";
            case FILL -> "Click an area to fill it";
            case PICK -> "Click a pixel to take its colour";
        };
        if (status.isEmpty() && textRenderer.getWidth(help + "  (wheel: zoom)") <= areaW - 4) help += "  (wheel: zoom)";
        Ui.label(ctx, textRenderer, Ui.fit(textRenderer, help, areaW), areaX + 2, areaY + areaH + 4,
                status.isEmpty() ? Ui.GRAY : statusColor);
    }

    private void drawCanvas(DrawContext ctx, int mouseX, int mouseY) {
        float z = z();
        int cx = canvasX(), cy = canvasY();
        int cw = Math.round(img.frameWidth * z), ch = Math.round(img.frameHeight * z);
        ctx.enableScissor(areaX, areaY, areaX + areaW, areaY + areaH);
        int vx0 = Math.max(cx, areaX), vy0 = Math.max(cy, areaY);
        int vx1 = Math.min(cx + cw, areaX + areaW), vy1 = Math.min(cy + ch, areaY + areaH);
        if (vx1 > vx0 && vy1 > vy0) Ui.checker(ctx, vx0, vy0, vx1 - vx0, vy1 - vy0, 8);
        tex.draw(ctx, cx, cy, cw, ch, img.frameX(frame), img.frameY(frame), img.frameWidth, img.frameHeight);
        if (z >= 6) {
            for (int x = 0; x <= img.frameWidth; x++) {
                int gx = cx + Math.round(x * z);
                if (gx >= vx0 && gx <= vx1) ctx.fill(gx, vy0, gx + 1, vy1, 0x28000000);
            }
            for (int y = 0; y <= img.frameHeight; y++) {
                int gy = cy + Math.round(y * z);
                if (gy >= vy0 && gy <= vy1) ctx.fill(vx0, gy, vx1, gy + 1, 0x28000000);
            }
        }
        int[] p = pixelAt(mouseX, mouseY);
        if (p != null) {
            int hx = cx + Math.round(p[0] * z), hy = cy + Math.round(p[1] * z), s = Math.max(2, Math.round(z));
            if (tool == Tool.DRAW || tool == Tool.FILL) ctx.fill(hx, hy, hx + s, hy + s, (color() & 0x00FFFFFF) | 0x90000000);
            Ui.box(ctx, hx - 1, hy - 1, s + 2, s + 2, 0xFFFFFFFF);
        }
        // live preview in the corner; it steps aside while the mouse is over it
        int f = img.frameCount() > 1 ? (int) (Util.getMeasuringTimeMs() / 100 % img.frameCount()) : 0;
        float ps = Math.min(2f, 40f / Math.max(img.frameWidth, img.frameHeight));
        int pw = Math.max(1, Math.round(img.frameWidth * ps)), ph = Math.max(1, Math.round(img.frameHeight * ps));
        int px = areaX + 3, py = areaY + 3;
        if (!inside(mouseX, mouseY, px - 8, py - 8, pw + 16, ph + 16)) {
            ctx.fill(px - 3, py - 3, px + pw + 3, py + ph + 3, 0xE0101014);
            Ui.preview(ctx, tex, img, px, py, pw, ph, f);
        }
        ctx.disableScissor();
    }

    private void drawColours(DrawContext ctx) {
        Ui.label(ctx, textRenderer, "Colour", rx + 2, 25, Ui.GRAY);
        int cx = rx + 44;
        ctx.fill(cx, 22, cx + 68, 36, color());
        Ui.box(ctx, cx - 1, 21, 70, 16, 0xFFFFFFFF);
        for (int y = 0; y < SV; y += 2)
            for (int x = 0; x < SV; x += 2)
                ctx.fill(rx + x, svY + y, rx + x + 2, svY + y + 2,
                        0xFF000000 | Ui.hsbToRgb(hue / 360f, x / (float) (SV - 1), 1 - y / (float) (SV - 1)));
        int sx = rx + Math.round(sat * (SV - 1)), sy = svY + Math.round((1 - val) * (SV - 1));
        Ui.box(ctx, sx - 2, sy - 2, 5, 5, val > 0.5f ? 0xFF000000 : 0xFFFFFFFF);
        int hx = rx + SV + 6;
        for (int y = 0; y < SV; y += 2)
            ctx.fill(hx, svY + y, hx + 12, svY + y + 2, 0xFF000000 | Ui.hsbToRgb(y / (float) SV, 1, 1));
        int hy = svY + Math.round(hue / 360f * SV);
        ctx.fill(hx - 1, hy - 1, hx + 13, hy + 1, 0xFFFFFFFF);
        Ui.label(ctx, textRenderer, "In this texture", rx + 2, paletteY(0) - 10, Ui.GRAY);
        Ui.label(ctx, textRenderer, "Basic colours", rx + 2, paletteY(1) - 10, Ui.GRAY);
        int current = color();
        for (int g = 0; g < 2; g++) {
            List<Integer> src = g == 0 ? textureColors() : BASIC;
            for (int i = 0; i < src.size(); i++) {
                int x = rx + (i % 8) * 14, y = paletteY(g) + (i / 8) * 13;
                Ui.checker(ctx, x, y, 13, 12, 4);
                ctx.fill(x, y, x + 13, y + 12, src.get(i));
                if (src.get(i) == current) Ui.box(ctx, x - 1, y - 1, 15, 14, 0xFFFFFFFF);
            }
        }
    }
}
