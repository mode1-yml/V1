package com.texturestudio;

import com.texturestudio.screen.StudioScreen;
import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents;
import net.fabricmc.fabric.api.client.keybinding.v1.KeyBindingHelper;
import net.fabricmc.fabric.api.client.screen.v1.ScreenEvents;
import net.fabricmc.fabric.api.client.screen.v1.Screens;
import net.minecraft.client.gui.screen.pack.PackScreen;
import net.minecraft.client.gui.widget.ButtonWidget;
import net.minecraft.text.Text;
import net.minecraft.client.option.KeyBinding;
import net.minecraft.client.util.InputUtil;
import net.minecraft.util.Identifier;
import org.lwjgl.glfw.GLFW;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

public class TextureStudioClient implements ClientModInitializer {
    public static final String MOD_ID = "texturestudio";
    public static final Logger LOG = LoggerFactory.getLogger("Texture Studio");
    private static KeyBinding openKey;

    @Override
    public void onInitializeClient() {
        KeyBinding.Category category = KeyBinding.Category.create(Identifier.of(MOD_ID, "main"));
        openKey = KeyBindingHelper.registerKeyBinding(new KeyBinding(
                "key.texturestudio.open", InputUtil.Type.KEYSYM, GLFW.GLFW_KEY_K, category));
        ClientTickEvents.END_CLIENT_TICK.register(client -> {
            while (openKey.wasPressed()) {
                if (client.currentScreen == null) {
                    // Start with the item in your hand already picked.
                    var held = client.player == null ? null : client.player.getMainHandStack();
                    client.setScreen(new StudioScreen(null, held == null || held.isEmpty() ? null : held.getItem()));
                }
            }
        });
        // A button on the Resource Packs screen, so it also works from the main menu.
        ScreenEvents.AFTER_INIT.register((client, screen, w, h) -> {
            if (!(screen instanceof PackScreen packScreen)) return;
            Screens.getButtons(screen).add(ButtonWidget.builder(Text.literal("Texture Studio"), b -> {
                packScreen.close(); // applies the pack screen's own changes first
                client.setScreen(new StudioScreen(client.currentScreen, null));
            }).dimensions(4, 2, 84, 16).build());
        });
    }
}
