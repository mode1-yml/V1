package com.partygames.games;

import com.partygames.PartyGames;
import com.partygames.core.Game;
import com.partygames.core.GameType;
import com.partygames.util.Build;
import com.partygames.util.Msg;
import org.bukkit.Bukkit;
import org.bukkit.Location;
import org.bukkit.Material;
import org.bukkit.Sound;
import org.bukkit.World;
import org.bukkit.block.Block;
import org.bukkit.entity.*;
import org.bukkit.event.EventHandler;
import org.bukkit.event.block.Action;
import org.bukkit.event.entity.EntityChangeBlockEvent;
import org.bukkit.event.entity.EntityDamageByEntityEvent;
import org.bukkit.event.entity.EntityDamageEvent;
import org.bukkit.event.player.PlayerInteractEvent;
import org.bukkit.event.player.PlayerMoveEvent;
import org.bukkit.inventory.EquipmentSlot;
import org.bukkit.util.Vector;

import java.util.*;

/** One trapper presses buttons to fire traps; runners try to reach the finish. */
public class Deathrun extends Game {
    private static final int Y = 64, SEG = 10, LEN = 8, FINISH_X = SEG * LEN;
    private static final String[] TRAP_NAMES = {"Floor Drop", "Arrow Storm", "Anvil Rain", "Big Push", "Lava Flood"};

    private UUID trapper;
    private final long[] cooldownUntil = new long[SEG];
    private boolean gateOpen = false;

    public Deathrun(PartyGames plugin) { super(plugin, GameType.DEATHRUN); }

    @Override protected int voidY() { return Y - 14; }

    @Override
    protected void onStart() {
        world = plugin.arenas().get("pg_deathrun", 1, Deathrun::build);
        world.setSpawnLocation(new Location(world, -4.5, Y + 8, 0.5));
        for (int i = 0; i < SEG; i++) floor(i, true);
        gate(true);
        spawnLabels();
        List<Player> ps = online();
        Player tp = ps.get(rnd.nextInt(ps.size()));
        trapper = tp.getUniqueId();
        for (Player p : ps) {
            if (p == tp) {
                p.teleport(new Location(world, -1.5, Y + 5, -4.5, -90, 30));
                Msg.title(p, "<red><b>YOU ARE THE TRAPPER", "<gray>Click the buttons to fire traps!", 5, 60, 10);
            } else {
                p.teleport(new Location(world, -5 + rnd.nextDouble() * 3, Y + 1, -1.5 + rnd.nextDouble() * 3, -90, 0));
                Msg.title(p, "<green><b>RUN!", "<gray>Reach the gold finish line", 5, 60, 10);
            }
        }
        Msg.send(online(), "<red>" + tp.getName() + "<gray> is the trapper. Runners: reach the <gold>gold finish</gold>!");
        later(100, () -> {
            gate(false);
            gateOpen = true;
            Msg.title(online(), "<green><b>GO!", "");
            Msg.sound(online(), Sound.ENTITY_ENDER_DRAGON_GROWL, 1.5f);
        });
        int mins = cfg().getInt("minutes", 4);
        timer(mins * 60 + 5, "<dark_red>Deathrun", s -> updateSidebar(s), () ->
                finish(List.of(trapper), "<red>Time's up! The trapper wins."));
    }

    // ------------------------------------------------------------------ traps

    @EventHandler
    public void button(PlayerInteractEvent e) {
        if (e.getHand() != EquipmentSlot.HAND || e.getClickedBlock() == null) return;
        if (!e.getPlayer().getUniqueId().equals(trapper)) return;
        if (e.getAction() != Action.RIGHT_CLICK_BLOCK && e.getAction() != Action.LEFT_CLICK_BLOCK) return;
        Block b = e.getClickedBlock();
        if (!b.getType().name().endsWith("_BUTTON") || b.getZ() != -6) return;
        int seg = Math.floorDiv(b.getX(), LEN);
        if (seg < 0 || seg >= SEG) return;
        e.setCancelled(true);
        if (!gateOpen) { Msg.actionBar(e.getPlayer(), "<red>Wait for the runners to start!"); return; }
        long now = System.currentTimeMillis();
        if (now < cooldownUntil[seg]) {
            Msg.actionBar(e.getPlayer(), "<red>Recharging... " + ((cooldownUntil[seg] - now) / 1000 + 1) + "s");
            return;
        }
        cooldownUntil[seg] = now + cfg().getInt("trap-cooldown", 8) * 1000L;
        fire(seg);
        Msg.actionBar(e.getPlayer(), "<green>Fired " + TRAP_NAMES[seg % 5] + "!");
        e.getPlayer().playSound(e.getPlayer().getLocation(), Sound.BLOCK_STONE_BUTTON_CLICK_ON, 1, 1);
    }

    private void fire(int seg) {
        int x0 = seg * LEN;
        Location mid = new Location(world, x0 + LEN / 2.0, Y + 2, 0.5);
        switch (seg % 5) {
            case 0 -> { // floor drop
                floor(seg, false);
                world.playSound(mid, Sound.BLOCK_PISTON_CONTRACT, 2f, 0.6f);
                later(60, () -> floor(seg, true));
            }
            case 1 -> { // arrows from the right wall
                for (int v = 0; v < 3; v++) later(v * 8L, () -> {
                    for (int x = x0 + 1; x < x0 + LEN - 1; x += 1) {
                        double y = Y + 1.2 + rnd.nextDouble() * 1.2;
                        Arrow a = world.spawnArrow(new Location(world, x + 0.5, y, 2.4), new Vector(0, 0.05, -1), 2.2f, 2f);
                        a.setDamage(30);
                        a.setPickupStatus(AbstractArrow.PickupStatus.DISALLOWED);
                        later(60, a::remove);
                    }
                    world.playSound(mid, Sound.ENTITY_ARROW_SHOOT, 2f, 1f);
                });
            }
            case 2 -> { // anvil rain
                for (int i = 0; i < 14; i++) {
                    Location l = new Location(world, x0 + 1 + rnd.nextInt(LEN - 2) + 0.5, Y + 9, -2 + rnd.nextInt(5) + 0.5);
                    later(i * 3L, () -> {
                        FallingBlock fb = world.spawn(l, FallingBlock.class, f -> {
                            f.setBlockData(Material.ANVIL.createBlockData());
                            f.setDropItem(false);
                            f.setHurtEntities(true);
                            f.setDamagePerBlock(4f);
                            f.setMaxDamage(40);
                        });
                        later(80, fb::remove);
                    });
                }
                world.playSound(mid, Sound.BLOCK_ANVIL_PLACE, 2f, 0.5f);
            }
            case 3 -> { // push everyone in the segment off the open edge
                for (Player p : runnersAlive()) {
                    double x = p.getLocation().getX();
                    if (x >= x0 && x < x0 + LEN) p.setVelocity(new Vector(0, 0.6, 1.9));
                }
                world.playSound(mid, Sound.ENTITY_WIND_CHARGE_WIND_BURST, 2f, 0.8f);
                world.spawnParticle(org.bukkit.Particle.CLOUD, mid, 40, 3, 1, 2, 0.1);
            }
            default -> { // lava flood
                for (int x = x0 + 1; x < x0 + LEN - 1; x++)
                    for (int z = -2; z <= 2; z++) world.getBlockAt(x, Y, z).setType(Material.LAVA, false);
                world.playSound(mid, Sound.BLOCK_LAVA_POP, 2f, 1f);
                later(50, () -> floor(seg, true));
            }
        }
    }

    private List<Player> runnersAlive() {
        List<Player> l = alivePlayers();
        l.removeIf(p -> p.getUniqueId().equals(trapper));
        return l;
    }

    @EventHandler
    public void anvilLand(EntityChangeBlockEvent e) {
        if (e.getEntity() instanceof FallingBlock && e.getBlock().getWorld().equals(world)) {
            e.setCancelled(true);
            e.getEntity().remove();
        }
    }

    @EventHandler
    public void deadly(EntityDamageEvent e) {
        if (!(e.getEntity() instanceof Player p) || !isAlive(p)) return;
        if (p.getUniqueId().equals(trapper)) { e.setCancelled(true); return; }
        if (e instanceof EntityDamageByEntityEvent ee && ee.getDamager() instanceof Player) { e.setCancelled(true); return; }
        switch (e.getCause()) {
            case LAVA, FIRE, FIRE_TICK, FALLING_BLOCK, PROJECTILE -> { e.setCancelled(true); onFatal(p, e.getCause(), null); }
            default -> {}
        }
    }

    @EventHandler(ignoreCancelled = true)
    public void finishLine(PlayerMoveEvent e) {
        Player p = e.getPlayer();
        if (!running || !isAlive(p) || p.getUniqueId().equals(trapper)) return;
        if (!gateOpen && e.getTo().getX() > -0.2) { e.setTo(e.getFrom()); return; }
        if (e.getTo().getX() >= FINISH_X + 1) {
            addScore(p, 1);
            finish(List.of(p.getUniqueId()), "<gold><b>" + p.getName() + "</b> <yellow>reached the finish first!");
        }
    }

    @Override
    protected void onFatal(Player p, EntityDamageEvent.DamageCause cause, Player killer) {
        Player tp = Bukkit.getPlayer(trapper);
        if (tp != null) addScore(tp, 1);
        String how = switch (cause) {
            case LAVA, FIRE, FIRE_TICK -> "was roasted";
            case FALLING_BLOCK -> "was flattened by an anvil";
            case PROJECTILE -> "was shot";
            case VOID -> "fell off";
            default -> "died";
        };
        eliminate(p, "<gray>☠ " + p.getName() + " " + how + "!");
        if (running) p.teleport(world.getSpawnLocation());
    }

    @Override
    protected void checkWin() {
        if (!running) return;
        if (runnersAlive().isEmpty()) finish(List.of(trapper), "<red>All runners died - the trapper wins!");
    }

    @Override
    protected void onLeave(Player p, boolean wasAlive) {
        if (p.getUniqueId().equals(trapper)) finish(new ArrayList<>(alive), "<gray>The trapper left - runners win!");
    }

    private void updateSidebar(int secs) {
        Player tp = Bukkit.getPlayer(trapper);
        sidebar.lines(List.of(
                "<gray>Time: <white>" + fmt(secs),
                "<gray>Trapper: <red>" + (tp != null ? tp.getName() : "-"),
                "<gray>Runners alive: <green>" + runnersAlive().size(),
                " ",
                "<gold>Reach the gold finish!"));
    }

    // ------------------------------------------------------------------ arena

    private final List<Entity> labels = new ArrayList<>();

    private void spawnLabels() {
        for (int i = 0; i < SEG; i++) {
            int xc = i * LEN + LEN / 2;
            int idx = i;
            labels.add(world.spawn(new Location(world, xc + 0.5, Y + 6.6, -6.4), TextDisplay.class, d -> {
                d.setBillboard(Display.Billboard.CENTER);
                d.setPersistent(false);
                d.text(Msg.mm("<red><b>" + (idx + 1) + "</b> <white>" + TRAP_NAMES[idx % 5]));
            }));
        }
    }

    @Override
    protected void onEnd() {
        for (Entity e : labels) e.remove();
        for (int i = 0; i < SEG; i++) floor(i, true);
    }

    private static Material floorMat(int seg) { return seg % 2 == 0 ? Material.POLISHED_ANDESITE : Material.STONE_BRICKS; }

    private void floor(int seg, boolean on) {
        int x0 = seg * LEN;
        for (int x = x0 + 1; x < x0 + LEN - 1; x++)
            for (int z = -2; z <= 2; z++) world.getBlockAt(x, Y, z).setType(on ? floorMat(seg) : Material.AIR, false);
    }

    private void gate(boolean closed) {
        Build.fill(world, 0, Y + 1, -2, 0, Y + 4, 2, closed ? Material.GLASS : Material.AIR);
    }

    private static void build(World w) {
        Build.fill(w, -12, Y - 4, -10, FINISH_X + 12, Y + 10, 6, Material.AIR);
        // start pad
        Build.fill(w, -8, Y, -2, -1, Y, 2, Material.SMOOTH_STONE);
        Build.fill(w, -9, Y + 1, -3, -9, Y + 4, 3, Material.GLASS);
        // course
        for (int s = 0; s < SEG; s++) {
            int x0 = s * LEN;
            Build.fill(w, x0, Y - 3, -2, x0 + LEN - 1, Y - 3, 2, Material.NETHERRACK);
            Build.fill(w, x0, Y - 2, -2, x0 + LEN - 1, Y - 2, 2, Material.LAVA);
            Build.fill(w, x0, Y - 3, -3, x0 + LEN - 1, Y - 1, -3, Material.NETHER_BRICKS);
            Build.fill(w, x0, Y - 3, 3, x0 + LEN - 1, Y - 1, 3, Material.NETHER_BRICKS);
            Build.fill(w, x0, Y, -2, x0 + LEN - 1, Y, 2, floorMat(s));
            // dividers between segments (thin strips of solid floor)
            Build.fill(w, x0, Y, -2, x0, Y, 2, Material.CHISELED_STONE_BRICKS);
            Build.fill(w, x0 + LEN - 1, Y, -2, x0 + LEN - 1, Y, 2, Material.CHISELED_STONE_BRICKS);
            // left wall (towards trapper) always; right wall missing on push segments
            Build.fill(w, x0, Y, -3, x0 + LEN - 1, Y + 4, -3, Material.GLASS);
            if (s % 5 != 3) Build.fill(w, x0, Y, 3, x0 + LEN - 1, Y + 4, 3, Material.GLASS);
            // trapper walkway + button
            int xc = x0 + LEN / 2;
            Build.fill(w, x0, Y + 4, -6, x0 + LEN - 1, Y + 4, -4, Material.DARK_OAK_PLANKS);
            Build.fill(w, x0, Y + 5, -3, x0 + LEN - 1, Y + 6, -3, Material.GLASS);
            Build.fill(w, x0, Y + 5, -7, x0 + LEN - 1, Y + 6, -7, Material.DARK_OAK_LOG);
            Build.set(w, xc, Y + 5, -7, Material.REDSTONE_BLOCK);
            Build.set(w, xc, Y + 5, -6, Bukkit.createBlockData("minecraft:stone_button[face=wall,facing=south]"));
            Build.set(w, x0, Y + 7, -7, Material.LANTERN);
        }
        // walkway start
        Build.fill(w, -3, Y + 4, -6, -1, Y + 4, -4, Material.DARK_OAK_PLANKS);
        Build.fill(w, -4, Y + 5, -7, -4, Y + 6, -3, Material.GLASS);
        Build.fill(w, FINISH_X, Y + 5, -7, FINISH_X, Y + 6, -3, Material.GLASS);
        // finish
        Build.fill(w, FINISH_X, Y, -2, FINISH_X + 6, Y, 2, Material.GOLD_BLOCK);
        Build.fill(w, FINISH_X, Y + 1, -3, FINISH_X + 6, Y + 4, -3, Material.GLASS);
        Build.fill(w, FINISH_X, Y + 1, 3, FINISH_X + 6, Y + 4, 3, Material.GLASS);
        Build.fill(w, FINISH_X + 7, Y + 1, -3, FINISH_X + 7, Y + 4, 3, Material.GLASS);
        for (int z = -2; z <= 2; z += 2) Build.set(w, FINISH_X + 6, Y + 1, z, Material.BEACON);
    }
}
