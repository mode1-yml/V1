package com.partygames.games;

import com.partygames.PartyGames;
import com.partygames.core.Game;
import com.partygames.core.GameType;
import com.partygames.util.Build;
import com.partygames.util.Items;
import com.partygames.util.Msg;
import org.bukkit.*;
import org.bukkit.block.Block;
import org.bukkit.entity.BlockDisplay;
import org.bukkit.entity.Player;
import org.bukkit.event.EventHandler;
import org.bukkit.event.EventPriority;
import org.bukkit.event.block.Action;
import org.bukkit.event.entity.EntityDamageByEntityEvent;
import org.bukkit.event.entity.EntityDamageEvent;
import org.bukkit.event.player.PlayerInteractEvent;
import org.bukkit.event.player.PlayerMoveEvent;
import org.bukkit.inventory.EquipmentSlot;
import org.bukkit.potion.PotionEffect;
import org.bukkit.potion.PotionEffectType;

import java.util.*;

/** Prop hunt: hiders become blocks, seekers hunt them. Caught hiders join the seekers. */
public class HideAndSeek extends Game {
    private static final int Y = 64, S = 30;
    private static final Material[] DISGUISES = {Material.HAY_BLOCK, Material.PUMPKIN, Material.MELON, Material.BARREL,
            Material.BOOKSHELF, Material.CRAFTING_TABLE, Material.OAK_LEAVES, Material.OAK_LOG, Material.COBBLESTONE,
            Material.OAK_PLANKS, Material.MOSSY_COBBLESTONE, Material.FURNACE, Material.COMPOSTER, Material.SMOKER,
            Material.SPRUCE_PLANKS, Material.STONE_BRICKS, Material.WHITE_WOOL, Material.CARVED_PUMPKIN, Material.TARGET};

    private final Set<UUID> seekers = new HashSet<>(), hiders = new HashSet<>(), originalSeekers = new HashSet<>();
    private final Map<UUID, BlockDisplay> disguise = new HashMap<>();
    private final Map<UUID, Material> disguiseType = new HashMap<>();
    private final Map<UUID, Location> lastPos = new HashMap<>();
    private final Map<UUID, Integer> still = new HashMap<>();
    private final Map<UUID, Integer> hits = new HashMap<>();
    /** Where a solid hider shows a fake block (works for Bedrock players too, who may not see block displays). */
    private final Map<UUID, Location> solidAt = new HashMap<>();
    private boolean seeking = false;

    public HideAndSeek(PartyGames plugin) { super(plugin, GameType.HIDESEEK); }

    @Override protected boolean hideNameTags() { return true; }

    @Override
    protected void onStart() {
        world = plugin.arenas().get("pg_hideseek", 1, HideAndSeek::build);
        world.setSpawnLocation(new Location(world, 0.5, Y + 15, 0.5));
        List<Player> ps = online();
        Collections.shuffle(ps, rnd);
        int nSeek = ps.size() >= 7 ? 2 : 1;
        for (int i = 0; i < ps.size(); i++) {
            Player p = ps.get(i);
            if (i < nSeek) {
                seekers.add(p.getUniqueId());
                originalSeekers.add(p.getUniqueId());
                p.teleport(new Location(world, 0.5, Y + 21, 0.5));
                p.addPotionEffect(new PotionEffect(PotionEffectType.BLINDNESS, 20 * 40, 0, false, false));
                Msg.title(p, "<red><b>SEEKER", "<gray>Wait in the cage... then find the blocks!", 5, 60, 10);
            } else {
                hiders.add(p.getUniqueId());
                hits.put(p.getUniqueId(), 3);
                p.teleport(new Location(world, rnd.nextInt(20) - 10 + 0.5, Y + 1, rnd.nextInt(20) - 10 + 0.5));
                makeBlock(p, DISGUISES[rnd.nextInt(DISGUISES.length)]);
                Msg.title(p, "<green><b>HIDER", "<gray>Right-click a block (empty hand) to copy it. Stand still to go solid!", 5, 80, 10);
            }
        }
        Msg.send(online(), "<green>Hiders<gray>: right-click blocks with an <white>empty hand</white> to change disguise. "
                + "Stand still for 3s to snap into place. <red>Seekers<gray> are released soon!");
        int hide = cfg().getInt("hide-seconds", 30);
        int mins = cfg().getInt("minutes", 5);
        timer(hide, "<green>Hide!", s -> updateSidebar(s), () -> {
            seeking = true;
            for (UUID u : seekers) releaseSeeker(Bukkit.getPlayer(u));
            Msg.title(online(), "<red><b>READY OR NOT...", "<gray>Seekers are out!");
            Msg.sound(online(), Sound.ENTITY_ENDER_DRAGON_GROWL, 1f);
            timer(mins * 60, "<red>Seeking", this::updateSidebar, () -> finish(new ArrayList<>(hiders), "<green>Time's up - the hiders win!"));
            every(20 * 45, 20 * 45, this::taunt);
        });
        every(0, 1, this::follow);
    }

    private void releaseSeeker(Player p) {
        if (p == null) return;
        p.removePotionEffect(PotionEffectType.BLINDNESS);
        p.teleport(new Location(world, 0.5, Y + 1, 0.5));
        p.getInventory().setItem(0, Items.model(Items.of(Material.IRON_SWORD, "<red><b>Seeker Sword", "Hit hiders 3 times to catch them"), "seeker"));
    }

    private void makeBlock(Player p, Material m) {
        UUID u = p.getUniqueId();
        disguiseType.put(u, m);
        p.addPotionEffect(new PotionEffect(PotionEffectType.INVISIBILITY, PotionEffect.INFINITE_DURATION, 0, false, false, false));
        BlockDisplay d = disguise.get(u);
        if (d == null || !d.isValid()) {
            d = world.spawn(p.getLocation(), BlockDisplay.class, bd -> {
                bd.setPersistent(false);
                bd.setTeleportDuration(1);
            });
            disguise.put(u, d);
            p.hideEntity(plugin, d); // don't block your own view
        }
        unsolid(u);
        d.setBlock(m.createBlockData());
        still.put(u, 0);
        Msg.actionBar(p, "<green>You are now: <white>" + m.name().toLowerCase().replace('_', ' '));
    }

    private void follow() {
        for (UUID u : new ArrayList<>(hiders)) {
            Player p = Bukkit.getPlayer(u);
            BlockDisplay d = disguise.get(u);
            if (p == null || d == null) continue;
            Location now = p.getLocation();
            Location prev = lastPos.get(u);
            boolean moved = prev == null || prev.distanceSquared(now) > 0.0004;
            lastPos.put(u, now.clone());
            int s = moved ? 0 : still.getOrDefault(u, 0) + 1;
            still.put(u, s);
            Location target;
            if (s >= 60) target = new Location(world, now.getBlockX(), now.getBlockY(), now.getBlockZ());
            else target = new Location(world, now.getX() - 0.5, now.getY(), now.getZ() - 0.5);
            if (s == 0 && solidAt.containsKey(u)) unsolid(u);
            if (s == 60) {
                Msg.actionBar(p, "<aqua>🔒 You are solid - don't move!");
                p.playSound(now, Sound.BLOCK_STONE_PLACE, 0.6f, 1.5f);
                Location b = target.clone();
                if (b.getBlock().getType().isAir()) {
                    solidAt.put(u, b);
                    d.setBlock(Material.AIR.createBlockData()); // the fake block replaces the display
                    for (Player o : online()) if (o != p) o.sendBlockChange(b, disguiseType.get(u).createBlockData());
                }
            }
            if (d.getLocation().distanceSquared(target) > 0.0001) d.teleport(target);
        }
    }

    @EventHandler
    public void changeDisguise(PlayerInteractEvent e) {
        Player p = e.getPlayer();
        if (e.getHand() != EquipmentSlot.HAND || !hiders.contains(p.getUniqueId())) return;
        if (e.getAction() != Action.RIGHT_CLICK_BLOCK || e.getClickedBlock() == null) return;
        e.setCancelled(true);
        Material m = e.getClickedBlock().getType();
        if (Arrays.asList(DISGUISES).contains(m)) makeBlock(p, m);
        else Msg.actionBar(p, "<red>You can't disguise as that.");
    }

    @EventHandler(priority = EventPriority.LOW)
    public void hit(EntityDamageEvent e) {
        if (!(e.getEntity() instanceof Player v) || !isPlaying(v)) return;
        e.setCancelled(true);
        if (!running || !seeking || !(e instanceof EntityDamageByEntityEvent ee)) return;
        if (!(ee.getDamager() instanceof Player att) || !seekers.contains(att.getUniqueId()) || !hiders.contains(v.getUniqueId())) return;
        int left = hits.merge(v.getUniqueId(), -1, Integer::sum);
        world.playSound(v.getLocation(), Sound.ENTITY_PLAYER_HURT, 1f, 1.2f);
        world.spawnParticle(Particle.CRIT, v.getLocation().add(0, 0.5, 0), 15, .3, .3, .3, .1);
        still.put(v.getUniqueId(), 0);
        if (left <= 0) caught(v, att);
        else Msg.actionBar(att, "<yellow>Hit! <white>" + left + "</white> more");
    }

    /** Remove a hider's fake block and show the moving display again. */
    private void unsolid(UUID u) {
        Location b = solidAt.remove(u);
        if (b == null) return;
        for (Player o : online()) o.sendBlockChange(b, b.getBlock().getBlockData());
        BlockDisplay d = disguise.get(u);
        Material m = disguiseType.get(u);
        if (d != null && m != null) d.setBlock(m.createBlockData());
    }

    private void caught(Player v, Player by) {
        UUID u = v.getUniqueId();
        unsolid(u);
        hiders.remove(u);
        seekers.add(u);
        BlockDisplay d = disguise.remove(u);
        if (d != null) d.remove();
        v.removePotionEffect(PotionEffectType.INVISIBILITY);
        if (by != null) addScore(by, 1);
        Msg.send(online(), "<red>" + v.getName() + " was found" + (by != null ? " by " + by.getName() : "") + "! <gray>They are now a seeker.");
        Msg.title(v, "<red><b>FOUND!", "<gray>Now help find the others", 5, 40, 10);
        v.getInventory().setItem(0, Items.model(Items.of(Material.IRON_SWORD, "<red><b>Seeker Sword"), "seeker"));
        checkWin();
    }

    @EventHandler(ignoreCancelled = true)
    public void cage(PlayerMoveEvent e) {
        if (!seeking && seekers.contains(e.getPlayer().getUniqueId())) {
            Location f = e.getFrom(), t = e.getTo();
            if (f.getX() != t.getX() || f.getZ() != t.getZ()) {
                Location k = f.clone(); k.setYaw(t.getYaw()); k.setPitch(t.getPitch()); e.setTo(k);
            }
        }
    }

    private void taunt() {
        for (UUID u : hiders) {
            Player p = Bukkit.getPlayer(u);
            if (p == null) continue;
            world.playSound(p.getLocation(), Sound.ENTITY_CAT_AMBIENT, 1.2f, 1.2f);
            world.spawnParticle(Particle.NOTE, p.getLocation().add(0, 1.3, 0), 3, .2, .2, .2, 1);
        }
        Msg.send(online(), "<gray>🔔 The hiders made a sound...");
    }

    @Override
    protected void checkWin() {
        if (!running) return;
        if (hiders.isEmpty()) finish(new ArrayList<>(seekers), "<red>Every hider was found - seekers win!");
        else if (seekers.stream().noneMatch(alive::contains)) finish(new ArrayList<>(hiders), "<gray>No seekers left - hiders win!");
    }

    @Override
    protected void onLeave(Player p, boolean wasAlive) {
        unsolid(p.getUniqueId());
        hiders.remove(p.getUniqueId());
        seekers.remove(p.getUniqueId());
        BlockDisplay d = disguise.remove(p.getUniqueId());
        if (d != null) d.remove();
        p.removePotionEffect(PotionEffectType.INVISIBILITY);
    }

    @Override
    protected void onEnd() {
        for (UUID u : new ArrayList<>(solidAt.keySet())) unsolid(u);
        for (BlockDisplay d : disguise.values()) d.remove();
        disguise.clear();
        for (UUID u : hiders) score.merge(u, 1, Integer::sum); // surviving counts as a point
    }

    private void updateSidebar(int secs) {
        sidebar.lines(List.of(
                "<gray>" + (seeking ? "Time left" : "Hiding") + ": <white>" + fmt(secs),
                "<green>Hiders: " + hiders.size(),
                "<red>Seekers: " + seekers.size(),
                " ",
                "<dark_gray>Empty hand + right-click",
                "<dark_gray>a block to copy it"));
    }

    // ------------------------------------------------------------------ arena: village

    private static void build(World w) {
        Build.fill(w, -S - 2, Y - 3, -S - 2, S + 2, Y + 25, S + 2, Material.AIR);
        Build.fill(w, -S, Y - 2, -S, S, Y - 1, S, Material.DIRT);
        Build.fill(w, -S, Y, -S, S, Y, S, Material.GRASS_BLOCK);
        Build.walls(w, -S - 1, Y, -S - 1, S + 1, Y + 10, S + 1, Material.BARRIER);
        // paths
        Build.fill(w, -S, Y, -1, S, Y, 1, Material.DIRT_PATH);
        Build.fill(w, -1, Y, -S, 1, Y, S, Material.DIRT_PATH);
        Random r = new Random(11);
        int[][] houses = {{-22, -22}, {-8, -22}, {10, -22}, {-22, 8}, {12, 10}, {-8, 12}, {16, -8}, {-24, -6}};
        Material[] walls = {Material.OAK_PLANKS, Material.SPRUCE_PLANKS, Material.COBBLESTONE, Material.STONE_BRICKS};
        for (int[] h : houses) house(w, h[0], h[1], 7 + r.nextInt(3), 6 + r.nextInt(3), walls[r.nextInt(walls.length)], r);
        // well in the middle
        Build.walls(w, -2, Y + 1, -2, 2, Y + 1, 2, Material.COBBLESTONE);
        Build.fill(w, -1, Y, -1, 1, Y, 1, Material.WATER);
        Build.set(w, -2, Y + 2, -2, Material.OAK_FENCE); Build.set(w, 2, Y + 2, 2, Material.OAK_FENCE);
        Build.set(w, -2, Y + 2, 2, Material.OAK_FENCE); Build.set(w, 2, Y + 2, -2, Material.OAK_FENCE);
        Build.fill(w, -2, Y + 3, -2, 2, Y + 3, 2, Material.OAK_SLAB);
        // trees and props
        for (int i = 0; i < 14; i++) {
            int x = r.nextInt(2 * S - 6) - S + 3, z = r.nextInt(2 * S - 6) - S + 3;
            if (w.getBlockAt(x, Y + 1, z).getType().isAir() && w.getBlockAt(x, Y, z).getType() == Material.GRASS_BLOCK) Build.tree(w, x, Y + 1, z);
        }
        Material[] props = {Material.HAY_BLOCK, Material.HAY_BLOCK, Material.PUMPKIN, Material.MELON, Material.BARREL,
                Material.COMPOSTER, Material.OAK_LOG, Material.MOSSY_COBBLESTONE, Material.CARVED_PUMPKIN, Material.TARGET,
                Material.WHITE_WOOL, Material.COBBLESTONE};
        for (int i = 0; i < 110; i++) {
            int x = r.nextInt(2 * S - 2) - S + 1, z = r.nextInt(2 * S - 2) - S + 1;
            Block b = w.getBlockAt(x, Y + 1, z);
            if (b.getType().isAir() && w.getBlockAt(x, Y, z).getType() != Material.WATER) {
                b.setType(props[r.nextInt(props.length)], false);
                if (r.nextInt(4) == 0 && w.getBlockAt(x, Y + 2, z).getType().isAir()) w.getBlockAt(x, Y + 2, z).setType(props[r.nextInt(props.length)], false);
            }
        }
        // farm
        Build.fill(w, 18, Y, 18, 26, Y, 26, Material.FARMLAND);
        Build.fill(w, 18, Y + 1, 18, 26, Y + 1, 26, Material.WHEAT);
        Build.fill(w, 22, Y, 18, 22, Y, 26, Material.WATER);
        Build.fill(w, 22, Y + 1, 18, 22, Y + 1, 26, Material.AIR);
        // seeker cage high above the village
        Build.room(w, -2, Y + 20, -2, 2, Y + 24, 2, Material.GLASS, Material.GLASS, Material.GLASS);
    }

    private static void house(World w, int x, int z, int sx, int sz, Material wall, Random r) {
        Build.room(w, x, Y, z, x + sx, Y + 4, z + sz, Material.OAK_PLANKS, wall, Material.OAK_PLANKS);
        Build.fill(w, x - 1, Y + 5, z - 1, x + sx + 1, Y + 5, z + sz + 1, Material.DARK_OAK_SLAB);
        // corners
        for (int[] c : new int[][]{{x, z}, {x + sx, z}, {x, z + sz}, {x + sx, z + sz}}) Build.fill(w, c[0], Y + 1, c[1], c[0], Y + 4, c[1], Material.OAK_LOG);
        // door + windows
        int dx = x + sx / 2;
        Build.fill(w, dx, Y + 1, z + sz, dx, Y + 2, z + sz, Material.AIR);
        Build.fill(w, x, Y + 2, z + sz / 2, x, Y + 3, z + sz / 2, Material.GLASS_PANE);
        Build.fill(w, x + sx, Y + 2, z + sz / 2, x + sx, Y + 3, z + sz / 2, Material.GLASS_PANE);
        // interior
        Material[] inside = {Material.CRAFTING_TABLE, Material.FURNACE, Material.BOOKSHELF, Material.BARREL, Material.SMOKER, Material.COMPOSTER};
        for (int i = 0; i < 5; i++) {
            int ix = x + 1 + r.nextInt(sx - 1), iz = z + 1 + r.nextInt(sz - 2);
            Build.set(w, ix, Y + 1, iz, inside[r.nextInt(inside.length)]);
        }
        Build.set(w, x + 1, Y + 3, z + 1, Material.LANTERN);
    }
}
