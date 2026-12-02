package com.texturestudio.screen;

import com.texturestudio.DynTex;
import com.texturestudio.PackIO;
import com.texturestudio.PackIO.TexRef;
import com.texturestudio.TexImage;
import net.minecraft.client.gui.Click;
import net.minecraft.client.gui.DrawContext;
import net.minecraft.client.gui.screen.Screen;
import net.minecraft.client.gui.widget.ButtonWidget;
import net.minecraft.client.gui.widget.TextFieldWidget;
import net.minecraft.resource.ResourcePackProfile;
import net.minecraft.text.Text;

import java.util.ArrayList;
import java.util.List;

/** Lists the textures of the running game or of one pack, with search and preview. */
public class BrowserScreen extends Screen {
    static final String[] CATEGORIES = {"item/", "block/", "entity/", "gui/", "particle/", "other", ""};
    static final String[] CATEGORY_NAMES = {"Items", "Blocks", "Entities", "GUI", "Particles", "Other", "All"};

    private final Screen parent;
    private final TexList list = new TexList(false, true);
    private final DynTex previewTex = new DynTex("browser_preview");
    private final List<String> sources = new ArrayList<>();
    private int sourceIndex;
    private int categoryIndex;
    private String lastQuery = "";
    private TexRef previewRef;
    private TexImage previewImg;
    private String previewError;
    private long lastClickTime;
    private TexRef lastClickRef;
    private ButtonWidget sourceButton, categoryButton, editButton;
    private TextFieldWidget search;

    public BrowserScreen(Screen parent) {
        super(Text.literal("Texture Studio - All textures"));
        this.parent = parent;
    }

    @Override
    protected void init() {
        if (sources.isEmpty()) {
            sources.add(PackIO.ACTIVE);
            for (ResourcePackProfile p : PackIO.allProfiles()) sources.add(p.getId());
            reload();
        } else if (previewImg != null) {
            previewTex.update(previewImg); // GPU copy was released when another screen opened
        }
        int left = 8, top = 24, right = width - 8;
        int panelW = Math.min(150, width / 3);
        int listW = right - left - panelW - 8;

        sourceButton = addDrawableChild(ButtonWidget.builder(Text.empty(), b -> {
            sourceIndex = (sourceIndex + (isShiftDown() ? sources.size() - 1 : 1)) % sources.size();
            b.setMessage(sourceText());
            reload();
        }).dimensions(left, top, listW / 2 - 2, 18).build());
        sourceButton.setMessage(sourceText());
        categoryButton = addDrawableChild(ButtonWidget.builder(categoryText(), b -> {
            categoryIndex = (categoryIndex + 1) % CATEGORIES.length;
            b.setMessage(categoryText());
            list.setCategory(CATEGORIES[categoryIndex]);
        }).dimensions(left + listW / 2 + 2, top, listW / 2 - 2, 18).build());

        search = new TextFieldWidget(textRenderer, left, top + 22, listW, 16, Text.literal("Search"));
        search.setPlaceholder(Text.literal("Search textures..."));
        search.setText(lastQuery);
        search.setChangedListener(s -> {
            lastQuery = s;
            list.setQuery(s);
        });
        addDrawableChild(search);
        list.setCategory(CATEGORIES[categoryIndex]);
        list.setBounds(left, top + 44, listW, height - top - 44 - 8);

        int px = right - panelW;
        editButton = addDrawableChild(ButtonWidget.builder(Text.literal("Edit"), b -> openEditor())
                .dimensions(px, height - 74, panelW, 20).build());
        addDrawableChild(ButtonWidget.builder(Text.literal("Edit held item"), b -> {
            if (client.player == null || client.player.getMainHandStack().isEmpty()) return;
            var tex = StudioScreen.textureFor(net.minecraft.registry.Registries.ITEM.getId(client.player.getMainHandStack().getItem()));
            if (tex != null) client.setScreen(new EditorScreen(this, tex, PackIO.ACTIVE));
        }).dimensions(px, height - 51, panelW, 20).build());
        addDrawableChild(ButtonWidget.builder(Text.literal("Back"), b -> close())
                .dimensions(px, height - 28, panelW, 20).build());
        setInitialFocus(search);
    }

    private static boolean isShiftDown() {
        long win = net.minecraft.client.MinecraftClient.getInstance().getWindow().getHandle();
        return org.lwjgl.glfw.GLFW.glfwGetKey(win, org.lwjgl.glfw.GLFW.GLFW_KEY_LEFT_SHIFT) == org.lwjgl.glfw.GLFW.GLFW_PRESS
                || org.lwjgl.glfw.GLFW.glfwGetKey(win, org.lwjgl.glfw.GLFW.GLFW_KEY_RIGHT_SHIFT) == org.lwjgl.glfw.GLFW.GLFW_PRESS;
    }

    private String source() { return sources.get(sourceIndex); }

    private Text sourceText() {
        int room = sourceButton == null ? 120 : sourceButton.getWidth() - 8;
        return Text.literal(Ui.fit(textRenderer, "From: " + PackIO.displayName(source()).getString(), room));
    }

    private Text categoryText() { return Text.literal("Show: " + CATEGORY_NAMES[categoryIndex]); }

    private void reload() {
        list.setItems(PackIO.listTextures(source(), "textures"));
        setPreview(null);
    }

    private void setPreview(TexRef ref) {
        previewRef = ref;
        previewImg = null;
        previewError = null;
        if (ref == null) return;
        try {
            PackIO.TexData d = PackIO.read(ref.packId().equals(source()) ? source() : PackIO.ACTIVE, ref.id());
            previewImg = TexImage.fromPng(d.png(), d.mcmeta());
            previewTex.update(previewImg);
        } catch (Exception e) {
            previewError = "Can't read: " + e.getMessage();
        }
    }

    private void openEditor() {
        TexRef r = list.selected();
        if (r == null) return;
        client.setScreen(new EditorScreen(this, r.id(), source()));
    }

    @Override
    public boolean mouseClicked(Click click, boolean doubled) {
        if (super.mouseClicked(click, doubled)) return true;
        TexRef r = list.click(click.x(), click.y());
        if (r != null) {
            long now = net.minecraft.util.Util.getMeasuringTimeMs();
            boolean dbl = doubled || (r.equals(lastClickRef) && now - lastClickTime < 350);
            lastClickRef = r;
            lastClickTime = now;
            if (!r.equals(previewRef)) setPreview(r);
            if (dbl) openEditor();
            return true;
        }
        return false;
    }

    @Override
    public boolean mouseScrolled(double mx, double my, double h, double v) {
        return list.scroll(mx, my, v) || super.mouseScrolled(mx, my, h, v);
    }

    @Override
    public void render(DrawContext ctx, int mouseX, int mouseY, float delta) {
        super.render(ctx, mouseX, mouseY, delta);
        ctx.drawTextWithShadow(textRenderer, title, 8, 8, Ui.ACCENT);
        String count = list.shown().size() + " textures";
        Ui.label(ctx, textRenderer, count, width - 8 - textRenderer.getWidth(count), 8, Ui.GRAY);
        list.render(ctx, textRenderer, mouseX, mouseY);
        editButton.active = list.selected() != null;

        int panelW = Math.min(150, width / 3);
        int px = width - 8 - panelW, py = 24;
        int boxH = Math.max(40, height - 74 - py - 34);
        ctx.fill(px, py, px + panelW, py + boxH, Ui.PANEL);
        if (previewImg != null) {
            int frame = previewImg.frameCount() > 1 ? (int) (net.minecraft.util.Util.getMeasuringTimeMs() / 100 % previewImg.frameCount()) : 0;
            Ui.preview(ctx, previewTex, previewImg, px + 4, py + 4, panelW - 8, boxH - 8, frame);
            String info = previewImg.frameWidth + "x" + previewImg.frameHeight
                    + (previewImg.frameCount() > 1 ? ", " + previewImg.frameCount() + " frames" : "");
            Ui.label(ctx, textRenderer, info, px + 2, py + boxH + 4, Ui.GRAY);
            Ui.label(ctx, textRenderer, Ui.fit(textRenderer, "Pack: " + previewRef.packId().replace("file/", ""), panelW - 4),
                    px + 2, py + boxH + 16, Ui.GRAY);
        } else {
            String msg = previewError != null ? previewError : "Click a texture to preview,\ndouble-click to edit";
            int ly = py + boxH / 2 - 8;
            for (String line : msg.split("\n")) {
                ctx.drawCenteredTextWithShadow(textRenderer, Ui.fit(textRenderer, line, panelW - 6), px + panelW / 2, ly, Ui.DIM);
                ly += 10;
            }
        }
    }

    @Override
    public void removed() { previewTex.close(); }

    @Override
    public void close() { client.setScreen(parent); }
}
