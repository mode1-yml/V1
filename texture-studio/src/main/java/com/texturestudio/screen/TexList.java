package com.texturestudio.screen;

import com.texturestudio.PackIO.TexRef;
import net.minecraft.client.font.TextRenderer;
import net.minecraft.client.gui.DrawContext;
import net.minecraft.util.Identifier;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/** A scrolling list of textures with a search filter; single-select or checkbox mode. */
public final class TexList {
    public static final int ROW = 11;

    private final boolean checkboxes;
    private final boolean showPack;
    private List<TexRef> all = List.of();
    private final List<TexRef> shown = new ArrayList<>();
    public final Set<Identifier> checked = new LinkedHashSet<>();
    private TexRef selected;
    private int scroll;
    private String query = "";
    private String category = "";

    public int x, y, w, h;

    public TexList(boolean checkboxes, boolean showPack) {
        this.checkboxes = checkboxes;
        this.showPack = showPack;
    }

    public void setBounds(int x, int y, int w, int h) {
        this.x = x; this.y = y; this.w = w; this.h = h;
        clampScroll();
    }

    public void setItems(List<TexRef> items) {
        all = items;
        checked.retainAll(items.stream().map(TexRef::id).toList());
        refilter();
    }

    public void setQuery(String q) { query = q.toLowerCase(Locale.ROOT).trim(); refilter(); }

    /** Path prefix after "textures/" (e.g. "item/"); empty shows everything. */
    public void setCategory(String c) { category = c; refilter(); }

    private void refilter() {
        shown.clear();
        for (TexRef r : all) {
            String path = r.id().getPath();
            if (!category.isEmpty()) {
                if (category.equals("other")) {
                    if (path.startsWith("textures/item/") || path.startsWith("textures/block/")
                            || path.startsWith("textures/entity/") || path.startsWith("textures/gui/")
                            || path.startsWith("textures/particle/")) continue;
                } else if (!path.startsWith("textures/" + category)) continue;
            }
            if (!query.isEmpty() && !label(r).toLowerCase(Locale.ROOT).contains(query)
                    && !r.id().toString().contains(query)) continue;
            shown.add(r);
        }
        if (selected != null && !shown.contains(selected)) selected = null;
        clampScroll();
    }

    public static String label(TexRef r) {
        String p = r.id().getPath();
        if (p.startsWith("textures/")) p = p.substring(9);
        if (p.endsWith(".png")) p = p.substring(0, p.length() - 4);
        return "minecraft".equals(r.id().getNamespace()) ? p : r.id().getNamespace() + ":" + p;
    }

    public List<TexRef> shown() { return shown; }
    public TexRef selected() { return selected; }
    public void select(TexRef r) { selected = r; }

    public List<TexRef> checkedRefs() {
        List<TexRef> out = new ArrayList<>();
        for (TexRef r : all) if (checked.contains(r.id())) out.add(r);
        return out;
    }

    public void checkAllShown(boolean on) {
        for (TexRef r : shown) {
            if (on) checked.add(r.id()); else checked.remove(r.id());
        }
    }

    private int visibleRows() { return Math.max(1, h / ROW); }

    private void clampScroll() {
        scroll = Math.max(0, Math.min(scroll, shown.size() - visibleRows()));
    }

    public boolean contains(double mx, double my) { return mx >= x && mx < x + w && my >= y && my < y + h; }

    public TexRef rowAt(double mx, double my) {
        if (!contains(mx, my)) return null;
        int i = scroll + (int) ((my - y) / ROW);
        return i >= 0 && i < shown.size() ? shown.get(i) : null;
    }

    /** Returns the clicked row, toggling its checkbox in checkbox mode. */
    public TexRef click(double mx, double my) {
        TexRef r = rowAt(mx, my);
        if (r == null) return null;
        selected = r;
        if (checkboxes) {
            if (!checked.remove(r.id())) checked.add(r.id());
        }
        return r;
    }

    public boolean scroll(double mx, double my, double amount) {
        if (!contains(mx, my)) return false;
        scroll -= (int) Math.signum(amount) * 3;
        clampScroll();
        return true;
    }

    public void render(DrawContext ctx, TextRenderer tr, int mouseX, int mouseY) {
        ctx.fill(x, y, x + w, y + h, Ui.PANEL);
        Ui.box(ctx, x - 1, y - 1, w + 2, h + 2, 0xFF303038);
        ctx.enableScissor(x, y, x + w, y + h);
        int rows = visibleRows();
        TexRef hover = rowAt(mouseX, mouseY);
        for (int i = 0; i < rows + 1 && scroll + i < shown.size(); i++) {
            TexRef r = shown.get(scroll + i);
            int ry = y + i * ROW;
            if (r.equals(selected)) ctx.fill(x, ry, x + w - 4, ry + ROW, Ui.ROW_SELECTED);
            else if (r.equals(hover)) ctx.fill(x, ry, x + w - 4, ry + ROW, Ui.ROW_HOVER);
            int tx = x + 3;
            if (checkboxes) {
                boolean on = checked.contains(r.id());
                Ui.box(ctx, tx, ry + 2, 7, 7, on ? Ui.ACCENT : Ui.GRAY);
                if (on) ctx.fill(tx + 2, ry + 4, tx + 5, ry + 7, Ui.ACCENT);
                tx += 11;
            }
            String packText = "";
            int packW = 0;
            if (showPack) {
                packText = Ui.fit(tr, r.packId().replace("file/", ""), w / 3);
                packW = tr.getWidth(packText) + 6;
                ctx.drawText(tr, packText, x + w - 6 - tr.getWidth(packText), ry + 2, Ui.DIM, false);
            }
            ctx.drawText(tr, Ui.fit(tr, label(r), x + w - 8 - packW - tx), tx, ry + 2, Ui.WHITE, false);
        }
        ctx.disableScissor();
        // scrollbar
        if (shown.size() > rows) {
            int barH = Math.max(10, h * rows / shown.size());
            int barY = y + (h - barH) * scroll / Math.max(1, shown.size() - rows);
            ctx.fill(x + w - 3, barY, x + w - 1, barY + barH, 0xFF808088);
        }
        if (shown.isEmpty()) ctx.drawCenteredTextWithShadow(tr, "Nothing found", x + w / 2, y + h / 2 - 4, Ui.DIM);
    }
}
