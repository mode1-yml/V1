package com.texturestudio.screen;

import com.texturestudio.DynTex;
import com.texturestudio.PackIO;
import com.texturestudio.TexImage;
import com.texturestudio.TextureStudioClient;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.gl.RenderPipelines;
import net.minecraft.client.gui.Click;
import net.minecraft.client.gui.DrawContext;
import net.minecraft.client.gui.screen.Screen;
import net.minecraft.client.gui.widget.ButtonWidget;
import net.minecraft.client.gui.widget.TextFieldWidget;
import net.minecraft.item.Item;
import net.minecraft.item.ItemStack;
import net.minecraft.item.Items;
import net.minecraft.registry.Registries;
import net.minecraft.resource.Resource;
import net.minecraft.resource.ResourcePack;
import net.minecraft.resource.ResourcePackProfile;
import net.minecraft.resource.ResourceType;
import net.minecraft.text.Text;
import net.minecraft.util.Identifier;
import net.minecraft.util.Util;

import java.nio.file.Files;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;

/**
 * The main screen: search an item, see its texture from every installed pack side by side,
 * then use one, edit it, or reset to normal.
 */
public class StudioScreen extends Screen {
    private static final Identifier ICON = Identifier.of(TextureStudioClient.MOD_ID, "icon.png");
    private static final int CELL = 20;
    /** Tile picture size; shrinks (36 -> 24) when there are many versions or little room. */
    private int tile = 36, slotW = 56, slotH = 54, tileScroll;

    /** One texture file of an item: the inventory icon, or what you see placed / in your hand. */
    private record Slot(String label, Identifier tex) {}

    private record Entry(Item item, ItemStack stack, List<Slot> slots, String name, String idPath) {}

    /**
     * One tile. packId + from say where the picture is read; label is what the player sees.
     * from differs from the slot's file only for a picture that was saved into the wrong file.
     */
    private record Version(String packId, Identifier from, String label, boolean inUse, TexImage img, DynTex tex) {
        Version withLabel(String l) { return new Version(packId, from, l, inUse, img, tex); }
        Version markInUse() { return new Version(packId, from, label, true, img, tex); }
    }

    /** Items whose look in the world comes from an entity texture instead of (or as well as) the icon. */
    private static final java.util.Map<String, String[]> WORLD_TEXTURES = java.util.Map.of(
            "end_crystal", new String[]{"Placed", "textures/entity/end_crystal/end_crystal.png"},
            "trident", new String[]{"In hand", "textures/entity/trident.png"},
            "shield", new String[]{"In hand", "textures/entity/shield_base_nopattern.png"},
            "chest", new String[]{"Placed", "textures/entity/chest/normal.png"},
            "trapped_chest", new String[]{"Placed", "textures/entity/chest/trapped.png"},
            "ender_chest", new String[]{"Placed", "textures/entity/chest/ender.png"},
            "conduit", new String[]{"Placed", "textures/entity/conduit/base.png"},
            "bell", new String[]{"Placed", "textures/entity/bell/bell_body.png"});

    private static List<Entry> allItems;

    private final Screen parent;
    private Item preselect;
    private final List<Entry> shown = new ArrayList<>();
    private final List<Version> versions = new ArrayList<>();
    private Entry selected;
    private int chosen = -1;
    private int slotIndex;
    /** Frame size of the default Minecraft picture for the open slot; other shapes don't fit it. */
    private int expectW, expectH;
    private String inUsePack = "";
    private int scroll;
    private String query = "";
    private boolean rescanAfterReload;
    private String status = "";
    private long statusUntil;
    private int statusColor = Ui.GRAY;

    private int gx, gy, gw, gh, px, pw;
    private ButtonWidget useButton, editButton, resetButton;

    public StudioScreen(Screen parent, Item preselect) {
        super(Text.literal("Texture Studio"));
        this.parent = parent;
        this.preselect = preselect;
    }

    // ------------------------------------------------------------ data

    /** The flat texture behind an item: item/&lt;name&gt;, else block/&lt;name&gt;. */
    public static Identifier textureFor(Identifier itemId) {
        var rm = MinecraftClient.getInstance().getResourceManager();
        for (String folder : new String[]{"textures/item/", "textures/block/"}) {
            Identifier id = itemId.withPath(folder + itemId.getPath() + ".png");
            if (rm.getResource(id).isPresent()) return id;
        }
        return null;
    }

    private static List<Entry> allItems() {
        if (allItems == null) {
            var rm = MinecraftClient.getInstance().getResourceManager();
            List<Entry> out = new ArrayList<>();
            for (Item item : Registries.ITEM) {
                if (item == Items.AIR) continue;
                Identifier id = Registries.ITEM.getId(item);
                List<Slot> slots = new ArrayList<>();
                Identifier icon = textureFor(id);
                if (icon != null) slots.add(new Slot(icon.getPath().startsWith("textures/block/") ? "Block" : "Icon", icon));
                String[] world = "minecraft".equals(id.getNamespace()) ? WORLD_TEXTURES.get(id.getPath()) : null;
                if (world != null && rm.getResource(id.withPath(world[1])).isPresent())
                    slots.add(new Slot(world[0], id.withPath(world[1])));
                if (slots.isEmpty()) continue;
                ItemStack stack = new ItemStack(item);
                out.add(new Entry(item, stack, List.copyOf(slots), stack.getName().getString(), id.getPath()));
            }
            allItems = out;
        }
        return allItems;
    }

    private Slot slot() { return selected.slots().get(Math.min(slotIndex, selected.slots().size() - 1)); }
    private Identifier tex() { return slot().tex(); }

    private void filter() {
        shown.clear();
        String q = query.toLowerCase(Locale.ROOT).trim().replace(' ', '_');
        String qSpaces = query.toLowerCase(Locale.ROOT).trim();
        for (Entry e : allItems())
            if (q.isEmpty() || e.idPath().contains(q) || e.name().toLowerCase(Locale.ROOT).contains(qSpaces)) shown.add(e);
        scroll = Math.max(0, Math.min(scroll, maxScroll()));
    }

    private void select(Entry e) {
        selected = e;
        slotIndex = 0;
        scanVersions();
    }

    /** Reads the open slot's texture from every installed pack (on or off), skipping exact duplicates. */
    private void scanVersions() {
        closeVersions();
        chosen = -1;
        tileScroll = 0;
        if (selected == null) return;
        Identifier tex = tex();
        inUsePack = client.getResourceManager().getResource(tex).map(Resource::getPackId).orElse("");
        expectW = expectH = 0;
        for (ResourcePackProfile p : PackIO.allProfiles())
            addVersion(p, tex, false);
        // A picture made for this slot but saved into the item's other file by mistake
        // (e.g. a placed-crystal picture saved as the crystal icon) is offered here too.
        for (Slot other : selected.slots()) {
            if (other.tex().equals(tex)) continue;
            for (ResourcePackProfile p : PackIO.allProfiles()) addVersion(p, other.tex(), true);
        }
        for (int i = 0; i < versions.size(); i++) if (versions.get(i).inUse()) chosen = i;
        if (chosen < 0 && !versions.isEmpty()) chosen = 0;
        refreshButtons();
    }

    private void addVersion(ResourcePackProfile p, Identifier from, boolean misplacedOnly) {
        try (ResourcePack pack = p.createResourcePack()) {
            if (pack.open(ResourceType.CLIENT_RESOURCES, from) == null) return;
            PackIO.TexData d = PackIO.readFrom(pack, from);
            TexImage img = TexImage.fromPng(d.png(), d.mcmeta());
            if (!misplacedOnly && ("vanilla".equals(p.getId()) || expectW == 0)) {
                expectW = img.frameWidth;
                expectH = img.frameHeight;
            }
            if (misplacedOnly && !fits(img)) return;
            boolean inUse = !misplacedOnly && p.getId().equals(inUsePack);
            String label = PackIO.EDITS_ID.equals(p.getId()) ? "Your edit" : PackIO.displayName(p.getId()).getString();
            if (misplacedOnly) label += " (" + slotLabelOf(from) + " file)";
            int dup = -1;
            for (int i = 0; i < versions.size(); i++) {
                TexImage o = versions.get(i).img();
                if (o.width == img.width && o.height == img.height && Arrays.equals(o.px, img.px)) dup = i;
            }
            if (dup >= 0) {
                // Same picture as a tile already listed: keep one tile. A copy sitting in the
                // edits pack is named after the pack it came from.
                Version v = versions.get(dup);
                if (PackIO.EDITS_ID.equals(v.packId()) && !misplacedOnly) v = v.withLabel(label);
                if (inUse) v = v.markInUse();
                versions.set(dup, v);
                return;
            }
            DynTex dt = new DynTex("version_" + versions.size());
            dt.update(img);
            versions.add(new Version(p.getId(), from, label, inUse, img, dt));
        } catch (Exception ex) {
            TextureStudioClient.LOG.warn("Could not read {} from {}", from, p.getId(), ex);
        }
    }

    private String slotLabelOf(Identifier tex) {
        for (Slot s : selected.slots()) if (s.tex().equals(tex)) return s.label().toLowerCase(Locale.ROOT);
        return "other";
    }

    /** Same frame shape as the default picture for this slot (any resolution). */
    private boolean fits(TexImage img) {
        return expectW == 0 || (long) img.frameWidth * expectH == (long) img.frameHeight * expectW;
    }

    private void closeVersions() {
        for (Version v : versions) v.tex().close();
        versions.clear();
    }

    private boolean hasEdit() {
        return selected != null && Files.exists(PackIO.assetPath(PackIO.editsRoot(), tex()));
    }

    // ------------------------------------------------------------ actions

    private void useChosen() {
        if (selected == null || chosen < 0) return;
        Version v = versions.get(chosen);
        if (v.inUse()) return;
        if (!fits(v.img())) {
            setStatus("That picture is " + v.img().frameWidth + "x" + v.img().frameHeight + ", it doesn't fit the "
                    + slot().label().toLowerCase(Locale.ROOT) + " (" + expectW + "x" + expectH + " shape)", Ui.WARN);
            return;
        }
        try {
            PackIO.TexData d = PackIO.read(v.packId(), v.from());
            PackIO.ensureEditsPack();
            PackIO.writeTexture(PackIO.editsRoot(), tex(), d.png(), d.mcmeta());
            String msg = "Now using: " + v.label();
            if (!v.from().equals(tex()) && PackIO.EDITS_ID.equals(v.packId())) {
                // It was your picture saved into the wrong file: move it, so that file is fixed too.
                Files.deleteIfExists(PackIO.assetPath(PackIO.editsRoot(), v.from()));
                PackIO.writeMcmeta(PackIO.editsRoot(), v.from(), null);
                msg = "Moved your picture to " + slot().label().toLowerCase(Locale.ROOT) + "; the "
                        + slotLabelOf(v.from()) + " is back to normal";
            }
            PackIO.apply(PackIO.EDITS_ID);
            rescanAfterReload = true;
            setStatus(msg, Ui.OK);
        } catch (Exception e) {
            TextureStudioClient.LOG.error("Could not apply texture", e);
            setStatus("Couldn't apply it: " + e.getMessage(), Ui.WARN);
        }
    }

    private void resetToNormal() {
        if (!hasEdit()) return;
        try {
            Files.deleteIfExists(PackIO.assetPath(PackIO.editsRoot(), tex()));
            PackIO.writeMcmeta(PackIO.editsRoot(), tex(), null);
            PackIO.apply(PackIO.EDITS_ID);
            rescanAfterReload = true;
            setStatus(selected.name() + " is back to normal", Ui.OK);
        } catch (Exception e) {
            setStatus("Couldn't reset: " + e.getMessage(), Ui.WARN);
        }
    }

    private void editChosen() {
        if (selected == null || chosen < 0) return;
        Version v = versions.get(chosen);
        client.setScreen(new EditorScreen(this, tex(), v.packId(), v.from(),
                selected.name() + (selected.slots().size() > 1 ? " (" + slot().label().toLowerCase(Locale.ROOT) + ")" : ""),
                v.label()));
    }

    /** Called by the editor after it saved, so the tiles show the new picture. */
    void afterSave(String message) {
        rescanAfterReload = true;
        setStatus(message, Ui.OK);
    }

    private void setStatus(String s, int c) { status = s; statusColor = c; statusUntil = Util.getMeasuringTimeMs() + 5000; }

    private void refreshButtons() {
        if (useButton == null) return;
        boolean has = chosen >= 0 && chosen < versions.size();
        useButton.active = has && !versions.get(chosen).inUse() && fits(versions.get(chosen).img());
        editButton.active = has;
        resetButton.active = hasEdit();
    }

    // ------------------------------------------------------------ layout

    @Override
    protected void init() {
        PackIO.rescan();
        gx = 8;
        gy = 42;
        gw = Math.max(CELL * 6, (int) (width * 0.5f) - 12) / CELL * CELL;
        gh = Math.max(CELL * 3, (height - 30 - gy)) / CELL * CELL;
        px = gx + gw + 12;
        pw = width - 8 - px;

        TextFieldWidget search = new TextFieldWidget(textRenderer, gx, 22, gw, 16, Text.literal("Search"));
        search.setPlaceholder(Text.literal("Search an item... (e.g. sword, apple)"));
        search.setText(query);
        search.setChangedListener(s -> { query = s; scroll = 0; filter(); });
        addDrawableChild(search);
        setInitialFocus(search);

        int bw = Math.max(40, (pw - 8) / 3);
        int by = height - 52;
        useButton = addDrawableChild(ButtonWidget.builder(Text.literal("Use it"), b -> useChosen())
                .dimensions(px, by, bw, 20).build());
        editButton = addDrawableChild(ButtonWidget.builder(Text.literal("Edit"), b -> editChosen())
                .dimensions(px + bw + 4, by, bw, 20).build());
        resetButton = addDrawableChild(ButtonWidget.builder(Text.literal("Reset"), b -> resetToNormal())
                .dimensions(px + 2 * (bw + 4), by, bw, 20).build());

        useButton.setTooltip(net.minecraft.client.gui.tooltip.Tooltip.of(Text.literal("Use the picked texture in your game")));
        resetButton.setTooltip(net.minecraft.client.gui.tooltip.Tooltip.of(Text.literal("Go back to how your packs show it")));
        int sy = height - 24, half = (gw - 4) / 2;
        addDrawableChild(ButtonWidget.builder(Text.literal("All textures..."), b -> client.setScreen(new BrowserScreen(this)))
                .dimensions(gx, sy, half, 20).build())
                .setTooltip(net.minecraft.client.gui.tooltip.Tooltip.of(Text.literal("Every texture: blocks, mobs, GUI, particles...")));
        addDrawableChild(ButtonWidget.builder(Text.literal("Copy packs..."), b -> client.setScreen(new CopyScreen(this)))
                .dimensions(gx + half + 4, sy, half, 20).build())
                .setTooltip(net.minecraft.client.gui.tooltip.Tooltip.of(Text.literal("Copy many textures from one pack into another")));
        addDrawableChild(ButtonWidget.builder(Text.literal("Done"), b -> close())
                .dimensions(px, sy, pw, 20).build());

        filter();
        if (preselect != null) {
            for (int i = 0; i < shown.size(); i++)
                if (shown.get(i).item() == preselect) {
                    select(shown.get(i));
                    scroll = Math.max(0, Math.min(maxScroll(), i / cols() - 1));
                }
            if (selected == null) setStatus("That item has no simple texture; try \"All textures...\"", Ui.WARN);
            preselect = null;
        } else if (selected != null) {
            scanVersions(); // textures may have changed while another screen was open
        }
        refreshButtons();
    }

    private int cols() { return gw / CELL; }
    private int rows() { return gh / CELL; }
    private int maxScroll() { return Math.max(0, (shown.size() + cols() - 1) / cols() - rows()); }

    @Override
    public void tick() {
        if (rescanAfterReload && client.getOverlay() == null) {
            rescanAfterReload = false;
            scanVersions();
        }
    }

    // ------------------------------------------------------------ input

    private Entry entryAt(double mx, double my) {
        if (mx < gx || my < gy || mx >= gx + gw || my >= gy + gh) return null;
        int i = (scroll + (int) ((my - gy) / CELL)) * cols() + (int) ((mx - gx) / CELL);
        return i >= 0 && i < shown.size() ? shown.get(i) : null;
    }

    private int tileCols() { return Math.max(1, pw / slotW); }

    private int tileAreaBottom() { return height - 72; }

    private int visibleTileRows() { return Math.max(1, (tileAreaBottom() - tilesTop()) / slotH); }

    private int maxTileScroll() {
        return Math.max(0, (versions.size() + tileCols() - 1) / tileCols() - visibleTileRows());
    }

    /** Picks the biggest tile size at which every version fits; scrolling covers the rest. */
    private void layoutTiles() {
        int avail = tileAreaBottom() - tilesTop();
        for (int t = 36; t >= 24; t -= 4) {
            tile = t;
            slotW = Math.max(48, t + 20);
            slotH = t + 18;
            int cols = Math.max(1, pw / slotW), rows = Math.max(1, avail / slotH);
            if (cols * rows >= versions.size()) break;
        }
        tileScroll = Math.max(0, Math.min(tileScroll, maxTileScroll()));
    }

    private boolean hasTabs() { return selected != null && selected.slots().size() > 1; }

    private int tilesTop() { return gy + (hasTabs() ? 30 : 14); }

    /** Tab i as {x, y, w, h}: "Icon" / "Placed" / "In hand" switches between an item's texture files. */
    private int[] tabRect(int i) {
        int x = px;
        for (int k = 0; k < i; k++) x += textRenderer.getWidth(selected.slots().get(k).label()) + 14;
        return new int[]{x, gy + 13, textRenderer.getWidth(selected.slots().get(i).label()) + 10, 13};
    }

    private int tabAt(double mx, double my) {
        if (!hasTabs()) return -1;
        for (int i = 0; i < selected.slots().size(); i++) {
            int[] t = tabRect(i);
            if (mx >= t[0] && my >= t[1] && mx < t[0] + t[2] && my < t[1] + t[3]) return i;
        }
        return -1;
    }

    private int tileAt(double mx, double my) {
        if (selected == null) return -1;
        layoutTiles();
        int ty = tilesTop();
        for (int i = 0; i < versions.size(); i++) {
            int row = i / tileCols() - tileScroll;
            if (row < 0 || row >= visibleTileRows()) continue;
            int x = px + (i % tileCols()) * slotW, y = ty + row * slotH;
            if (mx >= x && my >= y && mx < x + slotW - 2 && my < y + slotH - 2) return i;
        }
        return -1;
    }

    @Override
    public boolean mouseClicked(Click click, boolean doubled) {
        if (super.mouseClicked(click, doubled)) return true;
        Entry e = entryAt(click.x(), click.y());
        if (e != null) {
            if (e != selected) select(e);
            return true;
        }
        int tab = tabAt(click.x(), click.y());
        if (tab >= 0) {
            if (tab != slotIndex) {
                slotIndex = tab;
                scanVersions();
            }
            return true;
        }
        int t = tileAt(click.x(), click.y());
        if (t >= 0) {
            chosen = t;
            refreshButtons();
            if (doubled) useChosen();
            return true;
        }
        return false;
    }

    @Override
    public boolean mouseScrolled(double mx, double my, double h, double v) {
        if (mx >= gx && mx < gx + gw && my >= gy && my < gy + gh) {
            scroll = Math.max(0, Math.min(maxScroll(), scroll - (int) Math.signum(v) * 2));
            return true;
        }
        if (selected != null && mx >= px && my >= tilesTop() && my < tileAreaBottom()) {
            layoutTiles();
            tileScroll = Math.max(0, Math.min(maxTileScroll(), tileScroll - (int) Math.signum(v)));
            return true;
        }
        return super.mouseScrolled(mx, my, h, v);
    }

    // ------------------------------------------------------------ drawing

    @Override
    public void render(DrawContext ctx, int mouseX, int mouseY, float delta) {
        super.render(ctx, mouseX, mouseY, delta);
        ctx.drawTexture(RenderPipelines.GUI_TEXTURED, ICON, gx, 3, 0, 0, 16, 16, 16, 16);
        ctx.drawTextWithShadow(textRenderer, title, gx + 20, 7, Ui.ACCENT);

        // item grid
        ctx.fill(gx - 2, gy - 2, gx + gw + 2, gy + gh + 2, Ui.PANEL);
        Entry hover = entryAt(mouseX, mouseY);
        int first = scroll * cols();
        for (int i = first; i < shown.size() && i < first + cols() * rows(); i++) {
            int x = gx + ((i - first) % cols()) * CELL, y = gy + ((i - first) / cols()) * CELL;
            Entry e = shown.get(i);
            if (e == selected) ctx.fill(x, y, x + CELL, y + CELL, Ui.ROW_SELECTED);
            else if (e == hover) ctx.fill(x, y, x + CELL, y + CELL, Ui.ROW_HOVER);
            ctx.drawItem(e.stack(), x + 2, y + 2);
        }
        if (maxScroll() > 0) {
            int barH = Math.max(10, gh * rows() / Math.max(rows(), (shown.size() + cols() - 1) / cols()));
            int barY = gy + (gh - barH) * scroll / maxScroll();
            ctx.fill(gx + gw, barY, gx + gw + 2, barY + barH, 0xFF808088);
        }
        if (shown.isEmpty())
            ctx.drawCenteredTextWithShadow(textRenderer, "No items match", gx + gw / 2, gy + gh / 2 - 4, Ui.DIM);

        // right panel
        ctx.fill(px - 4, gy - 2, width - 4, height - 56, Ui.PANEL);
        if (selected == null) {
            int y = gy + 10;
            if (Util.getMeasuringTimeMs() < statusUntil) {
                ctx.drawTextWithShadow(textRenderer, Ui.fit(textRenderer, status, pw - 4), px, height - 68, statusColor);
            }
            for (String line : new String[]{"1. Search and click an item", "2. Pick the texture you like",
                    "3. \"Use it\", or \"Edit\" it"}) {
                ctx.drawTextWithShadow(textRenderer, Ui.fit(textRenderer, line, pw - 4), px, y, Ui.GRAY);
                y += 14;
            }
        } else {
            ctx.drawTextWithShadow(textRenderer, Ui.fit(textRenderer, selected.name(), pw - 4), px, gy + 2, Ui.WHITE);
            if (hasTabs()) {
                for (int i = 0; i < selected.slots().size(); i++) {
                    int[] t = tabRect(i);
                    boolean on = i == slotIndex, hov = tabAt(mouseX, mouseY) == i;
                    ctx.fill(t[0], t[1], t[0] + t[2], t[1] + t[3], on ? 0xFF2A6F86 : hov ? 0xFF3A3A48 : 0xFF26262E);
                    Ui.box(ctx, t[0], t[1], t[2], t[3], on ? Ui.ACCENT : 0xFF50505C);
                    ctx.drawText(textRenderer, selected.slots().get(i).label(), t[0] + 5, t[1] + 3, on ? Ui.WHITE : Ui.GRAY, false);
                }
            }
            long now = Util.getMeasuringTimeMs();
            int ty = tilesTop();
            int hoverTile = tileAt(mouseX, mouseY);
            layoutTiles();
            for (int i = 0; i < versions.size(); i++) {
                Version v = versions.get(i);
                int row = i / tileCols() - tileScroll;
                if (row < 0 || row >= visibleTileRows()) continue;
                int sx = px + (i % tileCols()) * slotW, y = ty + row * slotH;
                int x = sx + (slotW - 2 - (tile + 4)) / 2;
                boolean inUse = v.inUse();
                int frame = v.img().frameCount() > 1 ? (int) (now / 100 % v.img().frameCount()) : 0;
                ctx.fill(x, y, x + tile + 4, y + tile + 4, 0xFF202028);
                Ui.preview(ctx, v.tex(), v.img(), x + 2, y + 2, tile, tile, frame);
                if (i == chosen) Ui.box(ctx, x - 1, y - 1, tile + 6, tile + 6, Ui.ACCENT);
                else if (i == hoverTile) Ui.box(ctx, x - 1, y - 1, tile + 6, tile + 6, 0xFFFFFFFF);
                if (inUse) {
                    ctx.fill(x + tile - 6, y + 1, x + tile + 3, y + 10, 0xFF22AA44);
                    ctx.drawText(textRenderer, "\u2714", x + tile - 5, y + 2, 0xFFFFFFFF, false);
                }
                String name = Ui.fit(textRenderer, shortName(v.label()), slotW - 2);
                ctx.drawText(textRenderer, name, sx + (slotW - 2 - textRenderer.getWidth(name)) / 2, y + tile + 6,
                        inUse ? Ui.OK : Ui.GRAY, false);
            }
            if (maxTileScroll() > 0) {
                int hidden = versions.size() - Math.min(versions.size(), (tileScroll + visibleTileRows()) * tileCols());
                String more = tileScroll < maxTileScroll() ? "+" + hidden + " more (scroll)" : "scroll up for more";
                ctx.drawText(textRenderer, more, width - 8 - textRenderer.getWidth(more), tileAreaBottom() - 1, Ui.ACCENT, false);
            }
            if (versions.isEmpty())
                ctx.drawTextWithShadow(textRenderer, "No pack has this texture", px, ty, Ui.DIM);
            if (Util.getMeasuringTimeMs() < statusUntil) {
                ctx.drawTextWithShadow(textRenderer, Ui.fit(textRenderer, status, pw - 4), px, height - 68, statusColor);
            } else if (chosen >= 0 && chosen < versions.size()) {
                Version v = versions.get(chosen);
                String info = v.label() + (v.inUse() ? "  (in use)" : "")
                        + (v.img().frameCount() > 1 ? "  • animated" : "");
                ctx.drawTextWithShadow(textRenderer, Ui.fit(textRenderer, info, pw - 4), px, height - 68,
                        v.inUse() ? Ui.OK : Ui.WHITE);
            }
        }
        if (hover != null) ctx.drawTooltip(textRenderer, Text.literal(hover.name()), mouseX, mouseY);
        int ht = tileAt(mouseX, mouseY);
        if (selected != null && ht >= 0 && ht < versions.size())
            ctx.drawTooltip(textRenderer, Text.literal(versions.get(ht).label()
                    + (versions.get(ht).inUse() ? " (in use)" : "")), mouseX, mouseY);
    }

    /** "ClearEdge_PvP_1.21.11_Fixed.zip" -> "ClearEdge", "Programmer Art" stays. */
    private static String shortName(String pack) {
        String s = pack;
        if (s.toLowerCase(Locale.ROOT).endsWith(".zip")) s = s.substring(0, s.length() - 4);
        int cut = s.indexOf('_');
        if (cut >= 3) s = s.substring(0, cut);
        return s;
    }

    @Override
    public void removed() { closeVersions(); }

    @Override
    public void close() { client.setScreen(parent); }
}
