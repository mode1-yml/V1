package com.partygames.util;

import org.bukkit.Material;
import org.bukkit.OfflinePlayer;
import org.bukkit.inventory.ItemFlag;
import org.bukkit.inventory.ItemStack;
import org.bukkit.inventory.meta.ItemMeta;
import org.bukkit.inventory.meta.SkullMeta;

import java.util.ArrayList;
import java.util.List;

public final class Items {
    private Items() {}

    public static ItemStack of(Material m, String name, String... lore) {
        return of(m, 1, name, lore);
    }

    public static ItemStack of(Material m, int amount, String name, String... lore) {
        ItemStack it = new ItemStack(m, Math.max(1, amount));
        ItemMeta meta = it.getItemMeta();
        if (meta != null) {
            if (name != null) meta.displayName(Msg.mm("<!i>" + name));
            if (lore.length > 0) {
                List<net.kyori.adventure.text.Component> l = new ArrayList<>();
                for (String s : lore) l.add(Msg.mm("<!i><gray>" + s));
                meta.lore(l);
            }
            meta.addItemFlags(ItemFlag.values());
            meta.setUnbreakable(true);
            it.setItemMeta(meta);
        }
        return it;
    }

    public static ItemStack head(OfflinePlayer owner, String name, String... lore) {
        ItemStack it = of(Material.PLAYER_HEAD, name, lore);
        if (it.getItemMeta() instanceof SkullMeta sm) {
            sm.setOwningPlayer(owner);
            it.setItemMeta(sm);
        }
        return it;
    }

    /** Use a custom model from the PartyGames resource pack (Java only; Bedrock shows the vanilla item). */
    public static ItemStack model(ItemStack it, String key) {
        it.editMeta(m -> m.setItemModel(new org.bukkit.NamespacedKey("partygames", key)));
        return it;
    }

    /** Display name as plain text ("" if none). */
    public static String name(ItemStack it) {
        if (it == null || !it.hasItemMeta() || it.getItemMeta().displayName() == null) return "";
        return Msg.plain(it.getItemMeta().displayName());
    }

    public static final Material[] WOOL = {
            Material.WHITE_WOOL, Material.ORANGE_WOOL, Material.MAGENTA_WOOL, Material.LIGHT_BLUE_WOOL,
            Material.YELLOW_WOOL, Material.LIME_WOOL, Material.PINK_WOOL, Material.GRAY_WOOL,
            Material.LIGHT_GRAY_WOOL, Material.CYAN_WOOL, Material.PURPLE_WOOL, Material.BLUE_WOOL,
            Material.BROWN_WOOL, Material.GREEN_WOOL, Material.RED_WOOL, Material.BLACK_WOOL};

    public static final Material[] CONCRETE = {
            Material.WHITE_CONCRETE, Material.ORANGE_CONCRETE, Material.MAGENTA_CONCRETE, Material.LIGHT_BLUE_CONCRETE,
            Material.YELLOW_CONCRETE, Material.LIME_CONCRETE, Material.PINK_CONCRETE, Material.GRAY_CONCRETE,
            Material.LIGHT_GRAY_CONCRETE, Material.CYAN_CONCRETE, Material.PURPLE_CONCRETE, Material.BLUE_CONCRETE,
            Material.BROWN_CONCRETE, Material.GREEN_CONCRETE, Material.RED_CONCRETE, Material.BLACK_CONCRETE};

    public static final String[] COLOR_NAMES = {"White", "Orange", "Magenta", "Light Blue", "Yellow", "Lime", "Pink",
            "Gray", "Light Gray", "Cyan", "Purple", "Blue", "Brown", "Green", "Red", "Black"};

    public static final String[] COLOR_TAGS = {"<white>", "<gold>", "<light_purple>", "<aqua>", "<yellow>", "<green>",
            "<#ff9ad5>", "<dark_gray>", "<gray>", "<dark_aqua>", "<dark_purple>", "<blue>", "<#8b5a2b>", "<dark_green>",
            "<red>", "<black>"};
}
