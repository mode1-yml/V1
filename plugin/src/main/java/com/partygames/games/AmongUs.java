package com.partygames.games;

import com.partygames.PartyGames;
import com.partygames.core.Game;
import com.partygames.core.GameType;
import com.partygames.util.Build;
import com.partygames.util.Gui;
import com.partygames.util.Items;
import com.partygames.util.Msg;
import net.kyori.adventure.bossbar.BossBar;
import org.bukkit.*;
import org.bukkit.block.Block;
import org.bukkit.entity.*;
import org.bukkit.event.EventHandler;
import org.bukkit.event.EventPriority;
import org.bukkit.event.block.Action;
import org.bukkit.event.entity.EntityDamageByEntityEvent;
import org.bukkit.event.entity.EntityDamageEvent;
import org.bukkit.event.inventory.InventoryClickEvent;
import org.bukkit.event.player.*;
import org.bukkit.inventory.EquipmentSlot;
import org.bukkit.inventory.ItemStack;
import org.bukkit.inventory.meta.LeatherArmorMeta;
import org.bukkit.persistence.PersistentDataType;
import org.bukkit.potion.PotionEffect;
import org.bukkit.potion.PotionEffectType;
import org.bukkit.scheduler.BukkitTask;

import java.util.*;

/**
 * Among Us: crewmates do task mini-games at stations, impostors kill and vent.
 * Bodies can be reported and the emergency button calls a meeting where everyone votes.
 */
public class AmongUs extends Game {
    private static final int Y = 64;

    private enum Task { WIRES, TIMING, CLICKS, CLEAN }

    private record Room(String name, int x1, int z1, int x2, int z2, Material station, String taskName, Task task, boolean vent) {
        int cx() { return (x1 + x2) / 2; }
        int cz() { return (z1 + z2) / 2; }
        Location stationLoc(World w) {
            return name.equals("Cafeteria") ? new Location(w, x1 + 3, Y + 1, z1 + 3) : new Location(w, cx(), Y + 1, cz());
        }
        Location ventLoc(World w) { return new Location(w, x1 + 2, Y + 1, z2 - 2); }
    }

    private static final Room[] ROOMS = {
            new Room("Cafeteria", -8, -8, 8, 8, Material.COMPOSTER, "Empty Garbage", Task.CLEAN, false),
            new Room("Navigation", -6, -30, 6, -18, Material.LODESTONE, "Chart Course", Task.TIMING, true),
            new Room("Reactor", 18, -30, 30, -18, Material.TARGET, "Start Reactor", Task.WIRES, true),
            new Room("Electrical", 18, -6, 30, 6, Material.OBSERVER, "Fix Wiring", Task.WIRES, true),
            new Room("Storage", -6, 18, 6, 30, Material.BARREL, "Fuel Engines", Task.CLICKS, true),
            new Room("Admin", -30, 18, -18, 30, Material.CARTOGRAPHY_TABLE, "Swipe Card", Task.TIMING, true),
            new Room("Medbay", -30, -6, -18, 6, Material.BREWING_STAND, "Submit Scan", Task.CLICKS, true),
    };
    // vent cycle: Navigation -> Reactor -> Electrical -> Storage -> Admin -> Medbay -> Navigation
    private static final int[] VENT_ORDER = {1, 2, 3, 4, 5, 6};

    private static final Color[] COLORS = {Color.RED, Color.BLUE, Color.GREEN, Color.YELLOW, Color.ORANGE, Color.BLACK,
            Color.WHITE, Color.PURPLE, Color.fromRGB(0x7f4f24), Color.AQUA, Color.LIME, Color.fromRGB(0xff69b4)};
    private static final String[] COLOR_NAMES = {"Red", "Blue", "Green", "Yellow", "Orange", "Black", "White", "Purple", "Brown", "Cyan", "Lime", "Pink"};

    private enum Phase { PLAY, MEETING, VOTING }

    private volatile Phase phase = Phase.PLAY;
    private final Set<UUID> impostors = new HashSet<>();
    private final Map<UUID, List<Integer>> tasks = new HashMap<>();   // room indexes
    private final Map<UUID, Set<Integer>> doneTasks = new HashMap<>();
    private final Map<UUID, Long> killReady = new HashMap<>();
    private final Map<UUID, Integer> emergencies = new HashMap<>();
    private final Map<UUID, Long> ventReady = new HashMap<>();
    private final Map<UUID, UUID> votes = new HashMap<>();
    private final List<ArmorStand> bodies = new ArrayList<>();
    private final List<Entity> labels = new ArrayList<>();
    private final Map<UUID, BukkitTask> guiTasks = new HashMap<>();
    private int totalTasks, doneCount;
    private long sabotageReady, meetingAllowedAt;
    private BossBar taskBar;
    private NamespacedKey bodyKey;

    public AmongUs(PartyGames plugin) { super(plugin, GameType.AMONGUS); }

    @Override
    protected void onStart() {
        bodyKey = new NamespacedKey(plugin, "body");
        world = plugin.arenas().get("pg_amongus", 1, AmongUs::build);
        world.setSpawnLocation(new Location(world, 0.5, Y + 2, 0.5));
        List<Player> ps = online();
        Collections.shuffle(ps, rnd);
        int nImp = ps.size() >= 8 ? 2 : 1;
        long cd = cfg().getInt("kill-cooldown", 25) * 1000L;
        taskBar = BossBar.bossBar(Msg.mm("<green>Tasks"), 0f, BossBar.Color.GREEN, BossBar.Overlay.NOTCHED_10);
        for (int i = 0; i < ps.size(); i++) {
            Player p = ps.get(i);
            UUID u = p.getUniqueId();
            dress(p, i % COLORS.length);
            emergencies.put(u, 1);
            List<Integer> idx = new ArrayList<>(List.of(0, 1, 2, 3, 4, 5, 6));
            Collections.shuffle(idx, rnd);
            tasks.put(u, new ArrayList<>(idx.subList(0, 4)));
            doneTasks.put(u, new HashSet<>());
            if (i < nImp) {
                impostors.add(u);
                killReady.put(u, System.currentTimeMillis() + cd);
            } else totalTasks += 4;
            p.getInventory().setItem(8, Items.model(Items.of(Material.PAPER, "<yellow><b>Task List</b> <gray>(right-click)"), "tablet"));
            p.showBossBar(taskBar);
        }
        sabotageReady = System.currentTimeMillis() + 30_000;
        meetingAllowedAt = System.currentTimeMillis() + 15_000;
        seatAll(false);
        spawnLabels();
        for (Player p : ps) {
            if (impostors.contains(p.getUniqueId())) {
                Msg.title(p, "<red><b>IMPOSTOR", "<gray>Punch crewmates to kill. Sneak on vents.", 5, 80, 10);
                List<String> names = new ArrayList<>();
                for (UUID o : impostors) names.add(Bukkit.getOfflinePlayer(o).getName());
                Msg.send(p, "<red>You are an impostor! <gray>Team: <red>" + String.join(", ", names)
                        + "<gray>. Kill by punching (cooldown). Sneak on an iron trapdoor to vent. Task list → sabotage lights.");
            } else {
                Msg.title(p, "<aqua><b>CREWMATE", "<gray>Do your tasks. Find the impostor!", 5, 80, 10);
                Msg.send(p, "<aqua>You are a crewmate! <gray>Right-click task stations (labelled blocks). Report bodies by right-clicking them. "
                        + "Emergency button is on the cafeteria table.");
            }
        }
        updateTaskBar();
        every(0, 10, this::hud);
    }

    private void dress(Player p, int color) {
        for (Material m : new Material[]{Material.LEATHER_CHESTPLATE, Material.LEATHER_LEGGINGS, Material.LEATHER_BOOTS}) {
            ItemStack it = new ItemStack(m);
            if (it.getItemMeta() instanceof LeatherArmorMeta lm) { lm.setColor(COLORS[color]); lm.setUnbreakable(true); it.setItemMeta(lm); }
            switch (m) {
                case LEATHER_CHESTPLATE -> p.getInventory().setChestplate(it);
                case LEATHER_LEGGINGS -> p.getInventory().setLeggings(it);
                default -> p.getInventory().setBoots(it);
            }
        }
        Msg.send(p, "<gray>Your color: <white>" + COLOR_NAMES[color]);
    }

    private void seatAll(boolean meeting) {
        List<Player> ps = alivePlayers();
        for (int i = 0; i < ps.size(); i++) {
            double a = Math.toRadians(360.0 * i / Math.max(1, ps.size()));
            double r = meeting ? 3.5 : 5.5;
            Location l = new Location(world, 0.5 + Math.cos(a) * r, Y + 1, 0.5 + Math.sin(a) * r);
            l.setDirection(new Location(world, 0.5, Y + 1, 0.5).toVector().subtract(l.toVector()));
            ps.get(i).teleport(l);
        }
    }

    private void hud() {
        long now = System.currentTimeMillis();
        for (Player p : alivePlayers()) {
            UUID u = p.getUniqueId();
            if (phase != Phase.PLAY) continue;
            if (impostors.contains(u)) {
                long k = killReady.getOrDefault(u, 0L) - now;
                long s = sabotageReady - now;
                Msg.actionBar(p, (k <= 0 ? "<red><b>KILL READY" : "<gray>Kill in <white>" + (k / 1000 + 1) + "s")
                        + " <dark_gray>| " + (s <= 0 ? "<gold>Sabotage ready" : "<gray>Sabotage " + (s / 1000 + 1) + "s"));
            } else {
                int left = 0;
                for (int t : tasks.get(u)) if (!doneTasks.get(u).contains(t)) left++;
                Msg.actionBar(p, left == 0 ? "<green>All your tasks are done!" : "<aqua>Tasks left: <white>" + left + " <gray>(see task list)");
            }
        }
        updateSidebar();
    }

    // ------------------------------------------------------------------ tasks

    @EventHandler
    public void interact(PlayerInteractEvent e) {
        Player p = e.getPlayer();
        if (e.getHand() != EquipmentSlot.HAND || !isPlaying(p)) return;
        if (!isAlive(p)) { e.setCancelled(true); return; }
        if (e.getItem() != null && e.getItem().getType() == Material.PAPER && e.getAction().isRightClick()) {
            e.setCancelled(true);
            taskList(p);
            return;
        }
        if (e.getAction() != Action.RIGHT_CLICK_BLOCK || e.getClickedBlock() == null) return;
        Block b = e.getClickedBlock();
        e.setCancelled(true);
        if (phase != Phase.PLAY) return;
        if (b.getType() == Material.STONE_BUTTON && Math.abs(b.getX()) <= 1 && Math.abs(b.getZ()) <= 1) { emergency(p); return; }
        for (int i = 0; i < ROOMS.length; i++) {
            Location s = ROOMS[i].stationLoc(world);
            if (b.getX() == s.getBlockX() && b.getY() == s.getBlockY() && b.getZ() == s.getBlockZ()) { openTask(p, i); return; }
        }
    }

    private void taskList(Player p) {
        UUID u = p.getUniqueId();
        boolean imp = impostors.contains(u);
        Gui g = new Gui(3, imp ? "<dark_red>Fake tasks + Sabotage" : "<dark_gray>Your tasks");
        int slot = 10;
        for (int t : tasks.get(u)) {
            Room r = ROOMS[t];
            boolean done = doneTasks.get(u).contains(t);
            g.set(slot++, Items.of(done ? Material.LIME_DYE : Material.GRAY_DYE, (done ? "<green>✔ " : "<white>") + r.taskName(),
                    "Location: " + r.name()), null);
        }
        if (imp) {
            long s = sabotageReady - System.currentTimeMillis();
            g.set(16, Items.of(Material.REDSTONE_TORCH, "<red><b>Sabotage Lights", s <= 0 ? "Click to turn off the lights!" : "Ready in " + (s / 1000 + 1) + "s"),
                    pl -> { pl.closeInventory(); sabotage(pl); });
        }
        g.open(p);
    }

    private void sabotage(Player p) {
        long now = System.currentTimeMillis();
        if (now < sabotageReady || phase != Phase.PLAY) { Msg.actionBar(p, "<red>Sabotage not ready"); return; }
        sabotageReady = now + 60_000;
        for (Player o : alivePlayers()) {
            if (impostors.contains(o.getUniqueId())) continue;
            o.addPotionEffect(new PotionEffect(PotionEffectType.DARKNESS, 20 * 20, 0, false, false));
            o.addPotionEffect(new PotionEffect(PotionEffectType.BLINDNESS, 20 * 4, 0, false, false));
            Msg.title(o, "<red><b>⚠ LIGHTS SABOTAGED", "<gray>Stay safe...", 0, 40, 10);
        }
        Msg.sound(online(), Sound.BLOCK_BEACON_DEACTIVATE, 0.8f);
    }

    private void openTask(Player p, int room) {
        UUID u = p.getUniqueId();
        boolean fake = impostors.contains(u);
        if (!fake && (!tasks.get(u).contains(room) || doneTasks.get(u).contains(room))) {
            Msg.actionBar(p, doneTasks.get(u).contains(room) ? "<green>Already done!" : "<gray>This isn't one of your tasks.");
            return;
        }
        Room r = ROOMS[room];
        Runnable complete = () -> {
            p.closeInventory();
            if (fake) { Msg.actionBar(p, "<gray>(Faking it... nice)"); return; }
            if (!running || !isAlive(p) || doneTasks.get(u).contains(room)) return;
            doneTasks.get(u).add(room);
            doneCount++;
            Msg.sound(p, Sound.ENTITY_PLAYER_LEVELUP, 1.6f);
            Msg.actionBar(p, "<green>✔ " + r.taskName() + " done!");
            updateTaskBar();
            checkWin();
        };
        switch (r.task()) {
            case WIRES -> wires(p, r.taskName(), complete);
            case TIMING -> timing(p, r.taskName(), complete);
            case CLICKS -> clicks(p, r.taskName(), complete);
            case CLEAN -> clean(p, r.taskName(), complete);
        }
    }

    private void wires(Player p, String title, Runnable done) {
        Gui g = new Gui(3, "<dark_gray>" + title + " - copy the colors");
        List<Integer> colors = new ArrayList<>();
        for (int i = 0; i < 16; i++) colors.add(i);
        Collections.shuffle(colors, rnd);
        List<Integer> seq = colors.subList(0, 4);
        List<Integer> buttons = new ArrayList<>(colors.subList(0, 9));
        Collections.shuffle(buttons, rnd);
        for (int i = 0; i < 4; i++) g.set(2 + i, Items.of(Items.WOOL[seq.get(i)], "<white>" + (i + 1) + ". " + Items.COLOR_NAMES[seq.get(i)]), null);
        final int[] pos = {0};
        for (int i = 0; i < 9; i++) {
            int color = buttons.get(i);
            g.set(18 + i, Items.of(Items.WOOL[color], Items.COLOR_TAGS[color] + Items.COLOR_NAMES[color]), pl -> {
                if (color == seq.get(pos[0])) {
                    g.getInventory().setItem(11 + pos[0], Items.of(Material.LIME_STAINED_GLASS_PANE, "<green>✔"));
                    pl.playSound(pl.getLocation(), Sound.BLOCK_NOTE_BLOCK_PLING, 1, 1 + pos[0] * 0.2f);
                    if (++pos[0] >= 4) done.run();
                } else {
                    pos[0] = 0;
                    for (int k = 0; k < 4; k++) g.getInventory().setItem(11 + k, null);
                    pl.playSound(pl.getLocation(), Sound.ENTITY_VILLAGER_NO, 1, 1);
                }
            });
        }
        g.open(p);
    }

    private void timing(Player p, String title, Runnable done) {
        Gui g = new Gui(3, "<dark_gray>" + title + " - click when green is in the middle");
        for (int i = 0; i < 27; i++) if (i < 9 || i >= 18) g.set(i, Items.of(i == 4 || i == 22 ? Material.YELLOW_STAINED_GLASS_PANE : Material.BLACK_STAINED_GLASS_PANE, " "), null);
        final int[] pos = {0}, dir = {1}, hits = {0};
        for (int i = 9; i < 18; i++) {
            int slot = i;
            g.set(slot, Items.of(Material.GRAY_STAINED_GLASS_PANE, " "), pl -> {
                if (pos[0] == 4 && slot - 9 == 4) {
                    hits[0]++;
                    pl.playSound(pl.getLocation(), Sound.BLOCK_NOTE_BLOCK_PLING, 1, 1 + hits[0] * 0.3f);
                    if (hits[0] >= 3) { stopGuiTask(pl); done.run(); }
                } else if (slot - 9 == pos[0]) {
                    hits[0] = 0;
                    pl.playSound(pl.getLocation(), Sound.ENTITY_VILLAGER_NO, 1, 1);
                }
            });
        }
        UUID u = p.getUniqueId();
        stopGuiTask(p);
        guiTasks.put(u, Bukkit.getScheduler().runTaskTimer(plugin, () -> {
            for (int i = 0; i < 9; i++) {
                ItemStack it = g.getInventory().getItem(9 + i);
                if (it == null) continue;
                it.setType(i == pos[0] ? Material.LIME_STAINED_GLASS_PANE : Material.GRAY_STAINED_GLASS_PANE);
                g.getInventory().setItem(9 + i, it);
            }
            pos[0] += dir[0];
            if (pos[0] <= 0 || pos[0] >= 8) dir[0] = -dir[0];
        }, 0, 3));
        g.onClose(() -> stopGuiTask(p));
        g.open(p);
    }

    private void stopGuiTask(Player p) {
        BukkitTask t = guiTasks.remove(p.getUniqueId());
        if (t != null) t.cancel();
    }

    private void clicks(Player p, String title, Runnable done) {
        Gui g = new Gui(3, "<dark_gray>" + title + " - click 10 times");
        final int[] n = {0};
        g.set(13, Items.of(Material.STONE_BUTTON, "<yellow><b>CLICK!"), pl -> {
            n[0]++;
            pl.playSound(pl.getLocation(), Sound.UI_BUTTON_CLICK, 1, 0.8f + n[0] * 0.08f);
            for (int i = 0; i < 9; i++) g.getInventory().setItem(18 + i,
                    Items.of(i < (n[0] * 9) / 10 ? Material.LIME_STAINED_GLASS_PANE : Material.RED_STAINED_GLASS_PANE, "<gray>" + n[0] * 10 + "%"));
            if (n[0] >= 10) done.run();
        });
        for (int i = 0; i < 9; i++) g.set(18 + i, Items.of(Material.RED_STAINED_GLASS_PANE, "<gray>0%"), null);
        g.open(p);
    }

    private void clean(Player p, String title, Runnable done) {
        Gui g = new Gui(3, "<dark_gray>" + title + " - clear the junk");
        List<Integer> slots = new ArrayList<>();
        for (int i = 0; i < 27; i++) slots.add(i);
        Collections.shuffle(slots, rnd);
        final int[] left = {7};
        for (int i = 0; i < 7; i++) {
            int s = slots.get(i);
            g.set(s, Items.of(i % 2 == 0 ? Material.COARSE_DIRT : Material.ROTTEN_FLESH, "<gray>Junk"), pl -> {
                g.set(s, null, null);
                pl.playSound(pl.getLocation(), Sound.ENTITY_ITEM_PICKUP, 1, 1);
                if (--left[0] <= 0) done.run();
            });
        }
        g.open(p);
    }

    private void updateTaskBar() {
        float prog = totalTasks == 0 ? 0f : Math.min(1f, doneCount / (float) totalTasks);
        taskBar.progress(prog);
        taskBar.name(Msg.mm("<green>Total tasks: " + Math.round(prog * 100) + "%"));
    }

    // ------------------------------------------------------------------ killing, bodies, vents

    @EventHandler(priority = EventPriority.LOW)
    public void damage(EntityDamageEvent e) {
        if (!(e.getEntity() instanceof Player v) || !isPlaying(v)) return;
        e.setCancelled(true);
        if (!running || phase != Phase.PLAY || !isAlive(v) || !(e instanceof EntityDamageByEntityEvent ee)) return;
        if (!(ee.getDamager() instanceof Player k) || !isAlive(k) || !impostors.contains(k.getUniqueId())) return;
        if (impostors.contains(v.getUniqueId())) return;
        long now = System.currentTimeMillis();
        if (now < killReady.getOrDefault(k.getUniqueId(), 0L)) return;
        killReady.put(k.getUniqueId(), now + cfg().getInt("kill-cooldown", 25) * 1000L);
        addScore(k, 1);
        k.playSound(k.getLocation(), Sound.ENTITY_PLAYER_ATTACK_CRIT, 1, 0.6f);
        spawnBody(v);
        removeTasksOf(v.getUniqueId());
        eliminate(v, null);
        Msg.send(v, "<red>You were killed by <white>" + k.getName() + "</white>. <gray>Ghosts can only chat with ghosts.");
    }

    private void removeTasksOf(UUID u) {
        if (impostors.contains(u)) return;
        int remaining = 0;
        for (int t : tasks.get(u)) if (!doneTasks.get(u).contains(t)) remaining++;
        totalTasks -= remaining;
        updateTaskBar();
    }

    private void spawnBody(Player v) {
        ArmorStand as = world.spawn(v.getLocation(), ArmorStand.class, a -> {
            a.setSmall(true);
            a.setGravity(true);
            a.setInvulnerable(true);
            a.setPersistent(false);
            a.setBasePlate(false);
            a.getEquipment().setHelmet(Items.head(v, " "));
            ItemStack chest = v.getInventory().getChestplate();
            if (chest != null) a.getEquipment().setChestplate(chest.clone());
            a.customName(Msg.mm("<red>☠ " + v.getName() + " <gray>(right-click to report)"));
            a.setCustomNameVisible(true);
            a.getPersistentDataContainer().set(bodyKey, PersistentDataType.STRING, v.getName());
        });
        bodies.add(as);
    }

    @EventHandler
    public void report(PlayerInteractAtEntityEvent e) {
        if (!(e.getRightClicked() instanceof ArmorStand as) || !as.getPersistentDataContainer().has(bodyKey)) return;
        e.setCancelled(true);
        if (!isAlive(e.getPlayer()) || phase != Phase.PLAY) return;
        String name = as.getPersistentDataContainer().get(bodyKey, PersistentDataType.STRING);
        meeting(e.getPlayer(), "<red><b>DEAD BODY REPORTED", e.getPlayer().getName() + " found " + name + "'s body!");
    }

    @EventHandler
    public void noStandSteal(PlayerArmorStandManipulateEvent e) {
        if (bodies.contains(e.getRightClicked())) e.setCancelled(true);
    }

    @EventHandler
    public void vent(PlayerToggleSneakEvent e) {
        Player p = e.getPlayer();
        if (!e.isSneaking() || !isAlive(p) || !impostors.contains(p.getUniqueId()) || phase != Phase.PLAY) return;
        Block at = p.getLocation().getBlock();
        for (int i = 0; i < VENT_ORDER.length; i++) {
            Location v = ROOMS[VENT_ORDER[i]].ventLoc(world);
            if (at.getX() == v.getBlockX() && at.getZ() == v.getBlockZ() && Math.abs(at.getY() - v.getBlockY()) <= 1) {
                long now = System.currentTimeMillis();
                if (now < ventReady.getOrDefault(p.getUniqueId(), 0L)) return;
                ventReady.put(p.getUniqueId(), now + 1500);
                Room next = ROOMS[VENT_ORDER[(i + 1) % VENT_ORDER.length]];
                Location to = next.ventLoc(world).add(0.5, 0.2, 0.5);
                to.setYaw(p.getLocation().getYaw());
                world.playSound(p.getLocation(), Sound.BLOCK_IRON_TRAPDOOR_OPEN, 1, 0.7f);
                p.teleport(to);
                world.playSound(to, Sound.BLOCK_IRON_TRAPDOOR_CLOSE, 1, 0.7f);
                Msg.actionBar(p, "<red>Vented to " + next.name());
                return;
            }
        }
    }

    // ------------------------------------------------------------------ meetings

    private void emergency(Player p) {
        long now = System.currentTimeMillis();
        if (now < meetingAllowedAt) { Msg.actionBar(p, "<red>Emergency button available in " + ((meetingAllowedAt - now) / 1000 + 1) + "s"); return; }
        int left = emergencies.getOrDefault(p.getUniqueId(), 0);
        if (left <= 0) { Msg.actionBar(p, "<red>You used your emergency meeting."); return; }
        emergencies.put(p.getUniqueId(), left - 1);
        meeting(p, "<red><b>EMERGENCY MEETING", p.getName() + " pressed the button!");
    }

    private void meeting(Player caller, String title, String sub) {
        if (phase != Phase.PLAY) return;
        phase = Phase.MEETING;
        votes.clear();
        for (Player p : online()) { p.closeInventory(); stopGuiTask(p); p.removePotionEffect(PotionEffectType.DARKNESS); p.removePotionEffect(PotionEffectType.BLINDNESS); }
        for (ArmorStand a : bodies) a.remove();
        bodies.clear();
        seatAll(true);
        Msg.title(online(), title, "<white>" + Msg.esc(sub));
        Msg.sound(online(), Sound.BLOCK_BELL_USE, 0.8f);
        Msg.send(online(), "<yellow>Discuss! <gray>Chat is open. Voting starts soon.");
        int disc = cfg().getInt("discussion", 30);
        timer(disc, "<yellow>Discussion", null, this::startVoting);
    }

    private void startVoting() {
        phase = Phase.VOTING;
        for (Player p : alivePlayers()) {
            p.getInventory().setItem(4, Items.model(Items.of(Material.SUNFLOWER, "<gold><b>Vote</b> <gray>(right-click)"), "ballot"));
            voteGui(p);
        }
        Msg.send(online(), "<gold>Vote now! <gray>Right-click the sunflower if you closed the menu.");
        timer(cfg().getInt("voting", 30), "<gold>Voting", null, this::tally);
    }

    @EventHandler
    public void voteItem(PlayerInteractEvent e) {
        if (phase == Phase.VOTING && isAlive(e.getPlayer()) && e.getItem() != null && e.getItem().getType() == Material.SUNFLOWER) {
            e.setCancelled(true);
            voteGui(e.getPlayer());
        }
    }

    private void voteGui(Player p) {
        if (votes.containsKey(p.getUniqueId())) { Msg.actionBar(p, "<gray>You already voted."); return; }
        Gui g = new Gui(3, "<dark_gray>Who is the impostor?");
        int slot = 0;
        for (Player t : alivePlayers()) {
            UUID tu = t.getUniqueId();
            g.set(slot++, Items.head(t, "<white>" + t.getName(), "Click to vote"), pl -> castVote(pl, tu));
        }
        g.set(26, Items.of(Material.BARRIER, "<gray>Skip vote"), pl -> castVote(pl, null));
        g.open(p);
    }

    private void castVote(Player p, UUID target) {
        if (phase != Phase.VOTING || votes.containsKey(p.getUniqueId())) return;
        votes.put(p.getUniqueId(), target);
        p.closeInventory();
        p.getInventory().setItem(4, null);
        Msg.send(online(), "<gray>" + p.getName() + " voted. (" + votes.size() + "/" + alive.size() + ")");
        if (votes.keySet().containsAll(alive)) { cancelTasks(); every(0, 10, this::hud); tally(); }
    }

    private void tally() {
        if (phase != Phase.VOTING) return;
        Map<UUID, Integer> count = new HashMap<>();
        int skips = 0;
        for (var e : votes.entrySet()) {
            if (!alive.contains(e.getKey())) continue;
            if (e.getValue() == null) skips++; else count.merge(e.getValue(), 1, Integer::sum);
        }
        UUID out = null;
        int best = skips;
        boolean tie = false;
        for (var e : count.entrySet()) {
            if (e.getValue() > best) { best = e.getValue(); out = e.getKey(); tie = false; }
            else if (e.getValue() == best) tie = true;
        }
        if (tie) out = null;
        for (Player p : online()) { p.closeInventory(); p.getInventory().setItem(4, null); }
        StringBuilder sb = new StringBuilder("<gray>Votes: ");
        for (var e : count.entrySet()) sb.append("<white>").append(Bukkit.getOfflinePlayer(e.getKey()).getName()).append(" <yellow>").append(e.getValue()).append("<gray>, ");
        sb.append("skip <yellow>").append(skips);
        Msg.send(online(), sb.toString());
        if (out == null) {
            Msg.title(online(), "<gray><b>No one was ejected", tie ? "<gray>(Tie)" : "<gray>(Skipped)");
        } else {
            Player ej = Bukkit.getPlayer(out);
            String name = Bukkit.getOfflinePlayer(out).getName();
            boolean wasImp = impostors.contains(out);
            String sub = cfg().getBoolean("confirm-ejects", true) ? (wasImp ? "<red>" + name + " was An Impostor." : "<aqua>" + name + " was not An Impostor.") : "";
            Msg.title(online(), "<white><b>" + name + " was ejected.", sub);
            if (ej != null) { removeTasksOf(out); eliminate(ej, null); }
            else alive.remove(out);
        }
        phase = Phase.PLAY;
        if (!running) return;
        long cd = cfg().getInt("kill-cooldown", 25) * 1000L;
        for (UUID u : impostors) killReady.put(u, System.currentTimeMillis() + cd);
        meetingAllowedAt = System.currentTimeMillis() + 15_000;
        later(40, () -> seatAll(false));
        checkWin();
    }

    @EventHandler(ignoreCancelled = true)
    public void freeze(PlayerMoveEvent e) {
        if (phase == Phase.PLAY || !isAlive(e.getPlayer())) return;
        Location f = e.getFrom(), t = e.getTo();
        if (f.getX() != t.getX() || f.getZ() != t.getZ()) {
            Location k = f.clone(); k.setYaw(t.getYaw()); k.setPitch(t.getPitch()); e.setTo(k);
        }
    }

    @Override
    protected boolean interceptChat(Player p, String msg) {
        return phase == Phase.PLAY; // living players can only talk in meetings
    }

    @Override
    protected void onChat(Player p, String msg) {
        Msg.actionBar(p, "<red>Shh! You can only talk during meetings.");
    }

    @EventHandler
    public void noArmorTake(InventoryClickEvent e) {
        if (e.getWhoClicked() instanceof Player p && isPlaying(p) && !(e.getView().getTopInventory().getHolder(false) instanceof Gui))
            e.setCancelled(true);
    }

    // ------------------------------------------------------------------ winning

    @Override
    protected void checkWin() {
        if (!running) return;
        long imps = alive.stream().filter(impostors::contains).count();
        long crew = alive.size() - imps;
        if (imps == 0) finish(crewAll(), "<aqua>All impostors are gone - <b>Crewmates win!");
        else if (totalTasks > 0 && doneCount >= totalTasks) finish(crewAll(), "<aqua>All tasks completed - <b>Crewmates win!");
        else if (imps >= crew) finish(new ArrayList<>(impostors), "<red><b>Impostors win!</b> <gray>(" + impNames() + ")");
    }

    private String impNames() {
        List<String> n = new ArrayList<>();
        for (UUID u : impostors) n.add(Bukkit.getOfflinePlayer(u).getName());
        return String.join(", ", n);
    }

    private List<UUID> crewAll() {
        List<UUID> l = new ArrayList<>(players);
        l.removeAll(impostors);
        return l;
    }

    @Override
    protected void onLeave(Player p, boolean wasAlive) {
        stopGuiTask(p);
        p.hideBossBar(taskBar);
        if (wasAlive) removeTasksOf(p.getUniqueId());
    }

    @Override
    protected void onEnd() {
        Msg.send(online(), "<gray>The impostor" + (impostors.size() > 1 ? "s were" : " was") + " <red>" + impNames());
        for (ArmorStand a : bodies) a.remove();
        for (Entity e : labels) e.remove();
        for (BukkitTask t : guiTasks.values()) t.cancel();
        for (Player p : online()) p.hideBossBar(taskBar);
    }

    private void updateSidebar() {
        List<String> l = new ArrayList<>();
        l.add("<gray>Phase: <white>" + switch (phase) { case PLAY -> "Tasks"; case MEETING -> "Meeting"; case VOTING -> "Voting"; });
        l.add("<gray>Alive: <white>" + alive.size());
        l.add("<gray>Impostors: <red>" + impostors.size());
        l.add(" ");
        l.add("<dark_gray>Talk only in meetings");
        sidebar.lines(l);
    }

    // ------------------------------------------------------------------ arena: spaceship

    private void spawnLabels() {
        for (Room r : ROOMS) {
            Location s = r.stationLoc(world).add(0.5, 1.6, 0.5);
            labels.add(world.spawn(s, TextDisplay.class, d -> {
                d.setBillboard(Display.Billboard.CENTER);
                d.setPersistent(false);
                d.text(Msg.mm("<yellow>" + r.taskName() + "\n<gray>" + r.name()));
            }));
            if (!r.name().equals("Cafeteria")) {
                labels.add(world.spawn(new Location(world, r.cx() + 0.5, Y + 4.2, r.cz() + 0.5), TextDisplay.class, d -> {
                    d.setBillboard(Display.Billboard.CENTER);
                    d.setPersistent(false);
                    d.text(Msg.mm("<aqua><b>" + r.name()));
                }));
            }
        }
        labels.add(world.spawn(new Location(world, 0.5, Y + 3, 0.5), TextDisplay.class, d -> {
            d.setBillboard(Display.Billboard.CENTER);
            d.setPersistent(false);
            d.text(Msg.mm("<red><b>EMERGENCY</b>\n<gray>right-click the button"));
        }));
    }

    private static void build(World w) {
        Build.fill(w, -34, Y - 2, -34, 34, Y + 8, 34, Material.AIR);
        Material floor = Material.LIGHT_GRAY_CONCRETE, wall = Material.WHITE_CONCRETE, ceil = Material.GRAY_CONCRETE;
        for (Room r : ROOMS) {
            Build.room(w, r.x1(), Y, r.z1(), r.x2(), Y + 5, r.z2(), floor, wall, ceil);
            for (int x = r.x1() + 2; x < r.x2() - 1; x += 4) for (int z = r.z1() + 2; z < r.z2() - 1; z += 4) Build.set(w, x, Y + 5, z, Material.SEA_LANTERN);
            Build.walls(w, r.x1(), Y + 4, r.z1(), r.x2(), Y + 4, r.z2(), Material.LIGHT_BLUE_CONCRETE);
        }
        // corridors
        corridor(w, -1, -17, 1, -9, false);
        corridor(w, -1, 9, 1, 17, false);
        corridor(w, 9, -1, 17, 1, true);
        corridor(w, -17, -1, -9, 1, true);
        corridor(w, 7, -25, 17, -23, true);
        corridor(w, -17, 23, -7, 25, true);
        corridor(w, 23, -17, 25, -7, false);
        corridor(w, -25, 7, -23, 17, false);
        // stations, vents
        for (Room r : ROOMS) {
            Location s = r.stationLoc(w);
            Build.set(w, s.getBlockX(), s.getBlockY(), s.getBlockZ(), r.station());
            if (r.vent()) {
                Location v = r.ventLoc(w);
                Build.set(w, v.getBlockX(), v.getBlockY(), v.getBlockZ(), Bukkit.createBlockData("minecraft:iron_trapdoor[half=bottom,open=false]"));
            }
        }
        // cafeteria table with emergency button
        Build.fill(w, -1, Y + 1, -1, 1, Y + 1, 1, Material.WHITE_CONCRETE);
        Build.set(w, 0, Y + 1, 0, Material.RED_CONCRETE);
        Build.set(w, 0, Y + 2, 0, Bukkit.createBlockData("minecraft:stone_button[face=floor,facing=north]"));
        // a few props
        for (int[] c : new int[][]{{-6, 5}, {6, -5}, {5, 6}}) Build.set(w, c[0], Y + 1, c[1], Material.WHITE_CONCRETE);
        Build.fill(w, 20, Y + 1, -4, 20, Y + 3, -2, Material.IRON_BLOCK);      // electrical boxes
        Build.fill(w, 2, Y + 1, 26, 4, Y + 2, 28, Material.BARREL);          // storage crates
        Build.fill(w, 26, Y + 1, -26, 28, Y + 3, -22, Material.LIGHT_BLUE_STAINED_GLASS); // reactor core
        Build.set(w, -27, Y + 1, -3, Material.WHITE_BED);                      // medbay
        Build.fill(w, -3, Y + 1, -29, 3, Y + 1, -29, Material.CYAN_STAINED_GLASS); // navigation window
    }

    private static void corridor(World w, int x1, int z1, int x2, int z2, boolean alongX) {
        if (alongX) Build.fill(w, x1 - 1, Y + 1, z1, x2 + 1, Y + 3, z2, Material.AIR);
        else Build.fill(w, x1, Y + 1, z1 - 1, x2, Y + 3, z2 + 1, Material.AIR);
        Build.fill(w, x1, Y, z1, x2, Y, z2, Material.GRAY_CONCRETE);
        Build.fill(w, x1, Y + 5, z1, x2, Y + 5, z2, Material.GRAY_CONCRETE);
        Build.fill(w, x1, Y + 4, z1, x2, Y + 4, z2, Material.GRAY_CONCRETE);
        if (alongX) {
            Build.fill(w, x1, Y, z1 - 1, x2, Y + 5, z1 - 1, Material.WHITE_CONCRETE);
            Build.fill(w, x1, Y, z2 + 1, x2, Y + 5, z2 + 1, Material.WHITE_CONCRETE);
            for (int x = x1 + 1; x <= x2; x += 3) Build.set(w, x, Y + 4, (z1 + z2) / 2, Material.SEA_LANTERN);
        } else {
            Build.fill(w, x1 - 1, Y, z1, x1 - 1, Y + 5, z2, Material.WHITE_CONCRETE);
            Build.fill(w, x2 + 1, Y, z1, x2 + 1, Y + 5, z2, Material.WHITE_CONCRETE);
            for (int z = z1 + 1; z <= z2; z += 3) Build.set(w, (x1 + x2) / 2, Y + 4, z, Material.SEA_LANTERN);
        }
    }
}
