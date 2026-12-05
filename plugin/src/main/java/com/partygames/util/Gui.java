package com.partygames.util;

import org.bukkit.Bukkit;
import org.bukkit.entity.Player;
import org.bukkit.inventory.Inventory;
import org.bukkit.inventory.InventoryHolder;
import org.bukkit.inventory.ItemStack;

import java.util.HashMap;
import java.util.Map;
import java.util.function.Consumer;

/** Chest-menu with click actions. Clicks are always cancelled (see LobbyListener). */
public class Gui implements InventoryHolder {
    private final Inventory inv;
    private final Map<Integer, Consumer<Player>> actions = new HashMap<>();
    private Runnable onClose;

    public Gui(int rows, String title) {
        this.inv = Bukkit.createInventory(this, rows * 9, Msg.mm(title));
    }

    public Gui set(int slot, ItemStack item, Consumer<Player> action) {
        inv.setItem(slot, item);
        if (action != null) actions.put(slot, action); else actions.remove(slot);
        return this;
    }

    public Gui onClose(Runnable r) { this.onClose = r; return this; }

    public void click(Player p, int slot) {
        Consumer<Player> a = actions.get(slot);
        if (a != null) a.accept(p);
    }

    public void closed() { if (onClose != null) onClose.run(); }

    public void open(Player p) { p.openInventory(inv); }

    @Override public Inventory getInventory() { return inv; }
}
