package com.texturestudio.screen;

import com.texturestudio.DynTex;
import com.texturestudio.PackIO;
import com.texturestudio.PackIO.TexRef;
import com.texturestudio.TexImage;
import com.texturestudio.TextureStudioClient;
import net.minecraft.client.gui.Click;
import net.minecraft.client.gui.DrawContext;
import net.minecraft.client.gui.screen.Screen;
import net.minecraft.client.gui.widget.ButtonWidget;
import net.minecraft.client.gui.widget.TextFieldWidget;
import net.minecraft.resource.ResourcePack;
import net.minecraft.resource.ResourcePackProfile;
import net.minecraft.text.Text;
import net.minecraft.util.Util;

import java.util.ArrayList;
import java.util.List;

/** Copies selected textures (with their animation files) from one pack into another. */
public class CopyScreen extends Screen {
    private final Screen parent;
    private final TexList list = new TexList(true, false);
    private final DynTex previewTex = new DynTex("copy_preview");
    private List<String> sources = new ArrayList<>();
    private List<String> targets = new ArrayList<>();
    private int sourceIndex, targetIndex, categoryIndex;
    private String query = "";
    private TexRef previewRef;
    private TexImage previewImg;
    private String status = "";
    private int statusColor = Ui.GRAY;
    private ButtonWidget sourceButton, targetButton, copyButton;

    public CopyScreen(Screen parent) {
        super(Text.literal("Texture Studio - Copy between packs"));
        this.parent = parent;
    }

    @Override
    protected void init() {
        boolean first = sources.isEmpty();
        String keepSource = first ? null : source();
        String keepTarget = first ? null : target();
        sources = new ArrayList<>();
        for (ResourcePackProfile p : PackIO.allProfiles()) sources.add(p.getId());
        targets = PackIO.writableTargets();
        sourceIndex = Math.max(0, keepSource == null ? 0 : sources.indexOf(keepSource));
        targetIndex = Math.max(0, keepTarget == null ? 0 : targets.indexOf(keepTarget));
        if (keepTarget == null && targets.size() > 1 && targets.get(targetIndex).equals(source()))
            targetIndex = 1; // don't start with From and To on the same pack
        if (first) reloadList();
        else if (previewImg != null) previewTex.update(previewImg);

        int left = 8, top = 24, right = width - 8;
        int panelW = Math.min(150, width / 3);
        int listW = right - left - panelW - 8;
        int half = listW / 2 - 2;

        sourceButton = addDrawableChild(ButtonWidget.builder(Text.empty(), b -> {
            sourceIndex = (sourceIndex + 1) % sources.size();
            reloadList();
            refreshLabels();
        }).dimensions(left, top, half, 18).build());
        targetButton = addDrawableChild(ButtonWidget.builder(Text.empty(), b -> {
            targetIndex = (targetIndex + 1) % targets.size();
            refreshLabels();
        }).dimensions(left + half + 4, top, half, 18).build());

        TextFieldWidget search = new TextFieldWidget(textRenderer, left, top + 22, listW - 108, 16, Text.literal("Search"));
        search.setPlaceholder(Text.literal("Search..."));
        search.setText(query);
        search.setChangedListener(s -> { query = s; list.setQuery(s); });
        addDrawableChild(search);
        addDrawableChild(ButtonWidget.builder(Text.literal(BrowserScreen.CATEGORY_NAMES[categoryIndex]), b -> {
            categoryIndex = (categoryIndex + 1) % BrowserScreen.CATEGORIES.length;
            b.setMessage(Text.literal(BrowserScreen.CATEGORY_NAMES[categoryIndex]));
            list.setCategory(BrowserScreen.CATEGORIES[categoryIndex]);
        }).dimensions(left + listW - 104, top + 21, 56, 18).build());
        addDrawableChild(ButtonWidget.builder(Text.literal("All"), b -> list.checkAllShown(true))
                .dimensions(left + listW - 46, top + 21, 22, 18).build());
        addDrawableChild(ButtonWidget.builder(Text.literal("x"), b -> list.checkAllShown(false))
                .dimensions(left + listW - 22, top + 21, 22, 18).build());
        list.setCategory(BrowserScreen.CATEGORIES[categoryIndex]);
        list.setBounds(left, top + 44, listW, height - top - 44 - 20);

        int px = right - panelW;
        copyButton = addDrawableChild(ButtonWidget.builder(Text.literal("Copy"), b -> copy())
                .dimensions(px, height - 64, panelW, 20).build());
        addDrawableChild(ButtonWidget.builder(Text.literal("Back"), b -> close())
                .dimensions(px, height - 41, panelW, 20).build());
        refreshLabels();
    }

    private String source() { return sources.get(sourceIndex); }
    private String target() { return targets.get(targetIndex); }

    private void refreshLabels() {
        int half = sourceButton.getWidth() - 8;
        sourceButton.setMessage(Text.literal(Ui.fit(textRenderer, "From: " + PackIO.displayName(source()).getString(), half)));
        targetButton.setMessage(Text.literal(Ui.fit(textRenderer, "To: " + PackIO.targetLabel(target()), half)));
    }

    private void reloadList() {
        list.checked.clear();
        list.setItems(PackIO.listTextures(source(), "textures"));
        previewRef = null;
        previewImg = null;
    }

    private void copy() {
        List<TexRef> picked = list.checkedRefs();
        if (picked.isEmpty()) {
            setStatus("Tick the textures you want to copy first.", Ui.WARN);
            return;
        }
        if (source().equals(target())) {
            setStatus("Source and target are the same pack.", Ui.WARN);
            return;
        }
        ResourcePackProfile profile = PackIO.profile(source());
        if (profile == null) {
            setStatus("Source pack is gone, pick it again.", Ui.WARN);
            return;
        }
        int done = 0, failed = 0;
        try (ResourcePack src = profile.createResourcePack()) {
            PackIO.Target t = PackIO.writableFolder(target());
            for (TexRef r : picked) {
                try {
                    PackIO.TexData d = PackIO.readFrom(src, r.id());
                    PackIO.writeTexture(t.root(), r.id(), d.png(), d.mcmeta());
                    done++;
                } catch (Exception e) {
                    failed++;
                    TextureStudioClient.LOG.warn("Could not copy {}", r.id(), e);
                }
            }
            String msg = PackIO.apply(t.id());
            targets = PackIO.writableTargets();
            targetIndex = Math.max(0, targets.indexOf(t.id()));
            refreshLabels();
            String head = "Copied " + done + " texture" + (done == 1 ? "" : "s") + (failed > 0 ? " (" + failed + " failed)" : "");
            if (t.createdCopy()) head += " into new folder \"" + t.root().getFileName() + "\"";
            setStatus(head + ". " + msg, failed > 0 ? Ui.WARN : Ui.OK);
        } catch (Exception e) {
            TextureStudioClient.LOG.error("Copy failed", e);
            setStatus("Copy failed: " + e.getMessage(), Ui.WARN);
        }
    }

    private void setStatus(String s, int c) { status = s; statusColor = c; }

    @Override
    public boolean mouseClicked(Click click, boolean doubled) {
        if (super.mouseClicked(click, doubled)) return true;
        TexRef r = list.click(click.x(), click.y());
        if (r != null && !r.equals(previewRef)) {
            previewRef = r;
            try {
                PackIO.TexData d = PackIO.read(source(), r.id());
                previewImg = TexImage.fromPng(d.png(), d.mcmeta());
                previewTex.update(previewImg);
            } catch (Exception e) {
                previewImg = null;
            }
        }
        return r != null;
    }

    @Override
    public boolean mouseScrolled(double mx, double my, double h, double v) {
        return list.scroll(mx, my, v) || super.mouseScrolled(mx, my, h, v);
    }

    @Override
    public void render(DrawContext ctx, int mouseX, int mouseY, float delta) {
        super.render(ctx, mouseX, mouseY, delta);
        ctx.drawTextWithShadow(textRenderer, title, 8, 8, Ui.ACCENT);
        list.render(ctx, textRenderer, mouseX, mouseY);
        int n = list.checked.size();
        copyButton.setMessage(Text.literal(n == 0 ? "Copy" : "Copy " + n + " selected"));
        copyButton.active = n > 0;

        int panelW = Math.min(150, width / 3), px = width - 8 - panelW, py = 24;
        int boxH = Math.max(40, height - 64 - py - 30);
        ctx.fill(px, py, px + panelW, py + boxH, Ui.PANEL);
        if (previewImg != null) {
            int f = previewImg.frameCount() > 1 ? (int) (Util.getMeasuringTimeMs() / 100 % previewImg.frameCount()) : 0;
            Ui.preview(ctx, previewTex, previewImg, px + 4, py + 4, panelW - 8, boxH - 8, f);
            Ui.label(ctx, textRenderer, Ui.fit(textRenderer, TexList.label(previewRef), panelW - 4), px + 2, py + boxH + 4, Ui.GRAY);
        } else {
            ctx.drawCenteredTextWithShadow(textRenderer, "Tick textures to copy", px + panelW / 2, py + boxH / 2 - 4, Ui.DIM);
        }
        Ui.label(ctx, textRenderer, Ui.fit(textRenderer, list.shown().size() + " shown, " + n + " ticked", panelW - 4),
                px + 2, py + boxH + 16, Ui.GRAY);
        if (!status.isEmpty())
            Ui.label(ctx, textRenderer, Ui.fit(textRenderer, status, width - 20), 10, height - 12, statusColor);
    }

    @Override
    public void removed() { previewTex.close(); }

    @Override
    public void close() { client.setScreen(parent); }
}
