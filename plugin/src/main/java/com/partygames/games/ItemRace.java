package com.partygames.games;

import com.partygames.PartyGames;
import com.partygames.core.Game;
import com.partygames.core.GameType;
import com.partygames.util.Msg;
import com.partygames.util.Worlds;
import org.bukkit.*;
import org.bukkit.entity.Player;
import org.bukkit.event.EventHandler;
import org.bukkit.event.entity.EntityDamageByEntityEvent;
import org.bukkit.event.entity.EntityDamageEvent;
import org.bukkit.event.player.PlayerPortalEvent;
import org.bukkit.inventory.ItemStack;

import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

/** Everyone gets the same target item in a fresh survival world. First to get it scores. */
public class ItemRace extends Game {
    private static final String WORLD = "pg_race";
    private static final Material[] TARGETS = {
            Material.OAK_LOG, Material.CRAFTING_TABLE, Material.STICK, Material.COBBLESTONE, Material.STONE_PICKAXE,
            Material.FURNACE, Material.COAL, Material.TORCH, Material.IRON_INGOT, Material.RAW_IRON, Material.COPPER_INGOT,
            Material.WHEAT_SEEDS, Material.BREAD, Material.APPLE, Material.FLINT, Material.GRAVEL, Material.SAND,
            Material.GLASS, Material.CHEST, Material.LADDER, Material.OAK_BOAT, Material.BOWL, Material.CHARCOAL,
            Material.BUCKET, Material.WATER_BUCKET, Material.SHEARS, Material.WHITE_WOOL, Material.WHITE_BED,
            Material.STONE_SWORD, Material.IRON_PICKAXE, Material.IRON_SWORD, Material.SHIELD, Material.BOW,
            Material.ARROW, Material.FEATHER, Material.STRING, Material.BONE, Material.ROTTEN_FLESH, Material.LEATHER,
            Material.CLAY_BALL, Material.BRICK, Material.SUGAR_CANE, Material.PAPER, Material.BOOK, Material.DANDELION,
            Material.POPPY, Material.BEEF, Material.PORKCHOP, Material.CHICKEN, Material.EGG, Material.MOSSY_COBBLESTONE,
            Material.ANDESITE, Material.DIORITE, Material.GRANITE, Material.SMOOTH_STONE, Material.STONE_BRICKS,
            Material.IRON_BARS, Material.RAIL, Material.FLINT_AND_STEEL, Material.COMPASS, Material.CAMPFIRE,
            Material.LANTERN, Material.OAK_DOOR, Material.OAK_FENCE, Material.OAK_SIGN, Material.COMPOSTER,
            Material.BARREL, Material.SMOKER, Material.LEAD, Material.KELP, Material.PUMPKIN, Material.MELON_SLICE,
            Material.SWEET_BERRIES, Material.GOLD_INGOT, Material.REDSTONE, Material.LAPIS_LAZULI, Material.DIAMOND,
            Material.CAKE, Material.IRON_HELMET, Material.IRON_BOOTS, Material.TNT, Material.HAY_BLOCK};

    private Material target;
    private final Set<Material> done = new HashSet<>();
    private final Set<UUID> skipVotes = ConcurrentHashMap.newKeySet();
    private int pointsToWin;
    private Location spawn;

    public ItemRace(PartyGames plugin) { super(plugin, GameType.ITEMRACE); }

    @Override protected boolean allowBreak() { return true; }
    @Override protected boolean allowPlace() { return true; }
    @Override protected boolean allowDrop() { return true; }
    @Override protected boolean hunger() { return true; }
    @Override protected boolean fallDamage() { return true; }
    @Override protected int voidY() { return -200; }
    @Override protected boolean isolateDeadChat() { return false; }

    @Override
    protected void onStart() {
        Msg.send(online(), "<gray>Generating a fresh world... (this takes a few seconds)");
        Worlds.deleteWorld(WORLD);
        world = new WorldCreator(WORLD).seed(rnd.nextLong()).createWorld();
        if (world == null) { finish(List.of(), "<red>Could not create the world."); return; }
        world.setGameRule(GameRules.KEEP_INVENTORY, true);
        world.setGameRule(GameRules.SHOW_DEATH_MESSAGES, false);
        world.setGameRule(GameRules.IMMEDIATE_RESPAWN, true);
        world.setGameRule(GameRules.SHOW_ADVANCEMENT_MESSAGES, false);
        world.setDifficulty(Difficulty.EASY);
        world.setTime(1000);
        spawn = world.getHighestBlockAt(world.getSpawnLocation()).getLocation().add(0.5, 1, 0.5);
        world.getWorldBorder().setCenter(spawn);
        world.getWorldBorder().setSize(1200);
        pointsToWin = cfg().getInt("points-to-win", 10);
        for (Player p : online()) {
            p.teleport(spawn);
            p.setGameMode(GameMode.SURVIVAL);
        }
        Msg.send(online(), "<gold>Find the target item first to score! <gray>First to <white>" + pointsToWin
                + "</white> points wins. Type <white>skip</white> in chat to vote-skip a target.");
        newTarget();
        int mins = cfg().getInt("minutes", 15);
        timer(mins * 60, "<gold>Item Race", s -> updateSidebar(s), this::endByPoints);
        every(20, 10, this::check);
    }

    private String pretty(Material m) {
        String s = m.name().toLowerCase().replace('_', ' ');
        StringBuilder sb = new StringBuilder();
        for (String w : s.split(" ")) sb.append(Character.toUpperCase(w.charAt(0))).append(w.substring(1)).append(' ');
        return sb.toString().trim();
    }

    private void newTarget() {
        List<Material> pool = new ArrayList<>(Arrays.asList(TARGETS));
        pool.removeAll(done);
        if (pool.isEmpty()) { done.clear(); pool.addAll(Arrays.asList(TARGETS)); }
        target = pool.get(rnd.nextInt(pool.size()));
        done.add(target);
        skipVotes.clear();
        Msg.title(online(), "<gold><b>" + pretty(target), "<gray>New target - go!");
        Msg.send(online(), "<gold>🎯 New target: <white><b>" + pretty(target));
        Msg.sound(online(), Sound.BLOCK_NOTE_BLOCK_PLING, 1.4f);
    }

    private void check() {
        for (Player p : alivePlayers()) {
            if (p.getInventory().contains(target) || p.getInventory().getItemInOffHand().getType() == target) {
                addScore(p, 1);
                Msg.send(online(), "<green>✔ <white>" + p.getName() + "</white> found <gold>" + pretty(target) + "</gold>! <gray>("
                        + score(p.getUniqueId()) + "/" + pointsToWin + ")");
                Msg.sound(p, Sound.UI_TOAST_CHALLENGE_COMPLETE, 1.2f);
                if (score(p.getUniqueId()) >= pointsToWin) {
                    finish(List.of(p.getUniqueId()), "<gold><b>" + p.getName() + "</b> <yellow>reached " + pointsToWin + " points!");
                    return;
                }
                newTarget();
                return;
            }
        }
    }

    @Override
    protected boolean interceptChat(Player p, String msg) { return msg.equalsIgnoreCase("skip"); }

    @Override
    protected void onChat(Player p, String msg) {
        skipVotes.add(p.getUniqueId());
        skipVotes.retainAll(alive);
        int need = alive.size() / 2 + 1;
        Msg.send(online(), "<gray>" + p.getName() + " voted to skip (" + skipVotes.size() + "/" + need + ")");
        if (skipVotes.size() >= need) {
            Msg.send(online(), "<yellow>Target skipped!");
            newTarget();
        }
    }

    @EventHandler
    public void noPvp(EntityDamageByEntityEvent e) {
        if (e.getEntity() instanceof Player v && isPlaying(v) && attacker(e.getDamager()) != null) e.setCancelled(true);
    }

    @EventHandler
    public void portal(PlayerPortalEvent e) {
        if (isPlaying(e.getPlayer())) { e.setCancelled(true); Msg.actionBar(e.getPlayer(), "<red>No other dimensions in Item Race!"); }
    }

    @Override
    protected void onFatal(Player p, EntityDamageEvent.DamageCause cause, Player killer) {
        // "respawn" - keep items
        p.setHealth(20);
        p.setFoodLevel(20);
        p.setFireTicks(0);
        p.setFallDistance(0);
        p.teleport(spawn);
        Msg.title(p, "<red>You died!", "<gray>Back to spawn (items kept)", 0, 30, 10);
    }

    private void endByPoints() {
        int best = score.values().stream().max(Integer::compare).orElse(0);
        List<UUID> w = new ArrayList<>();
        if (best > 0) for (UUID u : players) if (score(u) == best) w.add(u);
        finish(w, null);
    }

    @Override
    protected void checkWin() {
        if (alive.isEmpty()) finish(List.of(), null);
    }

    private void updateSidebar(int secs) {
        List<String> l = new ArrayList<>();
        l.add("<gray>Time: <white>" + fmt(secs));
        l.add("<gray>Target: <gold>" + pretty(target));
        l.add("<gray>First to <white>" + pointsToWin);
        l.add(" ");
        players.stream().sorted((a, b) -> score(b) - score(a)).limit(10).forEach(u ->
                l.add("<yellow>" + score(u) + " <white>" + Bukkit.getOfflinePlayer(u).getName()));
        sidebar.lines(l);
        bar.name(Msg.mm("<gold>🎯 " + pretty(target) + " <gray>| " + fmt(secs)));
    }

    @Override
    protected void afterReturn() {
        Bukkit.getScheduler().runTaskLater(plugin, () -> Worlds.deleteWorld(WORLD), 40L);
    }
}
