package com.partygames.core;

import com.partygames.PartyGames;
import com.partygames.util.Build;
import com.partygames.util.Gui;
import com.partygames.util.Items;
import com.partygames.util.Msg;
import com.partygames.util.Worlds;
import org.bukkit.*;
import org.bukkit.entity.*;
import org.bukkit.inventory.ItemStack;
import org.bukkit.persistence.PersistentDataType;

import java.util.*;

/** Floating lobby island with one NPC per game, holograms and a leaderboard. */
public class Lobby {
    public static final String WORLD = "pg_lobby";
    private static final int Y = 100, R = 18, BUILD_VERSION = 1;

    private final PartyGames plugin;
    private final NamespacedKey npcKey, holoKey;
    private World world;
    private final Map<GameType, TextDisplay> npcHolos = new EnumMap<>(GameType.class);
    private TextDisplay board;

    public Lobby(PartyGames plugin) {
        this.plugin = plugin;
        this.npcKey = new NamespacedKey(plugin, "npc");
        this.holoKey = new NamespacedKey(plugin, "holo");
    }

    public World world() { return world; }

    public Location spawn() { return new Location(world, 0.5, Y + 1, 6.5, 180, 0); }

    public void setup() {
        world = plugin.arenas().get(WORLD, BUILD_VERSION, this::buildIsland);
        Worlds.setupRules(world, true);
        world.setSpawnLocation(spawn());
        for (int cx = -2; cx <= 1; cx++) for (int cz = -2; cz <= 1; cz++) world.getChunkAt(cx, cz).setForceLoaded(true);
        // remove old NPCs/holograms, then spawn fresh ones
        for (Entity e : world.getEntities()) {
            var pdc = e.getPersistentDataContainer();
            if (pdc.has(npcKey) || pdc.has(holoKey)) e.remove();
        }
        GameType[] types = GameType.values();
        for (int i = 0; i < types.length; i++) {
            double ang = Math.toRadians(-90 + 360.0 * i / types.length);
            double r = 12.5;
            Location l = new Location(world, 0.5 + Math.cos(ang) * r, Y + 1, 0.5 + Math.sin(ang) * r);
            l.setDirection(new Location(world, 0.5, Y + 1, 0.5).toVector().subtract(l.toVector()));
            spawnNpc(types[i], l);
        }
        board = world.spawn(new Location(world, 0.5, Y + 4.2, 0.5), TextDisplay.class, td -> {
            td.setBillboard(Display.Billboard.CENTER);
            td.setPersistent(false);
            td.setShadowed(true);
            td.getPersistentDataContainer().set(holoKey, PersistentDataType.BYTE, (byte) 1);
        });
        Bukkit.getScheduler().runTaskTimer(plugin, this::refresh, 20, 40);
    }

    private void spawnNpc(GameType t, Location l) {
        Build.set(world, l.getBlockX(), Y, l.getBlockZ(), Material.GOLD_BLOCK);
        world.spawn(l, Villager.class, v -> {
            v.setAI(false);
            v.setInvulnerable(true);
            v.setSilent(true);
            v.setCollidable(false);
            v.setPersistent(false);
            v.setRemoveWhenFarAway(false);
            v.setProfession(t.profession);
            v.setVillagerType(Villager.Type.PLAINS);
            v.setVillagerLevel(5);
            v.customName(Msg.mm(t.fancy()));   // Bedrock may not show text displays - name tags always work
            v.setCustomNameVisible(true);
            v.getPersistentDataContainer().set(npcKey, PersistentDataType.STRING, t.id);
        });
        TextDisplay td = world.spawn(l.clone().add(0, 2.6, 0), TextDisplay.class, d -> {
            d.setBillboard(Display.Billboard.CENTER);
            d.setPersistent(false);
            d.setShadowed(true);
            d.getPersistentDataContainer().set(holoKey, PersistentDataType.BYTE, (byte) 1);
        });
        npcHolos.put(t, td);
    }

    /** Which game this NPC belongs to (null if not an NPC). */
    public GameType npcGame(Entity e) {
        String id = e.getPersistentDataContainer().get(npcKey, PersistentDataType.STRING);
        return id == null ? null : GameType.byId(id);
    }

    public boolean isNpc(Entity e) { return e.getPersistentDataContainer().has(npcKey); }

    private void refresh() {
        GameManager gm = plugin.games();
        for (var e : npcHolos.entrySet()) {
            GameType t = e.getKey();
            String status;
            if (gm.current() != null && gm.current().type() == t) status = "<green>● Playing now (" + gm.current().online().size() + ")";
            else if (gm.isCountingDown(t)) status = "<yellow>● Starting soon!";
            else status = "<gray>Queue: <white>" + gm.queueSize(t) + "<gray>/" + t.min(plugin);
            List<Stats.Entry> top = plugin.stats().top(t.id, 1);
            String crown = top.isEmpty() ? "<dark_gray>No champion yet" : "<gold>👑 " + Msg.esc(top.get(0).name()) + " <gray>(" + top.get(0).value() + ")";
            e.getValue().text(Msg.mm("<gray>" + t.desc + "\n" + status + "\n" + crown + "\n<yellow><b>CLICK TO PLAY"));
        }
        StringBuilder sb = new StringBuilder("<gradient:#ffd200:#ff7a18><b>🏆 TOP PLAYERS 🏆</b></gradient>\n<gray>Total wins\n");
        List<Stats.Entry> top = plugin.stats().top(null, 10);
        if (top.isEmpty()) sb.append("<dark_gray>Play a game to get on the board!");
        String[] medal = {"<gold>", "<white>", "<#cd7f32>"};
        for (int i = 0; i < top.size(); i++) {
            sb.append(i < 3 ? medal[i] : "<gray>").append("#").append(i + 1).append(" ")
                    .append(Msg.esc(top.get(i).name())).append(" <yellow>").append(top.get(i).value()).append("\n");
        }
        if (board != null && board.isValid()) board.text(Msg.mm(sb.toString().trim()));
    }

    /** Send a player to the lobby with the menu item. */
    public void send(Player p) {
        Game.reset(p);
        p.setScoreboard(Bukkit.getScoreboardManager().getMainScoreboard());
        p.setGameMode(GameMode.ADVENTURE);
        p.teleport(spawn());
        giveItems(p);
    }

    public void giveItems(Player p) {
        p.getInventory().setItem(0, Items.model(Items.of(Material.COMPASS, "<gold><b>Game Menu</b> <gray>(right-click)"), "game_menu"));
        p.getInventory().setItem(4, Items.model(Items.of(Material.PAPER, "<yellow><b>My Stats</b> <gray>(right-click)"), "stats"));
        p.getInventory().setItem(8, Items.model(Items.of(Material.BARRIER, "<red><b>Leave Queue</b>"), "leave"));
    }

    public void openMenu(Player p) {
        Gui g = new Gui(3, "<dark_gray>Pick a game");
        GameManager gm = plugin.games();
        int[] slots = {10, 11, 12, 13, 14, 15, 16, 21, 23};
        GameType[] types = GameType.values();
        GameType mine = gm.queueOf(p);
        for (int i = 0; i < types.length; i++) {
            GameType t = types[i];
            boolean playing = gm.current() != null && gm.current().type() == t;
            ItemStack it = Items.of(t.icon, t.fancy(), t.desc, "",
                    playing ? "<green>Playing now" : "Queue: " + gm.queueSize(t) + "/" + t.min(plugin) + " (max " + t.max(plugin) + ")",
                    mine == t ? "<green>✔ You are in this queue" : "<yellow>Click to join!");
            if (mine == t) it.editMeta(m -> m.setEnchantmentGlintOverride(true));
            g.set(slots[i], it, pl -> { pl.closeInventory(); gm.join(pl, t); });
        }
        g.set(26, Items.of(Material.BARRIER, "<red>Leave queue"), pl -> { pl.closeInventory(); gm.leave(pl); });
        g.set(18, Items.of(Material.PAPER, "<yellow>My stats"), pl -> { pl.closeInventory(); showStats(pl, pl.getUniqueId()); });
        g.open(p);
    }

    public void showStats(Player viewer, UUID u) {
        for (String s : plugin.stats().describe(u)) viewer.sendMessage(Msg.mm(s));
    }

    private void buildIsland(World w) {
        // clear area
        Build.fill(w, -R - 2, Y - 12, -R - 2, R + 2, Y + 12, R + 2, Material.AIR);
        for (int x = -R; x <= R; x++)
            for (int z = -R; z <= R; z++) {
                double d = Math.sqrt(x * x + z * z);
                if (d > R + 0.5) continue;
                Material top;
                if (d > R - 1) top = Material.SMOOTH_QUARTZ;
                else if (Math.abs(d - 12.5) < 1.2) top = Material.POLISHED_DIORITE;
                else if (d < 4) top = (x + z) % 2 == 0 ? Material.LIGHT_BLUE_CONCRETE : Material.WHITE_CONCRETE;
                else top = Material.GRASS_BLOCK;
                Build.set(w, x, Y, z, top);
                // floating island underside
                int depth = (int) Math.max(1, (R - d) * 0.6);
                for (int dy = 1; dy <= depth; dy++) Build.set(w, x, Y - dy, z, dy < 3 ? Material.DIRT : Material.STONE);
                if (d > R - 1) Build.set(w, x, Y + 1, z, Material.QUARTZ_SLAB);
            }
        // center fountain
        for (int x = -2; x <= 2; x++) for (int z = -2; z <= 2; z++) {
            if (Math.abs(x) == 2 || Math.abs(z) == 2) Build.set(w, x, Y + 1, z, Material.QUARTZ_SLAB);
            else Build.set(w, x, Y, z, Material.WATER);
        }
        Build.set(w, 0, Y, 0, Material.SEA_LANTERN);
        // lamps
        for (int i = 0; i < 8; i++) {
            double a = Math.toRadians(i * 45 + 22.5);
            int x = (int) Math.round(Math.cos(a) * 7), z = (int) Math.round(Math.sin(a) * 7);
            Build.set(w, x, Y + 1, z, Material.QUARTZ_PILLAR);
            Build.set(w, x, Y + 2, z, Material.QUARTZ_PILLAR);
            Build.set(w, x, Y + 3, z, Material.SEA_LANTERN);
        }
        // flowers
        Random r = new Random(42);
        Material[] flowers = {Material.POPPY, Material.DANDELION, Material.CORNFLOWER, Material.ALLIUM, Material.OXEYE_DAISY};
        for (int i = 0; i < 60; i++) {
            int x = r.nextInt(2 * R) - R, z = r.nextInt(2 * R) - R;
            if (w.getBlockAt(x, Y, z).getType() == Material.GRASS_BLOCK && w.getBlockAt(x, Y + 1, z).getType() == Material.AIR)
                Build.set(w, x, Y + 1, z, flowers[r.nextInt(flowers.length)]);
        }
    }
}
