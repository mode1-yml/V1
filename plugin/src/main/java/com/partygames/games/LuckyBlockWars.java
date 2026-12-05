package com.partygames.games;

import com.partygames.PartyGames;
import com.partygames.core.Game;
import com.partygames.core.GameType;
import com.partygames.util.Build;
import com.partygames.util.Items;
import com.partygames.util.Msg;
import org.bukkit.*;
import org.bukkit.block.Block;
import org.bukkit.enchantments.Enchantment;
import org.bukkit.entity.*;
import org.bukkit.event.EventHandler;
import org.bukkit.event.block.BlockBreakEvent;
import org.bukkit.event.block.BlockPlaceEvent;
import org.bukkit.event.entity.EntityDamageByEntityEvent;
import org.bukkit.event.entity.EntityDamageEvent;
import org.bukkit.event.entity.EntityExplodeEvent;
import org.bukkit.inventory.ItemStack;
import org.bukkit.potion.PotionEffect;
import org.bukkit.potion.PotionEffectType;
import org.bukkit.util.Vector;

import java.util.*;
import java.util.function.Consumer;

/** Islands full of lucky blocks. Break them for random loot (or trouble), then fight. Last alive wins. */
public class LuckyBlockWars extends Game {
    private static final int Y = 64, ISLANDS = 8, RING = 26;
    private static final Material LUCKY = Material.SPONGE;

    private final Set<Location> placed = new HashSet<>();
    private final List<Entity> spawned = new ArrayList<>();
    private final Map<UUID, UUID> lastHit = new HashMap<>();
    private final Map<UUID, Long> lastHitTime = new HashMap<>();
    private boolean grace = true;
    private final List<Outcome> outcomes = new ArrayList<>();
    private int totalWeight = 0;

    private record Outcome(int weight, String text, Consumer<Player> act) {}

    public LuckyBlockWars(PartyGames plugin) { super(plugin, GameType.LUCKYWARS); }

    @Override protected boolean allowBreak() { return true; }
    @Override protected boolean allowPlace() { return true; }
    @Override protected boolean allowDrop() { return true; }
    @Override protected boolean fallDamage() { return true; }
    @Override protected int voidY() { return Y - 25; }

    @Override
    protected void onStart() {
        world = plugin.arenas().get("pg_luckywars", 1, w -> {});
        world.setGameRule(GameRules.TNT_EXPLODES, true);
        world.setSpawnLocation(new Location(world, 0.5, Y + 15, 0.5));
        rebuild();
        setupOutcomes();
        List<Player> ps = online();
        for (int i = 0; i < ps.size(); i++) {
            Location l = islandCenter(i % ISLANDS).add(0.5, 1, 0.5);
            l.setDirection(new Vector(-l.getX(), 0, -l.getZ()));
            Player p = ps.get(i);
            p.teleport(l);
            p.setGameMode(GameMode.SURVIVAL);
            p.getInventory().addItem(new ItemStack(Material.WOODEN_PICKAXE), new ItemStack(Material.OAK_PLANKS, 16));
        }
        int graceSecs = cfg().getInt("grace-seconds", 15);
        Msg.send(online(), "<yellow>Break the <b>lucky blocks</b> (sponges)! PvP starts in <white>" + graceSecs + "s</white>.");
        later(graceSecs * 20L, () -> {
            grace = false;
            Msg.title(online(), "<red><b>PVP ON!", "<gray>Last one standing wins");
            Msg.sound(online(), Sound.ENTITY_WITHER_SPAWN, 1.2f);
        });
        int mins = cfg().getInt("minutes", 8);
        timer(mins * 60, "<yellow>Lucky Block Wars", s -> {
            if (s == 60) {
                Msg.send(online(), "<red><b>Sudden death!</b> Everyone glows for the last minute.");
                for (Player p : alivePlayers()) p.setGlowing(true);
            }
            updateSidebar(s);
        }, () -> {
            int best = alive.stream().mapToInt(this::score).max().orElse(0);
            List<UUID> w = new ArrayList<>();
            for (UUID u : alive) if (score(u) == best) w.add(u);
            finish(w, "<gray>Time's up! Most kills among survivors wins.");
        });
    }

    private Location islandCenter(int i) {
        double a = Math.toRadians(360.0 * i / ISLANDS);
        return new Location(world, Math.round(Math.cos(a) * RING), Y, Math.round(Math.sin(a) * RING));
    }

    // ------------------------------------------------------------------ lucky blocks

    @EventHandler
    public void breakLucky(BlockBreakEvent e) {
        Player p = e.getPlayer();
        if (!isAlive(p) || !e.getBlock().getWorld().equals(world)) return;
        placed.remove(e.getBlock().getLocation());
        if (e.getBlock().getType() != LUCKY) return;
        e.setDropItems(false);
        e.setExpToDrop(0);
        Location at = e.getBlock().getLocation().add(0.5, 0.5, 0.5);
        world.spawnParticle(Particle.TOTEM_OF_UNDYING, at, 30, .3, .3, .3, .3);
        int r = rnd.nextInt(totalWeight);
        for (Outcome o : outcomes) {
            r -= o.weight();
            if (r < 0) {
                o.act().accept(p);
                Msg.actionBar(p, "<yellow>Lucky block: <white>" + o.text());
                break;
            }
        }
    }

    @EventHandler(ignoreCancelled = true)
    public void place(BlockPlaceEvent e) {
        if (isAlive(e.getPlayer()) && e.getBlock().getWorld().equals(world)) placed.add(e.getBlock().getLocation());
    }

    @EventHandler
    public void explode(EntityExplodeEvent e) {
        if (!e.getLocation().getWorld().equals(world)) return;
        e.blockList().removeIf(b -> b.getType() == LUCKY);
        e.setYield(0);
    }

    private void give(Player p, ItemStack... items) {
        for (ItemStack left : p.getInventory().addItem(items).values()) world.dropItemNaturally(p.getLocation(), left);
    }

    private ItemStack ench(Material m, Enchantment en, int lvl) {
        ItemStack it = new ItemStack(m);
        it.addUnsafeEnchantment(en, lvl);
        return it;
    }

    private void add(int w, String text, Consumer<Player> act) { outcomes.add(new Outcome(w, text, act)); totalWeight += w; }

    private void setupOutcomes() {
        add(6, "<aqua>Diamond Sword!", p -> give(p, new ItemStack(Material.DIAMOND_SWORD)));
        add(8, "Iron Sword + Shield", p -> give(p, new ItemStack(Material.IRON_SWORD), new ItemStack(Material.SHIELD)));
        add(6, "Bow + arrows", p -> give(p, new ItemStack(Material.BOW), new ItemStack(Material.ARROW, 16)));
        add(6, "Full iron armor", p -> give(p, new ItemStack(Material.IRON_HELMET), new ItemStack(Material.IRON_CHESTPLATE),
                new ItemStack(Material.IRON_LEGGINGS), new ItemStack(Material.IRON_BOOTS)));
        add(3, "<aqua>Diamond armor pieces!", p -> give(p, new ItemStack(Material.DIAMOND_CHESTPLATE), new ItemStack(Material.DIAMOND_HELMET)));
        add(6, "<gold>Golden apples", p -> give(p, new ItemStack(Material.GOLDEN_APPLE, 2)));
        add(5, "Ender pearls", p -> give(p, new ItemStack(Material.ENDER_PEARL, 3)));
        add(10, "Building blocks", p -> give(p, new ItemStack(Material.WHITE_WOOL, 32)));
        add(6, "Stone pickaxe + cobblestone", p -> give(p, new ItemStack(Material.STONE_PICKAXE), new ItemStack(Material.COBBLESTONE, 24)));
        add(4, "<red>TNT kit", p -> give(p, new ItemStack(Material.TNT, 3), new ItemStack(Material.FLINT_AND_STEEL)));
        add(4, "Snowballs", p -> give(p, new ItemStack(Material.SNOWBALL, 16)));
        add(3, "Cobwebs", p -> give(p, new ItemStack(Material.COBWEB, 4)));
        add(4, "Water bucket", p -> give(p, new ItemStack(Material.WATER_BUCKET)));
        add(3, "Fishing rod", p -> give(p, new ItemStack(Material.FISHING_ROD)));
        add(3, "Knockback stick!", p -> give(p, ench(Material.STICK, Enchantment.KNOCKBACK, 3)));
        add(3, "Crossbow + arrows", p -> give(p, new ItemStack(Material.CROSSBOW), new ItemStack(Material.ARROW, 12)));
        add(1, "<light_purple><b>NETHERITE SWORD!", p -> give(p, new ItemStack(Material.NETHERITE_SWORD)));
        add(1, "<light_purple><b>ENCHANTED GOLDEN APPLE!", p -> give(p, new ItemStack(Material.ENCHANTED_GOLDEN_APPLE)));
        add(1, "<aqua><b>Trident!", p -> give(p, ench(Material.TRIDENT, Enchantment.LOYALTY, 3)));
        add(4, "Speed boost", p -> p.addPotionEffect(new PotionEffect(PotionEffectType.SPEED, 20 * 30, 1)));
        add(3, "Strength boost", p -> p.addPotionEffect(new PotionEffect(PotionEffectType.STRENGTH, 20 * 20, 0)));
        add(3, "Regeneration", p -> p.addPotionEffect(new PotionEffect(PotionEffectType.REGENERATION, 20 * 10, 1)));
        add(2, "Cookie rain!", p -> { for (int i = 0; i < 12; i++) world.dropItemNaturally(p.getLocation().add(0, 3, 0), new ItemStack(Material.COOKIE)); });
        // unlucky
        add(4, "<red>Lightning!", p -> { world.strikeLightningEffect(p.getLocation()); p.damage(4); });
        add(4, "<red>Zombies!", p -> { for (int i = 0; i < 3; i++) spawned.add(world.spawn(p.getLocation().add(rnd.nextInt(3) - 1, 0.5, rnd.nextInt(3) - 1), Zombie.class)); });
        add(3, "<red>Silverfish swarm!", p -> { for (int i = 0; i < 5; i++) spawned.add(world.spawn(p.getLocation().add(0, 0.5, 0), Silverfish.class)); });
        add(3, "<red>Yeet!", p -> p.setVelocity(new Vector(0, 1.6, 0)));
        add(3, "<red>Poison", p -> p.addPotionEffect(new PotionEffect(PotionEffectType.POISON, 20 * 5, 0)));
        add(2, "<red>Blindness", p -> p.addPotionEffect(new PotionEffect(PotionEffectType.BLINDNESS, 20 * 6, 0)));
        add(3, "<red>RUN! Primed TNT!", p -> spawned.add(world.spawn(p.getLocation(), TNTPrimed.class, t -> t.setFuseTicks(50))));
        add(2, "<red>Cobweb trap!", p -> {
            Block b = p.getLocation().getBlock();
            if (b.getType() == Material.AIR) { b.setType(Material.COBWEB); placed.add(b.getLocation()); }
        });
        add(2, "Teleported to a random island", p -> p.teleport(islandCenter(rnd.nextInt(ISLANDS)).add(0.5, 1, 0.5)));
        add(2, "A pet pig!", p -> spawned.add(world.spawn(p.getLocation(), Pig.class, pig -> pig.setSaddle(true))));
    }

    // ------------------------------------------------------------------ combat

    @EventHandler(ignoreCancelled = true)
    public void pvp(EntityDamageByEntityEvent e) {
        if (!(e.getEntity() instanceof Player victim) || !isAlive(victim)) return;
        Player att = attacker(e.getDamager());
        if (att == null || !isPlaying(att)) return;
        if (grace) { e.setCancelled(true); Msg.actionBar(att, "<red>PvP is not on yet!"); return; }
        lastHit.put(victim.getUniqueId(), att.getUniqueId());
        lastHitTime.put(victim.getUniqueId(), System.currentTimeMillis());
    }

    @Override
    protected void onFatal(Player p, EntityDamageEvent.DamageCause cause, Player killer) {
        if (killer == null && lastHit.containsKey(p.getUniqueId())
                && System.currentTimeMillis() - lastHitTime.getOrDefault(p.getUniqueId(), 0L) < 10_000)
            killer = Bukkit.getPlayer(lastHit.get(p.getUniqueId()));
        if (cause != EntityDamageEvent.DamageCause.VOID)
            for (ItemStack it : p.getInventory().getContents()) if (it != null) world.dropItemNaturally(p.getLocation(), it);
        if (killer != null && killer != p) {
            addScore(killer, 1);
            killer.playSound(killer.getLocation(), Sound.ENTITY_EXPERIENCE_ORB_PICKUP, 1, 1.5f);
        }
        String how = cause == EntityDamageEvent.DamageCause.VOID ? "fell into the void" : "died";
        eliminate(p, "<gray>☠ " + p.getName() + (killer != null && killer != p ? " was killed by <red>" + killer.getName() : " " + how) + "<gray>.");
        if (running) p.teleport(world.getSpawnLocation());
    }

    @Override
    protected void checkWin() {
        if (!running) return;
        if (players.size() >= 2 && alive.size() <= 1) finish(new ArrayList<>(alive), null);
        else if (alive.isEmpty()) finish(List.of(), null);
    }

    private void updateSidebar(int secs) {
        List<String> l = new ArrayList<>();
        l.add("<gray>Time: <white>" + fmt(secs));
        l.add("<gray>Alive: <green>" + alive.size());
        l.add(grace ? "<yellow>Grace period" : "<red>PvP ON");
        l.add(" ");
        players.stream().sorted((a, b) -> score(b) - score(a)).limit(8).forEach(u ->
                l.add((alive.contains(u) ? "<white>" : "<gray>") + Bukkit.getOfflinePlayer(u).getName() + " <red>" + score(u) + " ⚔"));
        sidebar.lines(l);
    }

    // ------------------------------------------------------------------ arena

    @Override
    protected void onEnd() {
        cleanup();
    }

    private void cleanup() {
        for (Location l : placed) l.getBlock().setType(Material.AIR, false);
        placed.clear();
        for (Entity e : spawned) e.remove();
        spawned.clear();
        for (Entity e : world.getEntities()) if (e instanceof Item || e instanceof Monster || e instanceof Arrow || e instanceof TNTPrimed) e.remove();
    }

    private void rebuild() {
        cleanup();
        island(0, 0, 4, 8);
        for (int i = 0; i < ISLANDS; i++) {
            Location c = islandCenter(i);
            island(c.getBlockX(), c.getBlockZ(), 3, 5);
        }
    }

    private void island(int cx, int cz, int r, int lucky) {
        Build.fill(world, cx - r - 1, Y - 6, cz - r - 1, cx + r + 1, Y + 6, cz + r + 1, Material.AIR);
        for (int x = -r; x <= r; x++) for (int z = -r; z <= r; z++) {
            double d = Math.sqrt(x * x + z * z);
            if (d > r + 0.5) continue;
            Build.set(world, cx + x, Y, cz + z, Material.GRASS_BLOCK);
            int depth = (int) Math.max(1, (r + 1 - d) * 1.4);
            for (int dy = 1; dy <= depth; dy++) Build.set(world, cx + x, Y - dy, cz + z, dy < 2 ? Material.DIRT : Material.STONE);
        }
        List<int[]> spots = new ArrayList<>();
        for (int x = -r + 1; x <= r - 1; x++) for (int z = -r + 1; z <= r - 1; z++) if (!(x == 0 && z == 0)) spots.add(new int[]{x, z});
        Collections.shuffle(spots, rnd);
        for (int i = 0; i < Math.min(lucky, spots.size()); i++) Build.set(world, cx + spots.get(i)[0], Y + 1, cz + spots.get(i)[1], LUCKY);
        if (r >= 4) Build.set(world, cx, Y + 1, cz, Material.BEACON);
    }
}
