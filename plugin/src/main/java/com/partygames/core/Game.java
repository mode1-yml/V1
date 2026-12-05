package com.partygames.core;

import com.partygames.PartyGames;
import com.partygames.util.Msg;
import com.partygames.util.Sidebar;
import io.papermc.paper.event.player.AsyncChatEvent;
import net.kyori.adventure.bossbar.BossBar;
import org.bukkit.Bukkit;
import org.bukkit.GameMode;
import org.bukkit.Location;
import org.bukkit.Sound;
import org.bukkit.World;
import org.bukkit.attribute.Attribute;
import org.bukkit.configuration.ConfigurationSection;
import org.bukkit.entity.Entity;
import org.bukkit.entity.Player;
import org.bukkit.entity.Projectile;
import org.bukkit.event.EventHandler;
import org.bukkit.event.EventPriority;
import org.bukkit.event.HandlerList;
import org.bukkit.event.Listener;
import org.bukkit.event.block.BlockBreakEvent;
import org.bukkit.event.block.BlockPlaceEvent;
import org.bukkit.event.entity.EntityDamageByEntityEvent;
import org.bukkit.event.entity.EntityDamageEvent;
import org.bukkit.event.entity.FoodLevelChangeEvent;
import org.bukkit.event.entity.PlayerDeathEvent;
import org.bukkit.event.player.PlayerDropItemEvent;
import org.bukkit.event.player.PlayerMoveEvent;
import org.bukkit.event.player.PlayerSwapHandItemsEvent;
import org.bukkit.potion.PotionEffect;
import org.bukkit.scheduler.BukkitTask;

import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Base class for every mini-game. Handles player setup, elimination, common protections,
 * fatal-damage interception, timers, scoreboard, boss bar, stats and returning to the lobby.
 */
public abstract class Game implements Listener {
    protected final PartyGames plugin;
    protected final GameType type;
    protected final Random rnd = new Random();

    /** Everyone who started the game (in order). */
    protected final List<UUID> players = new ArrayList<>();
    /** Players still in the game (not eliminated). Thread-safe so chat handlers can read it. */
    protected final Set<UUID> alive = ConcurrentHashMap.newKeySet();
    /** Per-player main score shown in stats (kills, points...). */
    protected final Map<UUID, Integer> score = new HashMap<>();

    private final List<BukkitTask> tasks = new ArrayList<>();
    protected BossBar bar;
    protected Sidebar sidebar;
    protected World world;
    protected volatile boolean running = false;
    private boolean ending = false;
    protected long startedAt;

    protected Game(PartyGames plugin, GameType type) {
        this.plugin = plugin;
        this.type = type;
    }

    // ------------------------------------------------------------------ lifecycle

    /** Called by the GameManager. */
    public final void begin(List<Player> ps) {
        for (Player p : ps) { players.add(p.getUniqueId()); alive.add(p.getUniqueId()); }
        running = true;
        startedAt = System.currentTimeMillis();
        bar = BossBar.bossBar(Msg.mm(type.fancy()), 1f, BossBar.Color.YELLOW, BossBar.Overlay.PROGRESS);
        sidebar = new Sidebar(type.fancy(), hideNameTags());
        Bukkit.getPluginManager().registerEvents(this, plugin);
        for (Player p : ps) {
            reset(p);
            p.setGameMode(GameMode.ADVENTURE);
            p.showBossBar(bar);
            sidebar.show(p);
        }
        Msg.title(ps, type.fancy(), "<gray>" + type.desc);
        Msg.sound(ps, Sound.ENTITY_PLAYER_LEVELUP, 1.2f);
        try {
            onStart();
        } catch (Exception ex) {
            plugin.getLogger().severe("Error starting " + type.id + ": " + ex);
            ex.printStackTrace();
            Msg.send(online(), "<red>Something went wrong starting this game. Returning to lobby.");
            finish(List.of(), null);
        }
    }

    protected abstract void onStart();

    /** Called once when the game ends, before players are sent back. Clean up entities here. */
    protected void onEnd() {}

    /** Called every time someone is eliminated or leaves - decide if the game is over. */
    protected void checkWin() {}

    /**
     * End the game. winners can be empty (nobody won).
     * @param headline optional custom line, otherwise "X wins!"
     */
    public final void finish(Collection<UUID> winners, String headline) {
        if (ending) return;
        ending = true;
        running = false;
        cancelTasks();
        try { onEnd(); } catch (Exception ex) { plugin.getLogger().warning("onEnd error: " + ex); }

        // stats
        for (UUID u : players) {
            Player p = Bukkit.getPlayer(u);
            String name = p != null ? p.getName() : Bukkit.getOfflinePlayer(u).getName();
            plugin.stats().record(u, name, statId(), winners.contains(u), score.getOrDefault(u, 0));
        }
        plugin.stats().save();

        List<String> names = new ArrayList<>();
        for (UUID u : winners) {
            String n = Bukkit.getOfflinePlayer(u).getName();
            if (n != null) names.add(n);
        }
        String line = headline != null ? headline
                : names.isEmpty() ? "<gray>Nobody won this time!"
                : "<gold><b>" + String.join(", ", names) + "</b></gold> <yellow>won!";
        List<Player> on = online();
        Msg.raw(on, "<dark_gray>----------------------------------");
        Msg.raw(on, "  " + type.fancy() + " <gray>- Game over");
        Msg.raw(on, "  " + line);
        if (!score.isEmpty() && showScoresAtEnd()) {
            score.entrySet().stream().sorted(Map.Entry.<UUID, Integer>comparingByValue().reversed()).limit(5)
                    .forEach(e -> Msg.raw(on, "  <gray>" + Bukkit.getOfflinePlayer(e.getKey()).getName()
                            + ": <white>" + e.getValue()));
        }
        Msg.raw(on, "<dark_gray>----------------------------------");
        for (Player p : on) {
            boolean won = winners.contains(p.getUniqueId());
            Msg.title(p, won ? "<gold><b>VICTORY!" : "<red><b>GAME OVER", "<white>" + Msg.plain(Msg.mm(line)), 5, 60, 20);
            Msg.sound(p, won ? Sound.UI_TOAST_CHALLENGE_COMPLETE : Sound.ENTITY_VILLAGER_NO, 1f);
            if (won) p.getWorld().spawnParticle(org.bukkit.Particle.TOTEM_OF_UNDYING, p.getLocation().add(0, 1, 0), 40, .5, 1, .5, .3);
        }

        Bukkit.getScheduler().runTaskLater(plugin, () -> {
            HandlerList.unregisterAll(this);
            for (UUID u : players) {
                Player p = Bukkit.getPlayer(u);
                if (p != null) {
                    p.hideBossBar(bar);
                    plugin.lobby().send(p);
                }
            }
            afterReturn();
            plugin.games().gameEnded(this);
        }, 100L);
    }

    /** Runs after players were sent back (e.g. delete temporary worlds). */
    protected void afterReturn() {}

    protected boolean showScoresAtEnd() { return true; }

    /** Stats key - Minemillion overrides this for its two modes. */
    protected String statId() { return type.id; }

    // ------------------------------------------------------------------ players

    public boolean isPlaying(Player p) { return players.contains(p.getUniqueId()); }

    public boolean isAlive(Player p) { return alive.contains(p.getUniqueId()); }

    public boolean isAlive(UUID u) { return alive.contains(u); }

    public List<Player> online() {
        List<Player> l = new ArrayList<>();
        for (UUID u : players) { Player p = Bukkit.getPlayer(u); if (p != null) l.add(p); }
        return l;
    }

    public List<Player> alivePlayers() {
        List<Player> l = new ArrayList<>();
        for (UUID u : players) if (alive.contains(u)) { Player p = Bukkit.getPlayer(u); if (p != null) l.add(p); }
        return l;
    }

    public GameType type() { return type; }

    public static void reset(Player p) {
        p.getInventory().clear();
        p.getInventory().setArmorContents(null);
        p.setItemOnCursor(null);
        for (PotionEffect e : p.getActivePotionEffects()) p.removePotionEffect(e.getType());
        var attr = p.getAttribute(Attribute.MAX_HEALTH);
        if (attr != null) attr.setBaseValue(20);
        p.setHealth(20);
        p.setFoodLevel(20);
        p.setSaturation(10);
        p.setFireTicks(0);
        p.setFallDistance(0);
        p.setExp(0);
        p.setLevel(0);
        p.setGlowing(false);
        p.setInvisible(false);
        p.setAllowFlight(false);
        p.setFlying(false);
        p.setWalkSpeed(0.2f);
        for (Entity e : p.getPassengers()) p.removePassenger(e);
    }

    /** Make a player a spectator for the rest of the game. */
    public void eliminate(Player p, String why) {
        if (!alive.remove(p.getUniqueId())) return;
        reset(p);
        p.setGameMode(GameMode.SPECTATOR);
        if (why != null) Msg.send(online(), why);
        Msg.title(p, "<red><b>ELIMINATED", "<gray>You are now spectating", 5, 40, 10);
        Msg.sound(p, Sound.ENTITY_BLAZE_DEATH, 1f);
        onEliminated(p);
        if (running) checkWin();
    }

    protected void onEliminated(Player p) {}

    /** Player left the server or typed /pg leave. */
    public void leave(Player p) {
        boolean wasAlive = alive.contains(p.getUniqueId());
        alive.remove(p.getUniqueId());
        players.remove(p.getUniqueId());
        p.hideBossBar(bar);
        onLeave(p, wasAlive);
        if (running) {
            Msg.send(online(), "<gray>" + p.getName() + " left the game.");
            checkWin();
            if (running && alive.isEmpty()) finish(List.of(), null);
        }
    }

    protected void onLeave(Player p, boolean wasAlive) {}

    // ------------------------------------------------------------------ timers / helpers

    protected BukkitTask later(long ticks, Runnable r) {
        BukkitTask t = Bukkit.getScheduler().runTaskLater(plugin, () -> { if (running) r.run(); }, ticks);
        tasks.add(t);
        return t;
    }

    protected BukkitTask every(long delay, long period, Runnable r) {
        BukkitTask t = Bukkit.getScheduler().runTaskTimer(plugin, () -> { if (running) r.run(); }, delay, period);
        tasks.add(t);
        return t;
    }

    /** Run something on the main thread (from async callbacks). */
    protected void sync(Runnable r) {
        Bukkit.getScheduler().runTask(plugin, () -> { if (running) r.run(); });
    }

    protected void cancelTasks() {
        for (BukkitTask t : tasks) t.cancel();
        tasks.clear();
    }

    protected ConfigurationSection cfg() {
        ConfigurationSection s = plugin.getConfig().getConfigurationSection("games." + type.id);
        return s != null ? s : plugin.getConfig().createSection("games." + type.id);
    }

    /** Count-down boss bar with a callback each second and at the end. Returns the task. */
    protected BukkitTask timer(int seconds, String label, java.util.function.IntConsumer tick, Runnable done) {
        final int[] left = {seconds};
        final BukkitTask[] ref = new BukkitTask[1];
        ref[0] = every(0, 20, () -> {
            bar.name(Msg.mm(label + " <white>" + fmt(left[0])));
            bar.progress(Math.max(0f, Math.min(1f, left[0] / (float) Math.max(1, seconds))));
            if (tick != null) tick.accept(left[0]);
            if (left[0] <= 0) {
                ref[0].cancel();
                tasks.remove(ref[0]);
                done.run();
                return;
            }
            left[0]--;
        });
        return ref[0];
    }

    public static String fmt(int secs) {
        if (secs < 0) secs = 0;
        return secs >= 60 ? String.format("%d:%02d", secs / 60, secs % 60) : secs + "s";
    }

    protected void addScore(Player p, int n) { score.merge(p.getUniqueId(), n, Integer::sum); }

    protected int score(UUID u) { return score.getOrDefault(u, 0); }

    protected void teleportAll(List<Player> ps, List<Location> spots) {
        for (int i = 0; i < ps.size(); i++) ps.get(i).teleport(spots.get(i % spots.size()));
    }

    // ------------------------------------------------------------------ options for subclasses

    protected boolean hideNameTags() { return false; }
    protected boolean allowBreak() { return false; }
    protected boolean allowPlace() { return false; }
    protected boolean hunger() { return false; }
    protected boolean fallDamage() { return false; }
    protected boolean allowDrop() { return false; }
    /** Below this Y players count as fallen into the void. */
    protected int voidY() { return 0; }
    /** Dead players' chat only reaches other spectators. */
    protected boolean isolateDeadChat() { return true; }

    /** Player would die. Default: eliminate. */
    protected void onFatal(Player p, EntityDamageEvent.DamageCause cause, Player killer) {
        eliminate(p, "<gray>" + p.getName() + (killer != null ? " was killed by " + killer.getName() : " died") + ".");
    }

    /** Return true to hide this chat message (decide quickly, runs async). */
    protected boolean interceptChat(Player p, String msg) { return false; }

    /** Runs on the main thread for intercepted chat. */
    protected void onChat(Player p, String msg) {}

    // ------------------------------------------------------------------ shared event handling

    @EventHandler(priority = EventPriority.LOW)
    public void baseBreak(BlockBreakEvent e) {
        if (isPlaying(e.getPlayer()) && !allowBreak()) e.setCancelled(true);
    }

    @EventHandler(priority = EventPriority.LOW)
    public void basePlace(BlockPlaceEvent e) {
        if (isPlaying(e.getPlayer()) && !allowPlace()) e.setCancelled(true);
    }

    @EventHandler
    public void baseFood(FoodLevelChangeEvent e) {
        if (e.getEntity() instanceof Player p && isPlaying(p) && !hunger()) e.setCancelled(true);
    }

    @EventHandler
    public void baseDrop(PlayerDropItemEvent e) {
        if (isPlaying(e.getPlayer()) && !allowDrop()) e.setCancelled(true);
    }

    @EventHandler
    public void baseSwap(PlayerSwapHandItemsEvent e) {
        if (isPlaying(e.getPlayer()) && !allowDrop()) e.setCancelled(true);
    }

    @EventHandler(priority = EventPriority.LOWEST)
    public void baseDamageEarly(EntityDamageEvent e) {
        if (!(e.getEntity() instanceof Player p) || !isPlaying(p)) return;
        if (!alive.contains(p.getUniqueId()) || !running) { e.setCancelled(true); return; }
        if (e.getCause() == EntityDamageEvent.DamageCause.FALL && !fallDamage()) e.setCancelled(true);
    }

    @EventHandler(priority = EventPriority.HIGHEST, ignoreCancelled = true)
    public void baseFatal(EntityDamageEvent e) {
        if (!(e.getEntity() instanceof Player p) || !isAlive(p) || !running) return;
        if (e.getFinalDamage() < p.getHealth()) return;
        e.setCancelled(true);
        Player killer = null;
        if (e instanceof EntityDamageByEntityEvent ee) killer = attacker(ee.getDamager());
        onFatal(p, e.getCause(), killer);
    }

    /** Find the player behind an attack (direct hit or projectile). */
    public static Player attacker(Entity damager) {
        if (damager instanceof Player p) return p;
        if (damager instanceof Projectile pr && pr.getShooter() instanceof Player p) return p;
        return null;
    }

    @EventHandler
    public void baseDeath(PlayerDeathEvent e) {
        // Safety net (e.g. /kill): never show the death screen inside a game.
        Player p = e.getPlayer();
        if (!isPlaying(p)) return;
        e.setCancelled(true);
        if (isAlive(p)) onFatal(p, EntityDamageEvent.DamageCause.CUSTOM, null);
    }

    @EventHandler(ignoreCancelled = true)
    public void baseMove(PlayerMoveEvent e) {
        if (e.getTo().getY() >= voidY()) return;
        Player p = e.getPlayer();
        if (!isPlaying(p)) return;
        if (isAlive(p)) onFatal(p, EntityDamageEvent.DamageCause.VOID, null);
        else if (world != null && p.getGameMode() == GameMode.SPECTATOR && e.getTo().getY() < voidY() - 30)
            p.teleport(world.getSpawnLocation());
    }

    @EventHandler(priority = EventPriority.LOW)
    public void baseChat(AsyncChatEvent e) {
        Player p = e.getPlayer();
        if (!isPlaying(p)) return;
        String msg = Msg.plain(e.message()).trim();
        if (running && alive.contains(p.getUniqueId()) && interceptChat(p, msg)) {
            e.setCancelled(true);
            Bukkit.getScheduler().runTask(plugin, () -> { if (running) onChat(p, msg); });
            return;
        }
        if (running && isolateDeadChat() && !alive.contains(p.getUniqueId())) {
            e.viewers().removeIf(a -> a instanceof Player v && players.contains(v.getUniqueId()) && alive.contains(v.getUniqueId()));
        }
    }
}
