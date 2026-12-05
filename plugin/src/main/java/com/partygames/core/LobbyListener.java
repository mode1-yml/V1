package com.partygames.core;

import com.partygames.PartyGames;
import com.partygames.util.Gui;
import org.bukkit.GameMode;
import org.bukkit.Material;
import org.bukkit.entity.Player;
import org.bukkit.event.EventHandler;
import org.bukkit.event.EventPriority;
import org.bukkit.event.Listener;
import org.bukkit.event.block.Action;
import org.bukkit.event.block.BlockBreakEvent;
import org.bukkit.event.block.BlockPlaceEvent;
import org.bukkit.event.entity.EntityDamageEvent;
import org.bukkit.event.entity.FoodLevelChangeEvent;
import org.bukkit.event.inventory.InventoryClickEvent;
import org.bukkit.event.inventory.InventoryCloseEvent;
import org.bukkit.event.inventory.InventoryDragEvent;
import org.bukkit.event.player.*;
import org.bukkit.inventory.EquipmentSlot;

/** Global events: joining, quitting, the lobby, NPC clicks and menus. */
public class LobbyListener implements Listener {
    private final PartyGames plugin;

    public LobbyListener(PartyGames plugin) { this.plugin = plugin; }

    private boolean inLobby(Player p) { return p.getWorld().equals(plugin.lobby().world()) && plugin.games().gameOf(p) == null; }

    @EventHandler
    public void join(PlayerJoinEvent e) {
        plugin.lobby().send(e.getPlayer());
    }

    @EventHandler
    public void quit(PlayerQuitEvent e) {
        plugin.games().onQuit(e.getPlayer());
    }

    @EventHandler
    public void respawn(PlayerRespawnEvent e) {
        if (plugin.games().gameOf(e.getPlayer()) == null) {
            e.setRespawnLocation(plugin.lobby().spawn());
            plugin.getServer().getScheduler().runTask(plugin, () -> plugin.lobby().giveItems(e.getPlayer()));
        }
    }

    @EventHandler(priority = EventPriority.HIGH)
    public void npc(PlayerInteractEntityEvent e) {
        GameType t = plugin.lobby().npcGame(e.getRightClicked());
        if (t != null) {
            e.setCancelled(true);
            if (e.getHand() == EquipmentSlot.HAND) plugin.games().join(e.getPlayer(), t);
        } else if (plugin.lobby().isNpc(e.getRightClicked())) e.setCancelled(true);
    }

    @EventHandler
    public void npcDamage(EntityDamageEvent e) {
        if (plugin.lobby().isNpc(e.getEntity())) { e.setCancelled(true); return; }
        if (e.getEntity() instanceof Player p && inLobby(p)) {
            e.setCancelled(true);
            if (e.getCause() == EntityDamageEvent.DamageCause.VOID) p.teleport(plugin.lobby().spawn());
        }
    }

    @EventHandler
    public void move(PlayerMoveEvent e) {
        if (e.getTo().getY() < 60 && inLobby(e.getPlayer())) e.getPlayer().teleport(plugin.lobby().spawn());
    }

    @EventHandler
    public void food(FoodLevelChangeEvent e) {
        if (e.getEntity() instanceof Player p && inLobby(p)) e.setCancelled(true);
    }

    @EventHandler
    public void breakB(BlockBreakEvent e) {
        if (inLobby(e.getPlayer()) && e.getPlayer().getGameMode() != GameMode.CREATIVE) e.setCancelled(true);
    }

    @EventHandler
    public void place(BlockPlaceEvent e) {
        if (inLobby(e.getPlayer()) && e.getPlayer().getGameMode() != GameMode.CREATIVE) e.setCancelled(true);
    }

    @EventHandler
    public void drop(PlayerDropItemEvent e) {
        if (inLobby(e.getPlayer()) && e.getPlayer().getGameMode() != GameMode.CREATIVE) e.setCancelled(true);
    }

    @EventHandler
    public void swap(PlayerSwapHandItemsEvent e) {
        if (inLobby(e.getPlayer())) e.setCancelled(true);
    }

    @EventHandler
    public void use(PlayerInteractEvent e) {
        Player p = e.getPlayer();
        if (!inLobby(p) || e.getItem() == null) return;
        if (e.getAction() != Action.RIGHT_CLICK_AIR && e.getAction() != Action.RIGHT_CLICK_BLOCK) return;
        Material m = e.getItem().getType();
        if (m == Material.COMPASS) { e.setCancelled(true); plugin.lobby().openMenu(p); }
        else if (m == Material.PAPER) { e.setCancelled(true); plugin.lobby().showStats(p, p.getUniqueId()); }
        else if (m == Material.BARRIER) { e.setCancelled(true); plugin.games().leave(p); }
    }

    // ---- chest menus (used everywhere, also inside games)
    @EventHandler(priority = EventPriority.LOW)
    public void click(InventoryClickEvent e) {
        if (e.getView().getTopInventory().getHolder(false) instanceof Gui g) {
            e.setCancelled(true);
            if (e.getWhoClicked() instanceof Player p && e.getClickedInventory() == e.getView().getTopInventory())
                g.click(p, e.getRawSlot());
            return;
        }
        if (e.getWhoClicked() instanceof Player p && inLobby(p) && p.getGameMode() != GameMode.CREATIVE) e.setCancelled(true);
    }

    @EventHandler
    public void drag(InventoryDragEvent e) {
        if (e.getView().getTopInventory().getHolder(false) instanceof Gui) e.setCancelled(true);
    }

    @EventHandler
    public void close(InventoryCloseEvent e) {
        if (e.getView().getTopInventory().getHolder(false) instanceof Gui g) g.closed();
    }
}
