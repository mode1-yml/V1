package com.texturestudio.screen;

import com.texturestudio.PackIO;
import net.minecraft.client.gui.DrawContext;
import net.minecraft.client.gui.screen.Screen;
import net.minecraft.client.gui.widget.ButtonWidget;
import net.minecraft.item.ItemStack;
import net.minecraft.registry.Registries;
import net.minecraft.text.Text;
import net.minecraft.util.Identifier;
import net.minecraft.util.Util;

/** Start screen: pick what to do. */
public class HubScreen extends Screen {
    private final Screen parent;
    private String status = "";
    private int statusColor = Ui.GRAY;

    public HubScreen(Screen parent) {
        super(Text.literal("Texture Studio"));
        this.parent = parent;
    }

    @Override
    protected void init() {
        PackIO.rescan();
        int bw = 220, x = (width - bw) / 2, y = Math.max(40, height / 2 - 70);
        addDrawableChild(ButtonWidget.builder(Text.literal("Browse & edit textures"),
                b -> client.setScreen(new BrowserScreen(this))).dimensions(x, y, bw, 20).build());
        addDrawableChild(ButtonWidget.builder(Text.literal("Edit the item in my hand"),
                b -> editHeldItem()).dimensions(x, y + 24, bw, 20).build());
        addDrawableChild(ButtonWidget.builder(Text.literal("Copy item textures between packs"),
                b -> client.setScreen(new CopyScreen(this))).dimensions(x, y + 48, bw, 20).build());
        addDrawableChild(ButtonWidget.builder(Text.literal("Open resource packs folder"),
                b -> Util.getOperatingSystem().open(PackIO.packsDir())).dimensions(x, y + 80, 108, 20).build());
        addDrawableChild(ButtonWidget.builder(Text.literal("Open edits folder"),
                b -> Util.getOperatingSystem().open(PackIO.editsRoot())).dimensions(x + 112, y + 80, 108, 20).build());
        addDrawableChild(ButtonWidget.builder(Text.literal("Done"), b -> close())
                .dimensions(x, y + 112, bw, 20).build());
    }

    private void editHeldItem() {
        if (client.player == null) {
            setStatus("Join a world first, then hold the item.", Ui.WARN);
            return;
        }
        ItemStack stack = client.player.getMainHandStack();
        if (stack.isEmpty()) {
            setStatus("Your hand is empty.", Ui.WARN);
            return;
        }
        Identifier itemId = Registries.ITEM.getId(stack.getItem());
        Identifier tex = guessTexture(itemId);
        if (tex == null) {
            setStatus("No simple texture for " + itemId + ", find it in the browser.", Ui.WARN);
            return;
        }
        client.setScreen(new EditorScreen(this, tex, PackIO.ACTIVE));
    }

    /** item/<name>.png, else block/<name>.png. Items with 3D or special models may have neither. */
    static Identifier guessTexture(Identifier itemId) {
        var rm = net.minecraft.client.MinecraftClient.getInstance().getResourceManager();
        for (String folder : new String[]{"textures/item/", "textures/block/"}) {
            Identifier id = itemId.withPath(folder + itemId.getPath() + ".png");
            if (rm.getResource(id).isPresent()) return id;
        }
        return null;
    }

    private void setStatus(String s, int color) {
        status = s;
        statusColor = color;
    }

    @Override
    public void render(DrawContext ctx, int mouseX, int mouseY, float delta) {
        super.render(ctx, mouseX, mouseY, delta);
        int y = Math.max(40, height / 2 - 70);
        ctx.drawCenteredTextWithShadow(textRenderer, title, width / 2, y - 30, Ui.ACCENT);
        ctx.drawCenteredTextWithShadow(textRenderer,
                Text.literal("Edits go into the \"Texture Studio Edits\" pack, kept on top of your other packs."),
                width / 2, y - 16, Ui.GRAY);
        if (!status.isEmpty())
            ctx.drawCenteredTextWithShadow(textRenderer, Text.literal(status), width / 2, y + 140, statusColor);
    }

    @Override
    public void close() { client.setScreen(parent); }
}
