package com.partygames.games;

import com.partygames.PartyGames;
import com.partygames.core.Game;
import com.partygames.core.GameType;
import com.partygames.util.Build;
import com.partygames.util.Items;
import com.partygames.util.Msg;
import org.bukkit.*;
import org.bukkit.enchantments.Enchantment;
import org.bukkit.entity.*;
import org.bukkit.event.EventHandler;
import org.bukkit.event.EventPriority;
import org.bukkit.event.entity.EntityDamageByEntityEvent;
import org.bukkit.event.entity.EntityDamageEvent;
import org.bukkit.event.entity.EntityPickupItemEvent;
import org.bukkit.event.entity.EntityShootBowEvent;
import org.bukkit.event.inventory.InventoryClickEvent;
import org.bukkit.event.player.PlayerInteractEvent;
import org.bukkit.inventory.ItemStack;

import java.util.*;

/** One murderer, one detective, everyone else innocent. Find and shoot the murderer! */
public class MurderMystery extends Game {
    private static final int Y = 64, S = 22; // mansion spans -S..S
    private static final String DET_BOW = "Detective's Bow";

    private UUID murderer, detective;
    private final List<Item> golds = new ArrayList<>();
    private Item droppedBow;

    public MurderMystery(PartyGames plugin) { super(plugin, GameType.MURDER); }

    @Override protected boolean hideNameTags() { return true; }

    @Override
    protected void onStart() {
        world = plugin.arenas().get("pg_murder", 1, MurderMystery::build);
        world.setSpawnLocation(new Location(world, 0.5, Y + 12, 0.5));
        List<Player> ps = online();
        Collections.shuffle(ps, rnd);
        murderer = ps.get(0).getUniqueId();
        detective = ps.size() >= 3 ? ps.get(1).getUniqueId() : null;
        for (Player p : ps) {
            p.teleport(randomFloor().add(0, 1, 0));
            if (p.getUniqueId().equals(murderer)) {
                Msg.title(p, "<red><b>MURDERER", "<gray>Kill everyone! Sword in 10s.", 5, 70, 10);
            } else if (p.getUniqueId().equals(detective)) {
                Msg.title(p, "<aqua><b>DETECTIVE", "<gray>Find and shoot the murderer!", 5, 70, 10);
                giveDetectiveBow(p);
            } else {
                Msg.title(p, "<green><b>INNOCENT", "<gray>Survive! Collect 10 gold for a bow.", 5, 70, 10);
            }
        }
        Msg.send(online(), "<gray>Roles are secret. Nametags are hidden. Trust no one...");
        later(200, () -> {
            Player m = Bukkit.getPlayer(murderer);
            if (m != null) {
                m.getInventory().setItem(1, Items.model(Items.of(Material.IRON_SWORD, "<red><b>Knife", "Hit someone to kill them"), "knife"));
                Msg.actionBar(m, "<red>You got your knife! (slot 2)");
                Msg.sound(m, Sound.ITEM_ARMOR_EQUIP_IRON, 1f);
            }
        });
        every(100, 160, this::spawnGold);
        every(0, 20, this::roleBars);
        int mins = cfg().getInt("minutes", 5);
        timer(mins * 60, "<red>Murder Mystery", s -> updateSidebar(s), () ->
                finish(innocentsAll(), "<green>Time's up - the innocents survived!"));
    }

    private void giveDetectiveBow(Player p) {
        ItemStack bow = Items.of(Material.BOW, "<aqua><b>" + DET_BOW, "Infinite arrows - 3s reload");
        bow.addUnsafeEnchantment(Enchantment.INFINITY, 1);
        p.getInventory().setItem(0, bow);
        p.getInventory().setItem(8, new ItemStack(Material.ARROW));
    }

    private void roleBars() {
        for (Player p : alivePlayers()) {
            int gold = count(p, Material.GOLD_INGOT);
            String role = p.getUniqueId().equals(murderer) ? "<red><b>MURDERER" : p.getUniqueId().equals(detective) ? "<aqua><b>DETECTIVE" : "<green><b>INNOCENT";
            Msg.actionBar(p, role + " <dark_gray>| <gold>Gold: " + gold + "/10");
        }
    }

    private static int count(Player p, Material m) {
        int n = 0;
        for (ItemStack it : p.getInventory().getContents()) if (it != null && it.getType() == m) n += it.getAmount();
        return n;
    }

    private void spawnGold() {
        golds.removeIf(i -> !i.isValid());
        if (golds.size() >= 14) return;
        for (int i = 0; i < 3; i++) {
            Item it = world.dropItem(randomFloor().add(0, 1.2, 0), new ItemStack(Material.GOLD_INGOT));
            it.setVelocity(new org.bukkit.util.Vector());
            it.setUnlimitedLifetime(true);
            golds.add(it);
        }
    }

    private Location randomFloor() {
        for (int tries = 0; tries < 50; tries++) {
            int x = rnd.nextInt(2 * S - 3) - S + 2, z = rnd.nextInt(2 * S - 3) - S + 2;
            if (world.getBlockAt(x, Y + 1, z).getType().isAir() && world.getBlockAt(x, Y + 2, z).getType().isAir())
                return new Location(world, x + 0.5, Y, z + 0.5);
        }
        return new Location(world, 0.5, Y, 0.5);
    }

    @EventHandler
    public void pickup(EntityPickupItemEvent e) {
        if (!(e.getEntity() instanceof Player p) || !isPlaying(p)) return;
        if (!isAlive(p)) { e.setCancelled(true); return; }
        ItemStack st = e.getItem().getItemStack();
        boolean isM = p.getUniqueId().equals(murderer);
        if (st.getType() == Material.BOW && Items.name(st).contains(DET_BOW)) {
            if (isM) { e.setCancelled(true); return; }
            e.setCancelled(true);
            e.getItem().remove();
            droppedBow = null;
            detective = p.getUniqueId();
            giveDetectiveBow(p);
            Msg.send(online(), "<aqua>Someone picked up the detective's bow!");
            Msg.title(p, "<aqua><b>YOU HAVE THE BOW", "<gray>Shoot the murderer!", 0, 50, 10);
            return;
        }
        if (st.getType() == Material.GOLD_INGOT) {
            if (isM) { e.setCancelled(true); return; }
            later(1, () -> {
                if (count(p, Material.GOLD_INGOT) >= 10 && isAlive(p)) {
                    p.getInventory().removeItem(new ItemStack(Material.GOLD_INGOT, 10));
                    p.getInventory().addItem(Items.of(Material.BOW, "<yellow>Hero Bow", "One shot - make it count!"), new ItemStack(Material.ARROW));
                    Msg.title(p, "<yellow><b>BOW UNLOCKED", "<gray>You have one arrow", 0, 40, 10);
                    Msg.sound(p, Sound.ENTITY_PLAYER_LEVELUP, 1.2f);
                }
            });
        }
    }

    @EventHandler
    public void shoot(EntityShootBowEvent e) {
        if (e.getEntity() instanceof Player p && isAlive(p) && p.getUniqueId().equals(detective))
            later(1, () -> p.setCooldown(Material.BOW, 60));
    }

    @EventHandler(priority = EventPriority.LOW)
    public void damage(EntityDamageEvent e) {
        if (!(e.getEntity() instanceof Player v) || !isPlaying(v)) return;
        e.setCancelled(true);
        if (!isAlive(v) || !running || !(e instanceof EntityDamageByEntityEvent ee)) return;
        if (ee.getDamager() instanceof Player att && isAlive(att)) {
            if (att.getUniqueId().equals(murderer) && att.getInventory().getItemInMainHand().getType() == Material.IRON_SWORD) {
                kill(v, att, "was stabbed");
            }
        } else if (ee.getDamager() instanceof Arrow arrow && arrow.getShooter() instanceof Player shooter && isAlive(shooter)) {
            arrow.remove();
            if (shooter == v) return;
            if (v.getUniqueId().equals(murderer)) {
                addScore(shooter, 1);
                kill(v, shooter, "was shot");
                return;
            }
            kill(v, shooter, "was shot");
            if (!shooter.getUniqueId().equals(murderer) && running) {
                Msg.send(online(), "<red>" + shooter.getName() + " shot an innocent and died of guilt!");
                kill(shooter, null, "shot an innocent");
            }
        }
    }

    private void kill(Player v, Player killer, String how) {
        if (!isAlive(v)) return;
        if (killer != null && killer.getUniqueId().equals(murderer)) addScore(killer, 1);
        Location at = v.getLocation();
        world.playSound(at, Sound.ENTITY_PLAYER_HURT, 1.2f, 0.8f);
        world.spawnParticle(Particle.DUST, at.clone().add(0, 1, 0), 40, .3, .6, .3, new Particle.DustOptions(Color.RED, 1.5f));
        if (v.getUniqueId().equals(detective)) {
            detective = null;
            droppedBow = world.dropItem(at.clone().add(0, 0.5, 0), Items.of(Material.BOW, "<aqua><b>" + DET_BOW));
            droppedBow.setGlowing(true);
            droppedBow.setUnlimitedLifetime(true);
            Msg.send(online(), "<aqua>The detective has fallen! Their bow is on the floor...");
        }
        eliminate(v, "<gray>☠ Someone " + how + "...");
        if (running) Msg.send(v, "<gray>You " + how + (killer != null ? " by <red>" + killer.getName() : "") + ".");
    }

    @Override
    protected void checkWin() {
        if (!running) return;
        if (!alive.contains(murderer)) {
            finish(innocentsAll(), "<green>The murderer was stopped! Innocents win!");
            return;
        }
        long others = alive.stream().filter(u -> !u.equals(murderer)).count();
        if (others == 0) finish(List.of(murderer), "<red>The murderer (" + Bukkit.getOfflinePlayer(murderer).getName() + ") killed everyone!");
    }

    private List<UUID> innocentsAll() {
        List<UUID> l = new ArrayList<>(players);
        l.remove(murderer);
        return l;
    }

    @EventHandler
    public void noArmorMove(InventoryClickEvent e) {
        if (e.getWhoClicked() instanceof Player p && isPlaying(p) && e.getSlotType() == org.bukkit.event.inventory.InventoryType.SlotType.ARMOR) e.setCancelled(true);
    }

    @EventHandler
    public void noUse(PlayerInteractEvent e) {
        if (!isPlaying(e.getPlayer()) || e.getClickedBlock() == null) return;
        Material m = e.getClickedBlock().getType();
        if (m == Material.BARREL || m == Material.CRAFTING_TABLE || m == Material.CAULDRON || m.name().startsWith("POTTED_"))
            e.setUseInteractedBlock(org.bukkit.event.Event.Result.DENY);
    }

    @Override
    protected void onEnd() {
        Player m = Bukkit.getPlayer(murderer);
        Msg.send(online(), "<gray>The murderer was <red>" + (m != null ? m.getName() : Bukkit.getOfflinePlayer(murderer).getName()) + "<gray>.");
        for (Item i : golds) i.remove();
        if (droppedBow != null) droppedBow.remove();
        for (Entity e : world.getEntities()) if (e instanceof Item || e instanceof Arrow) e.remove();
    }

    private void updateSidebar(int secs) {
        sidebar.lines(List.of(
                "<gray>Time left: <white>" + fmt(secs),
                "<gray>Alive: <green>" + alive.size(),
                "<gray>Detective: " + (detective != null && alive.contains(detective) ? "<aqua>Alive" : "<red>Bow dropped!"),
                " ",
                "<dark_gray>Roles are secret"));
    }

    @Override
    protected void onLeave(Player p, boolean wasAlive) {
        if (p.getUniqueId().equals(detective) && wasAlive) {
            detective = null;
            droppedBow = world.dropItem(p.getLocation(), Items.of(Material.BOW, "<aqua><b>" + DET_BOW));
            droppedBow.setGlowing(true);
        }
    }

    // ------------------------------------------------------------------ arena: a one-floor mansion

    private static void build(World w) {
        Build.fill(w, -S - 3, Y - 2, -S - 3, S + 3, Y + 14, S + 3, Material.AIR);
        Build.fill(w, -S, Y - 1, -S, S, Y - 1, S, Material.STONE);
        // floors per room (3x3 grid of rooms)
        Material[] floors = {Material.OAK_PLANKS, Material.SPRUCE_PLANKS, Material.BIRCH_PLANKS, Material.POLISHED_ANDESITE,
                Material.DARK_OAK_PLANKS, Material.RED_CARPET, Material.STONE_BRICKS, Material.CHERRY_PLANKS, Material.SMOOTH_STONE};
        int cell = (2 * S) / 3;
        for (int rx = 0; rx < 3; rx++) for (int rz = 0; rz < 3; rz++) {
            int x1 = -S + rx * cell, z1 = -S + rz * cell;
            Material f = floors[rx * 3 + rz];
            if (f == Material.RED_CARPET) { Build.fill(w, x1, Y, z1, x1 + cell, Y, z1 + cell, Material.OAK_PLANKS); Build.fill(w, x1 + 2, Y + 1, z1 + 2, x1 + cell - 2, Y + 1, z1 + cell - 2, Material.RED_CARPET); }
            else Build.fill(w, x1, Y, z1, x1 + cell, Y, z1 + cell, f);
        }
        // outer walls + ceiling
        Build.walls(w, -S, Y, -S, S, Y + 6, S, Material.STONE_BRICKS);
        Build.fill(w, -S, Y + 6, -S, S, Y + 6, S, Material.DARK_OAK_PLANKS);
        for (int x = -S + 3; x < S; x += 5) for (int z = -S + 3; z < S; z += 5) Build.set(w, x, Y + 6, z, Material.GLOWSTONE);
        // windows
        for (int i = -S + 3; i < S - 2; i += 4) {
            Build.fill(w, i, Y + 2, -S, i + 1, Y + 3, -S, Material.GLASS_PANE);
            Build.fill(w, i, Y + 2, S, i + 1, Y + 3, S, Material.GLASS_PANE);
            Build.fill(w, -S, Y + 2, i, -S, Y + 3, i + 1, Material.GLASS_PANE);
            Build.fill(w, S, Y + 2, i, S, Y + 3, i + 1, Material.GLASS_PANE);
        }
        // inner walls with doorways
        for (int k = 1; k < 3; k++) {
            int c = -S + k * cell;
            Build.fill(w, c, Y + 1, -S, c, Y + 5, S, Material.STRIPPED_DARK_OAK_LOG);
            Build.fill(w, -S, Y + 1, c, S, Y + 5, c, Material.STRIPPED_DARK_OAK_LOG);
            for (int r = 0; r < 3; r++) {
                int mid = -S + r * cell + cell / 2;
                Build.fill(w, c, Y + 1, mid - 1, c, Y + 3, mid + 1, Material.AIR);
                Build.fill(w, mid - 1, Y + 1, c, mid + 1, Y + 3, c, Material.AIR);
            }
        }
        // furniture
        Random r = new Random(7);
        for (int rx = 0; rx < 3; rx++) for (int rz = 0; rz < 3; rz++) {
            int x1 = -S + rx * cell + 1, z1 = -S + rz * cell + 1, x2 = x1 + cell - 2, z2 = z1 + cell - 2;
            // bookshelves along one wall
            if ((rx + rz) % 2 == 0) Build.fill(w, x1, Y + 1, z1, x1, Y + 3, z1 + 4, Material.BOOKSHELF);
            // table with chairs
            int tx = (x1 + x2) / 2 + r.nextInt(3) - 1, tz = (z1 + z2) / 2 + r.nextInt(3) - 1;
            if (rx == 1 && rz == 1) tx = x1 + 3;
            Build.set(w, tx, Y + 1, tz, Material.OAK_FENCE);
            Build.set(w, tx, Y + 2, tz, Material.OAK_PRESSURE_PLATE);
            Build.set(w, tx + 1, Y + 1, tz, Material.OAK_STAIRS);
            Build.set(w, tx - 1, Y + 1, tz, Material.OAK_STAIRS);
            // corner decorations
            Build.set(w, x2, Y + 1, z2, Material.POTTED_FERN);
            Build.set(w, x2, Y + 1, z1, Material.BARREL);
            Build.set(w, x2 - 1, Y + 1, z1, Material.CRAFTING_TABLE);
            if (r.nextBoolean()) Build.set(w, x1 + 2, Y + 1, z2, Material.CAULDRON);
            Build.set(w, x1, Y + 1, z2, Material.LANTERN);
        }
    }
}
