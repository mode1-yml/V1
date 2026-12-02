package com.texturestudio.screen;

import com.texturestudio.DynTex;
import com.texturestudio.PackIO;
import com.texturestudio.TexImage;
import com.texturestudio.TextureStudioClient;
import net.minecraft.client.gui.Click;
import net.minecraft.client.gui.DrawContext;
import net.minecraft.client.gui.screen.Screen;
import net.minecraft.client.gui.widget.ButtonWidget;
import net.minecraft.client.gui.widget.TextFieldWidget;
import net.minecraft.client.input.KeyInput;
import net.minecraft.resource.Resource;
import net.minecraft.text.Text;
import net.minecraft.util.Identifier;
import net.minecraft.util.Util;
import org.lwjgl.glfw.GLFW;

import java.nio.file.Path;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/** Pixel editor for one texture. */
public class EditorScreen extends Screen {
    private enum Tool { PENCIL, ERASER, FILL, PICKER }
    private enum Drag { NONE, PAINT, PAN, SV, HUE, ALPHA }

    private static final int MAX_UNDO = 100;
    private static final List<Integer> RECENT = new ArrayList<>(List.of(
            0xFF000000, 0xFFFFFFFF, 0xFFFF0000, 0xFF00FF00, 0xFF0000FF, 0xFFFFFF00, 0xFF00FFFF, 0xFFFF00FF));

    private final Screen parent;
    private final Identifier texId;
    private final String source;
    private final List<String> versions = new ArrayList<>();
    private int versionIndex;
    private String loadedFrom = "";

    private TexImage img;
    private final DynTex tex = new DynTex("editor_canvas");
    private int frame;
    private Tool tool = Tool.PENCIL;
    private boolean grid = true, mirror;
    private final Deque<int[]> undo = new ArrayDeque<>(), redo = new ArrayDeque<>();
    private boolean dirty;

    // colour state (HSV kept separately so hue survives greys)
    private float hue, sat = 1f, val = 1f;
    private int alpha = 255;
    private boolean syncingHex;

    // view
    private float zoom = -1;
    private float panX, panY;
    private Drag drag = Drag.NONE;
    private int lastPx = -1, lastPy = -1;
    private int paintColor;

    // layout
    private int areaX, areaY, areaW, areaH, rx, ry0;
    private static final int SV = 64;

    private List<Integer> textureColors = List.of();
    private boolean textureColorsDirty = true;
    private List<String> targets = new ArrayList<>();
    private int targetIndex;
    private String status = "";
    private int statusColor = Ui.GRAY;
    private long confirmUntil;
    private String confirmAction = "";

    private TextFieldWidget hexField;
    private ButtonWidget versionButton, targetButton, prevFrame, nextFrame, copyPrev;
    private final Map<Tool, ButtonWidget> toolButtons = new HashMap<>();
    private ButtonWidget gridButton, mirrorButton;

    public EditorScreen(Screen parent, Identifier texId, String source) {
        super(Text.literal("Texture Studio - Edit"));
        this.parent = parent;
        this.texId = texId;
        this.source = source;
        setColor(0xFF000000);
        rebuildVersions();
        if (!versions.isEmpty()) load(0);
        else setStatus("This texture wasn't found in any enabled pack.", Ui.WARN);
    }

    // ------------------------------------------------------------ loading

    private void rebuildVersions() {
        String keep = versions.isEmpty() ? null : versions.get(versionIndex);
        versions.clear();
        if (PackIO.ACTIVE.equals(source)) {
            List<Resource> all = PackIO.versionsOf(texId);
            for (int i = all.size() - 1; i >= 0; i--) { // highest priority first
                String id = all.get(i).getPackId();
                if (!versions.contains(id)) versions.add(id);
            }
        } else {
            versions.add(source);
        }
        versionIndex = Math.max(0, keep == null ? 0 : versions.indexOf(keep));
    }

    private void load(int index) {
        versionIndex = index;
        String packId = versions.get(index);
        try {
            PackIO.TexData data = null;
            if (PackIO.ACTIVE.equals(source)) {
                for (Resource r : PackIO.versionsOf(texId))
                    if (r.getPackId().equals(packId)) data = PackIO.readFrom(r.getPack(), texId);
            }
            if (data == null) data = PackIO.read(packId, texId);
            img = TexImage.fromPng(data.png(), data.mcmeta());
            loadedFrom = packId;
            tex.update(img);
            frame = 0;
            undo.clear();
            redo.clear();
            dirty = false;
            zoom = -1;
            panX = panY = 0;
            textureColorsDirty = true;
            setStatus("Loaded from " + PackIO.displayName(packId).getString(), Ui.GRAY);
        } catch (Exception e) {
            TextureStudioClient.LOG.error("Could not load {} from {}", texId, packId, e);
            setStatus("Couldn't load: " + e.getMessage(), Ui.WARN);
        }
    }

    // ------------------------------------------------------------ layout

    @Override
    protected void init() {
        if (img != null) tex.update(img); // GPU copy is released whenever this screen is hidden
        targets = PackIO.writableTargets();
        if (targetIndex >= targets.size()) targetIndex = 0;

        int left = 6, colW = 52, by = 22, step = 18;
        toolButtons.clear();
        toolButtons.put(Tool.PENCIL, small(left, by, "Pencil", () -> setTool(Tool.PENCIL)));
        toolButtons.put(Tool.ERASER, small(left + colW + 4, by, "Eraser", () -> setTool(Tool.ERASER)));
        toolButtons.put(Tool.FILL, small(left, by + step, "Fill", () -> setTool(Tool.FILL)));
        toolButtons.put(Tool.PICKER, small(left + colW + 4, by + step, "Picker", () -> setTool(Tool.PICKER)));
        small(left, by + step * 2, "Undo", this::undo);
        small(left + colW + 4, by + step * 2, "Redo", this::redo);
        mirrorButton = small(left, by + step * 3, "Mirror", () -> { mirror = !mirror; refreshLabels(); });
        gridButton = small(left + colW + 4, by + step * 3, "Grid", () -> { grid = !grid; refreshLabels(); });
        small(left, by + step * 4, "Flip H", () -> perFrame(this::flipH));
        small(left + colW + 4, by + step * 4, "Flip V", () -> perFrame(this::flipV));
        small(left, by + step * 5, "Hue -", () -> recolor(c -> shiftHue(c, -15)));
        small(left + colW + 4, by + step * 5, "Hue +", () -> recolor(c -> shiftHue(c, 15)));
        small(left, by + step * 6, "Darker", () -> recolor(c -> scale(c, 0.88f)));
        small(left + colW + 4, by + step * 6, "Lighter", () -> recolor(c -> lighten(c, 0.14f)));
        small(left, by + step * 7, "Rotate", () -> perFrame(this::rotate));
        small(left + colW + 4, by + step * 7, "Clear", this::clearFrame);
        prevFrame = small(left, by + step * 8, "< Frame", () -> stepFrame(-1));
        nextFrame = small(left + colW + 4, by + step * 8, "Frame >", () -> stepFrame(1));
        copyPrev = small(left, by + step * 9, "Copy prev", this::copyPrevFrame);
        copyPrev.setWidth(colW * 2 + 4);

        versionButton = addDrawableChild(ButtonWidget.builder(Text.empty(), b -> cycleVersion())
                .dimensions(width - 186, 2, 180, 16).build());

        rx = width - 6 - 112;
        ry0 = 22;
        hexField = new TextFieldWidget(textRenderer, rx, ry0 + SV + 4, 74, 14, Text.literal("Hex colour"));
        hexField.setMaxLength(9);
        hexField.setChangedListener(s -> {
            if (syncingHex) return;
            Integer c = Ui.parseHex(s);
            if (c != null) setColor(c, false);
        });
        addDrawableChild(hexField);

        int bottom = height - 22;
        int tw = Math.max(120, Math.min(200, width - 6 - 3 * 64 - 12 - 6));
        targetButton = addDrawableChild(ButtonWidget.builder(Text.empty(), b -> {
            targetIndex = (targetIndex + 1) % targets.size();
            refreshLabels();
        }).dimensions(6, bottom, tw, 18).build());
        int bx = 6 + tw + 4;
        addDrawableChild(ButtonWidget.builder(Text.literal("Save"), b -> save()).dimensions(bx, bottom, 62, 18).build());
        addDrawableChild(ButtonWidget.builder(Text.literal("Revert"), b -> revert()).dimensions(bx + 66, bottom, 62, 18).build());
        addDrawableChild(ButtonWidget.builder(Text.literal("Close"), b -> close()).dimensions(bx + 132, bottom, 62, 18).build());

        areaX = left + colW * 2 + 4 + 8;
        areaY = 22;
        areaW = rx - 8 - areaX;
        areaH = height - 22 - 14 - areaY;
        syncHex();
        refreshLabels();
    }

    private ButtonWidget small(int x, int y, String label, Runnable action) {
        return addDrawableChild(ButtonWidget.builder(Text.literal(label), b -> action.run())
                .dimensions(x, y, 52, 16).build());
    }

    private void refreshLabels() {
        Map<Tool, String> names = Map.of(Tool.PENCIL, "Pencil", Tool.ERASER, "Eraser", Tool.FILL, "Fill", Tool.PICKER, "Picker");
        toolButtons.forEach((t, b) -> b.setMessage(Text.literal(t == tool ? "> " + names.get(t) : names.get(t))));
        gridButton.setMessage(Text.literal(grid ? "Grid: on" : "Grid: off"));
        mirrorButton.setMessage(Text.literal(mirror ? "Mirror: on" : "Mirror"));
        boolean anim = img != null && img.frameCount() > 1;
        prevFrame.active = nextFrame.active = anim;
        copyPrev.active = anim && frame > 0;
        versionButton.setMessage(Text.literal(Ui.fit(textRenderer, "From: " + PackIO.displayName(loadedFrom).getString(), 170)));
        versionButton.active = versions.size() > 1;
        String target = targets.isEmpty() ? "?" : PackIO.targetLabel(targets.get(targetIndex));
        targetButton.setMessage(Text.literal(Ui.fit(textRenderer, "Save to: " + target, targetButton.getWidth() - 8)));
    }

    private void setTool(Tool t) { tool = t; refreshLabels(); }

    private void setStatus(String s, int color) { status = s; statusColor = color; }

    // ------------------------------------------------------------ colour

    private int color() {
        int rgb = Ui.hsbToRgb(hue / 360f, sat, val) & 0xFFFFFF;
        return (alpha << 24) | rgb;
    }

    private void setColor(int argb) { setColor(argb, true); }

    private void setColor(int argb, boolean updateHex) {
        alpha = argb >>> 24;
        float[] hsb = Ui.rgbToHsb((argb >> 16) & 0xFF, (argb >> 8) & 0xFF, argb & 0xFF);
        if (hsb[1] > 0.001f && hsb[2] > 0.001f) hue = hsb[0] * 360f;
        sat = hsb[1];
        val = hsb[2];
        if (updateHex) syncHex();
    }

    private void syncHex() {
        if (hexField == null) return;
        syncingHex = true;
        hexField.setText(Ui.hex(color()));
        syncingHex = false;
    }

    private void remember(int c) {
        if ((c >>> 24) == 0) return;
        RECENT.remove((Integer) c);
        RECENT.add(0, c);
        while (RECENT.size() > 16) RECENT.remove(RECENT.size() - 1);
    }

    private List<Integer> textureColors() {
        if (textureColorsDirty && img != null) {
            Map<Integer, Integer> counts = new HashMap<>();
            for (int c : img.px) if ((c >>> 24) != 0) counts.merge(c, 1, Integer::sum);
            textureColors = counts.entrySet().stream()
                    .sorted((a, b) -> b.getValue() - a.getValue()).limit(16).map(Map.Entry::getKey).toList();
            textureColorsDirty = false;
        }
        return textureColors;
    }

    // ------------------------------------------------------------ canvas math

    private float fitZoom() {
        if (img == null) return 1;
        float z = Math.min(areaW / (float) img.frameWidth, areaH / (float) img.frameHeight);
        return z >= 1 ? (float) Math.floor(z) : z;
    }

    private float z() {
        if (zoom <= 0) zoom = fitZoom();
        return zoom;
    }

    private int canvasX() { return Math.round(areaX + areaW / 2f - img.frameWidth * z() / 2f + panX); }
    private int canvasY() { return Math.round(areaY + areaH / 2f - img.frameHeight * z() / 2f + panY); }

    /** Pixel inside the current frame under the mouse, or null. */
    private int[] pixelAt(double mx, double my) {
        if (img == null || mx < areaX || my < areaY || mx >= areaX + areaW || my >= areaY + areaH) return null;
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

    private void plot(int fx, int fy, int argb) {
        int ox = img.frameX(frame), oy = img.frameY(frame);
        img.set(ox + fx, oy + fy, argb);
        if (mirror) img.set(ox + img.frameWidth - 1 - fx, oy + fy, argb);
    }

    private void line(int x0, int y0, int x1, int y1, int argb) {
        int dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0);
        int sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1, err = dx + dy;
        while (true) {
            plot(x0, y0, argb);
            if (x0 == x1 && y0 == y1) break;
            int e2 = 2 * err;
            if (e2 >= dy) { err += dy; x0 += sx; }
            if (e2 <= dx) { err += dx; y0 += sy; }
        }
    }

    private void fill(int fx, int fy, int argb) {
        int ox = img.frameX(frame), oy = img.frameY(frame), fw = img.frameWidth, fh = img.frameHeight;
        int target = img.get(ox + fx, oy + fy);
        if (target == argb) return;
        ArrayDeque<int[]> q = new ArrayDeque<>();
        q.add(new int[]{fx, fy});
        while (!q.isEmpty()) {
            int[] p = q.poll();
            int x = p[0], y = p[1];
            if (x < 0 || y < 0 || x >= fw || y >= fh || img.get(ox + x, oy + y) != target) continue;
            img.set(ox + x, oy + y, argb);
            q.add(new int[]{x + 1, y});
            q.add(new int[]{x - 1, y});
            q.add(new int[]{x, y + 1});
            q.add(new int[]{x, y - 1});
        }
    }

    /** Runs an operation on every frame; the operation gets the frame's top-left corner. */
    private void perFrame(java.util.function.BiConsumer<Integer, Integer> op) {
        if (img == null) return;
        pushUndo();
        for (int f = 0; f < img.frameCount(); f++) op.accept(img.frameX(f), img.frameY(f));
        changed();
    }

    private void flipH(int ox, int oy) {
        int fw = img.frameWidth;
        for (int y = 0; y < img.frameHeight; y++)
            for (int x = 0; x < fw / 2; x++) {
                int a = img.get(ox + x, oy + y);
                img.set(ox + x, oy + y, img.get(ox + fw - 1 - x, oy + y));
                img.set(ox + fw - 1 - x, oy + y, a);
            }
    }

    private void flipV(int ox, int oy) {
        int fh = img.frameHeight;
        for (int y = 0; y < fh / 2; y++)
            for (int x = 0; x < img.frameWidth; x++) {
                int a = img.get(ox + x, oy + y);
                img.set(ox + x, oy + y, img.get(ox + x, oy + fh - 1 - y));
                img.set(ox + x, oy + fh - 1 - y, a);
            }
    }

    private void rotate(int ox, int oy) {
        int n = img.frameWidth;
        if (n != img.frameHeight) {
            setStatus("Rotate needs square frames.", Ui.WARN);
            return;
        }
        int[] copy = new int[n * n];
        for (int y = 0; y < n; y++) for (int x = 0; x < n; x++) copy[y * n + x] = img.get(ox + x, oy + y);
        for (int y = 0; y < n; y++) for (int x = 0; x < n; x++) img.set(ox + n - 1 - y, oy + x, copy[y * n + x]);
    }

    private void clearFrame() {
        if (img == null) return;
        pushUndo();
        int ox = img.frameX(frame), oy = img.frameY(frame);
        for (int y = 0; y < img.frameHeight; y++) for (int x = 0; x < img.frameWidth; x++) img.set(ox + x, oy + y, 0);
        changed();
    }

    private void copyPrevFrame() {
        if (img == null || frame == 0) return;
        pushUndo();
        int sx = img.frameX(frame - 1), sy = img.frameY(frame - 1), ox = img.frameX(frame), oy = img.frameY(frame);
        for (int y = 0; y < img.frameHeight; y++)
            for (int x = 0; x < img.frameWidth; x++) img.set(ox + x, oy + y, img.get(sx + x, sy + y));
        changed();
    }

    private void stepFrame(int d) {
        if (img == null) return;
        int n = img.frameCount();
        frame = ((frame + d) % n + n) % n;
        refreshLabels();
    }

    private void recolor(java.util.function.IntUnaryOperator op) {
        if (img == null) return;
        pushUndo();
        for (int i = 0; i < img.px.length; i++) if ((img.px[i] >>> 24) != 0) img.px[i] = op.applyAsInt(img.px[i]);
        changed();
    }

    private static int shiftHue(int c, float deg) {
        float[] hsb = Ui.rgbToHsb((c >> 16) & 0xFF, (c >> 8) & 0xFF, c & 0xFF);
        float h = (hsb[0] + deg / 360f + 1f) % 1f;
        return (c & 0xFF000000) | (Ui.hsbToRgb(h, hsb[1], hsb[2]) & 0xFFFFFF);
    }

    private static int scale(int c, float f) {
        int r = Math.round(((c >> 16) & 0xFF) * f), g = Math.round(((c >> 8) & 0xFF) * f), b = Math.round((c & 0xFF) * f);
        return (c & 0xFF000000) | r << 16 | g << 8 | b;
    }

    private static int lighten(int c, float f) {
        int r = (c >> 16) & 0xFF, g = (c >> 8) & 0xFF, b = c & 0xFF;
        r += Math.round((255 - r) * f);
        g += Math.round((255 - g) * f);
        b += Math.round((255 - b) * f);
        return (c & 0xFF000000) | r << 16 | g << 8 | b;
    }

    // ------------------------------------------------------------ save / revert / close

    /** Asks for a second click within 3 seconds before throwing away unsaved work. */
    private boolean confirmed(String action) {
        if (!dirty) return true;
        long now = Util.getMeasuringTimeMs();
        if (action.equals(confirmAction) && now < confirmUntil) return true;
        confirmAction = action;
        confirmUntil = now + 3000;
        setStatus("Unsaved! " + action + " again to discard", Ui.WARN);
        return false;
    }

    private void save() {
        if (img == null || targets.isEmpty()) return;
        try {
            PackIO.Target t = PackIO.writableFolder(targets.get(targetIndex));
            Path file = PackIO.assetPath(t.root(), texId);
            img.writePng(file);
            PackIO.writeMcmeta(t.root(), texId, img.mcmeta);
            dirty = false;
            String msg = PackIO.apply(t.id());
            if (t.createdCopy())
                msg = "Zip copied to editable folder \"" + t.root().getFileName() + "\" and saved there.";
            targets = PackIO.writableTargets();
            targetIndex = Math.max(0, targets.indexOf(t.id()));
            refreshLabels();
            setStatus(msg, Ui.OK);
        } catch (Exception e) {
            TextureStudioClient.LOG.error("Save failed for {}", texId, e);
            setStatus("Save failed: " + e.getMessage(), Ui.WARN);
        }
    }

    private void revert() {
        if (img == null || !confirmed("Revert")) return;
        load(versionIndex);
        refreshLabels();
    }

    private void cycleVersion() {
        if (!confirmed("From")) return;
        rebuildVersions();
        if (versions.isEmpty()) return;
        load((versionIndex + 1) % versions.size());
        refreshLabels();
    }

    @Override
    public void close() {
        if (!confirmed("Close")) return;
        client.setScreen(parent);
    }

    @Override
    public void removed() { tex.close(); }

    // ------------------------------------------------------------ input

    @Override
    public boolean mouseClicked(Click click, boolean doubled) {
        if (super.mouseClicked(click, doubled)) return true;
        double mx = click.x(), my = click.y();
        int btn = click.button();
        setFocused(null);

        // colour picker parts
        if (inside(mx, my, rx, ry0, SV, SV)) { drag = Drag.SV; pickSV(mx, my); return true; }
        if (inside(mx, my, rx + SV + 4, ry0, 10, SV)) { drag = Drag.HUE; pickHue(my); return true; }
        if (inside(mx, my, rx + SV + 18, ry0, 10, SV)) { drag = Drag.ALPHA; pickAlpha(my); return true; }
        Integer swatch = swatchAt(mx, my);
        if (swatch != null) { setColor(swatch); return true; }

        if (img == null || !inside(mx, my, areaX, areaY, areaW, areaH)) return false;
        if (btn == GLFW.GLFW_MOUSE_BUTTON_MIDDLE) { drag = Drag.PAN; return true; }
        int[] p = pixelAt(mx, my);
        if (p == null) return true;
        Tool t = click.hasAlt() ? Tool.PICKER : tool;
        if (btn == GLFW.GLFW_MOUSE_BUTTON_RIGHT) t = Tool.ERASER;
        switch (t) {
            case PICKER -> {
                setColor(img.get(img.frameX(frame) + p[0], img.frameY(frame) + p[1]));
                if (tool == Tool.PICKER) setTool(Tool.PENCIL);
            }
            case FILL -> {
                pushUndo();
                fill(p[0], p[1], color());
                remember(color());
                changed();
            }
            default -> {
                pushUndo();
                paintColor = t == Tool.ERASER ? 0 : color();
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
            case ALPHA -> pickAlpha(my);
            case PAN -> { panX += (float) dx; panY += (float) dy; }
            case PAINT -> {
                if (img == null) break;
                int fx = (int) Math.floor((mx - canvasX()) / z()), fy = (int) Math.floor((my - canvasY()) / z());
                fx = Math.max(0, Math.min(img.frameWidth - 1, fx));
                fy = Math.max(0, Math.min(img.frameHeight - 1, fy));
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
        if (drag == Drag.PAINT && paintColor != 0) remember(paintColor);
        if (drag == Drag.SV || drag == Drag.HUE || drag == Drag.ALPHA) remember(color());
        drag = Drag.NONE;
        return super.mouseReleased(click);
    }

    @Override
    public boolean mouseScrolled(double mx, double my, double h, double v) {
        if (img != null && inside(mx, my, areaX, areaY, areaW, areaH) && v != 0) {
            float old = z();
            float nz = v > 0 ? (old < 1 ? old * 2 : old + Math.max(1, Math.round(old * 0.25f)))
                             : (old <= 1 ? old / 2 : Math.max(1, old - Math.max(1, Math.round(old * 0.2f))));
            nz = Math.max(0.125f, Math.min(64f, nz));
            // keep the pixel under the cursor in place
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
        if (getFocused() == hexField && input.key() != GLFW.GLFW_KEY_ESCAPE) return super.keyPressed(input);
        int k = input.key();
        if (input.hasCtrlOrCmd()) {
            if (k == GLFW.GLFW_KEY_Z && input.hasShift() || k == GLFW.GLFW_KEY_Y) { redo(); return true; }
            if (k == GLFW.GLFW_KEY_Z) { undo(); return true; }
            if (k == GLFW.GLFW_KEY_S) { save(); return true; }
        } else {
            switch (k) {
                case GLFW.GLFW_KEY_B, GLFW.GLFW_KEY_P -> { setTool(Tool.PENCIL); return true; }
                case GLFW.GLFW_KEY_E -> { setTool(Tool.ERASER); return true; }
                case GLFW.GLFW_KEY_G -> { setTool(Tool.FILL); return true; }
                case GLFW.GLFW_KEY_I -> { setTool(Tool.PICKER); return true; }
                case GLFW.GLFW_KEY_M -> { mirror = !mirror; refreshLabels(); return true; }
                case GLFW.GLFW_KEY_LEFT -> { stepFrame(-1); return true; }
                case GLFW.GLFW_KEY_RIGHT -> { stepFrame(1); return true; }
                case GLFW.GLFW_KEY_0 -> { zoom = -1; panX = panY = 0; return true; }
                default -> { }
            }
        }
        return super.keyPressed(input);
    }

    private static boolean inside(double mx, double my, int x, int y, int w, int h) {
        return mx >= x && my >= y && mx < x + w && my < y + h;
    }

    private void pickSV(double mx, double my) {
        sat = (float) Math.max(0, Math.min(1, (mx - rx) / (SV - 1)));
        val = (float) Math.max(0, Math.min(1, 1 - (my - ry0) / (SV - 1)));
        syncHex();
    }

    private void pickHue(double my) {
        hue = (float) Math.max(0, Math.min(359.9, (my - ry0) / SV * 360));
        syncHex();
    }

    private void pickAlpha(double my) {
        alpha = (int) Math.round(Math.max(0, Math.min(1, 1 - (my - ry0) / (SV - 1))) * 255);
        syncHex();
    }

    private int paletteY(int row) { return ry0 + SV + 32 + row * 13 + (row >= 2 ? 12 : 0); }

    private Integer swatchAt(double mx, double my) {
        for (int row = 0; row < 4; row++) {
            List<Integer> src = row < 2 ? RECENT : textureColors();
            for (int col = 0; col < 8; col++) {
                int i = (row % 2) * 8 + col;
                if (i >= src.size()) break;
                if (inside(mx, my, rx + col * 14, paletteY(row), 13, 12)) return src.get(i);
            }
        }
        return null;
    }

    // ------------------------------------------------------------ drawing

    @Override
    public void render(DrawContext ctx, int mouseX, int mouseY, float delta) {
        super.render(ctx, mouseX, mouseY, delta);
        String name = TexList.label(new PackIO.TexRef(texId, ""));
        String head = name + (img != null ? "  " + img.frameWidth + "x" + img.frameHeight : "") + (dirty ? "  *" : "");
        ctx.drawTextWithShadow(textRenderer, Ui.fit(textRenderer, head, width - 200), 6, 6, Ui.ACCENT);

        ctx.fill(areaX, areaY, areaX + areaW, areaY + areaH, 0xFF1A1A20);
        if (img != null) drawCanvas(ctx, mouseX, mouseY);
        drawPicker(ctx);
        if (img != null) drawPreview(ctx, mouseX, mouseY);

        String info = img == null ? "" :
                (img.frameCount() > 1 ? "Frame " + (frame + 1) + "/" + img.frameCount() + "   " : "") + "Zoom " + fmtZoom();
        int[] hp = pixelAt(mouseX, mouseY);
        if (hp != null) info += "   " + hp[0] + "," + hp[1] + " " + Ui.hex(img.get(img.frameX(frame) + hp[0], img.frameY(frame) + hp[1]));
        Ui.label(ctx, textRenderer, info, areaX + 2, height - 33, Ui.GRAY);
        if (!status.isEmpty()) {
            int room = width - 6 - (areaX + textRenderer.getWidth(info) + 12);
            String s = Ui.fit(textRenderer, status, Math.max(40, room));
            Ui.label(ctx, textRenderer, s, width - 8 - textRenderer.getWidth(s), height - 33, statusColor);
        }
    }

    private String fmtZoom() {
        float z = z();
        return z >= 1 ? Math.round(z) + "x" : "1/" + Math.round(1 / z);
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
        if (grid && z >= 6) {
            for (int x = 0; x <= img.frameWidth; x++) {
                int gx = cx + Math.round(x * z);
                if (gx >= vx0 && gx <= vx1) ctx.fill(gx, vy0, gx + 1, vy1, 0x30000000);
            }
            for (int y = 0; y <= img.frameHeight; y++) {
                int gy = cy + Math.round(y * z);
                if (gy >= vy0 && gy <= vy1) ctx.fill(vx0, gy, vx1, gy + 1, 0x30000000);
            }
        }
        if (mirror) {
            int mx = cx + cw / 2;
            ctx.fill(mx, vy0, mx + 1, vy1, 0xA0FF55FF);
        }
        int[] p = pixelAt(mouseX, mouseY);
        if (p != null) {
            int hx = cx + Math.round(p[0] * z), hy = cy + Math.round(p[1] * z);
            Ui.box(ctx, hx - 1, hy - 1, Math.max(2, Math.round(z)) + 2, Math.max(2, Math.round(z)) + 2, 0xFFFFFFFF);
        }
        ctx.disableScissor();
        Ui.box(ctx, areaX - 1, areaY - 1, areaW + 2, areaH + 2, 0xFF303038);
    }

    private void drawPicker(DrawContext ctx) {
        // saturation / value square, 2px cells
        int cell = 2;
        for (int y = 0; y < SV; y += cell)
            for (int x = 0; x < SV; x += cell) {
                float s = x / (float) (SV - 1), v = 1 - y / (float) (SV - 1);
                ctx.fill(rx + x, ry0 + y, rx + x + cell, ry0 + y + cell,
                        0xFF000000 | (Ui.hsbToRgb(hue / 360f, s, v) & 0xFFFFFF));
            }
        int sx = rx + Math.round(sat * (SV - 1)), sy = ry0 + Math.round((1 - val) * (SV - 1));
        Ui.box(ctx, sx - 2, sy - 2, 5, 5, val > 0.5f ? 0xFF000000 : 0xFFFFFFFF);
        // hue bar
        int hx = rx + SV + 4;
        for (int y = 0; y < SV; y += 2)
            ctx.fill(hx, ry0 + y, hx + 10, ry0 + y + 2, 0xFF000000 | (Ui.hsbToRgb(y / (float) SV, 1, 1) & 0xFFFFFF));
        int hy = ry0 + Math.round(hue / 360f * SV);
        ctx.fill(hx - 1, hy - 1, hx + 11, hy + 1, 0xFFFFFFFF);
        // alpha bar
        int ax = rx + SV + 18;
        Ui.checker(ctx, ax, ry0, 10, SV, 5);
        int rgb = color() & 0xFFFFFF;
        for (int y = 0; y < SV; y += 2) {
            int a = Math.round((1 - y / (float) (SV - 1)) * 255);
            ctx.fill(ax, ry0 + y, ax + 10, ry0 + y + 2, (a << 24) | rgb);
        }
        int ay = ry0 + Math.round((1 - alpha / 255f) * (SV - 1));
        ctx.fill(ax - 1, ay - 1, ax + 11, ay + 1, 0xFFFFFFFF);
        // current colour
        int cx = rx + 80, cy = ry0 + SV + 3;
        Ui.checker(ctx, cx, cy, 30, 16, 4);
        ctx.fill(cx, cy, cx + 30, cy + 16, color());
        Ui.box(ctx, cx - 1, cy - 1, 32, 18, 0xFFFFFFFF);
        // palettes
        Ui.label(ctx, textRenderer, "Recent", rx + 2, paletteY(0) - 10, Ui.GRAY);
        Ui.label(ctx, textRenderer, "In texture", rx + 2, paletteY(2) - 10, Ui.GRAY);
        for (int row = 0; row < 4; row++) {
            List<Integer> src = row < 2 ? RECENT : textureColors();
            for (int col = 0; col < 8; col++) {
                int i = (row % 2) * 8 + col;
                if (i >= src.size()) break;
                int x = rx + col * 14, y = paletteY(row);
                Ui.checker(ctx, x, y, 13, 12, 4);
                ctx.fill(x, y, x + 13, y + 12, src.get(i));
                if (src.get(i) == color()) Ui.box(ctx, x - 1, y - 1, 15, 14, 0xFFFFFFFF);
            }
        }
    }

    /** Live (animated) preview at 2x in the canvas corner, so it fits even on small windows. */
    private void drawPreview(DrawContext ctx, int mouseX, int mouseY) {
        int f = img.frameCount() > 1 ? (int) (Util.getMeasuringTimeMs() / 100 % img.frameCount()) : frame;
        float s = Math.min(2f, 40f / Math.max(img.frameWidth, img.frameHeight));
        int pw = Math.max(1, Math.round(img.frameWidth * s)), ph = Math.max(1, Math.round(img.frameHeight * s));
        int x = areaX + 3, y = areaY + 3;
        if (inside(mouseX, mouseY, x - 8, y - 8, pw + 16, ph + 16)) return; // out of the way while drawing there
        ctx.fill(x - 3, y - 3, x + pw + 3, y + ph + 3, 0xE0101014);
        Ui.preview(ctx, tex, img, x, y, pw, ph, f);
    }
}
