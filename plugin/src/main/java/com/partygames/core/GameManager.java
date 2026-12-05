package com.partygames.core;

import com.partygames.PartyGames;
import com.partygames.util.Msg;
import org.bukkit.Bukkit;
import org.bukkit.Sound;
import org.bukkit.command.CommandSender;
import org.bukkit.entity.Player;
import org.bukkit.scheduler.BukkitTask;

import java.util.*;

/** Queues and the single running game (a friends server runs one game at a time). */
public class GameManager {
    private final PartyGames plugin;
    private final Map<GameType, LinkedHashSet<UUID>> queues = new EnumMap<>(GameType.class);
    private Game current;
    private GameType countdownType;
    private BukkitTask countdownTask;
    private int countdownLeft;

    public GameManager(PartyGames plugin) {
        this.plugin = plugin;
        for (GameType t : GameType.values()) queues.put(t, new LinkedHashSet<>());
    }

    public Game current() { return current; }

    public Game gameOf(Player p) { return current != null && current.isPlaying(p) ? current : null; }

    public GameType queueOf(Player p) {
        for (var e : queues.entrySet()) if (e.getValue().contains(p.getUniqueId())) return e.getKey();
        return null;
    }

    public int queueSize(GameType t) { return queues.get(t).size(); }

    public boolean isCountingDown(GameType t) { return countdownType == t; }

    public void join(Player p, GameType t) {
        if (gameOf(p) != null) { Msg.send(p, "<red>You are already in a game. Use <white>/pg leave</white> first."); return; }
        if (queueOf(p) == t) { Msg.send(p, "<gray>You are already in the " + t.fancy() + " <gray>queue."); return; }
        removeFromQueues(p);
        queues.get(t).add(p.getUniqueId());
        int n = queues.get(t).size(), min = t.min(plugin);
        Msg.send(p, "<green>Joined the queue for " + t.fancy() + "<green>! <gray>(" + n + "/" + min + " needed)");
        if (current != null) Msg.send(p, "<gray>A game of " + current.type().fancy() + " <gray>is running - you'll start after it ends.");
        Msg.sound(p, Sound.ENTITY_EXPERIENCE_ORB_PICKUP, 1.4f);
        for (UUID u : queues.get(t)) {
            Player o = Bukkit.getPlayer(u);
            if (o != null && o != p) Msg.send(o, "<gray>" + p.getName() + " joined the " + t.fancy() + " <gray>queue (" + n + "/" + min + ")");
        }
        tryStart();
    }

    public void removeFromQueues(Player p) {
        GameType old = queueOf(p);
        if (old == null) return;
        queues.get(old).remove(p.getUniqueId());
        if (countdownType == old && queues.get(old).size() < old.min(plugin)) cancelCountdown("<red>Not enough players - countdown stopped.");
    }

    public void leave(Player p) {
        Game g = gameOf(p);
        if (g != null) {
            g.leave(p);
            plugin.lobby().send(p);
            Msg.send(p, "<gray>You left the game.");
            return;
        }
        if (queueOf(p) != null) { removeFromQueues(p); Msg.send(p, "<gray>You left the queue."); }
        else Msg.send(p, "<gray>You are not in a queue.");
    }

    public void onQuit(Player p) {
        removeFromQueues(p);
        Game g = gameOf(p);
        if (g != null) g.leave(p);
    }

    /** Start a countdown for the first queue that has enough players. */
    public void tryStart() {
        if (current != null || countdownType != null) return;
        for (GameType t : GameType.values()) {
            if (onlineQueued(t).size() >= t.min(plugin)) { startCountdown(t); return; }
        }
    }

    private List<Player> onlineQueued(GameType t) {
        List<Player> l = new ArrayList<>();
        for (UUID u : queues.get(t)) { Player p = Bukkit.getPlayer(u); if (p != null) l.add(p); }
        return l;
    }

    private void startCountdown(GameType t) {
        countdownType = t;
        countdownLeft = plugin.getConfig().getInt("start-countdown", 10);
        countdownTask = Bukkit.getScheduler().runTaskTimer(plugin, () -> {
            List<Player> q = onlineQueued(t);
            if (q.size() < t.min(plugin)) { cancelCountdown("<red>Not enough players - countdown stopped."); return; }
            for (Player p : q) {
                Msg.actionBar(p, t.fancy() + " <gray>starts in <white>" + countdownLeft + "s <dark_gray>(" + q.size() + " players)");
                if (countdownLeft <= 5 || countdownLeft % 5 == 0) Msg.sound(p, Sound.BLOCK_NOTE_BLOCK_HAT, 1.5f);
            }
            if (countdownLeft-- <= 0) {
                countdownTask.cancel();
                countdownTask = null;
                countdownType = null;
                launch(t, q);
            }
        }, 0, 20);
    }

    private void cancelCountdown(String why) {
        if (countdownTask != null) countdownTask.cancel();
        GameType t = countdownType;
        countdownTask = null;
        countdownType = null;
        if (t != null) for (Player p : onlineQueued(t)) Msg.send(p, why);
    }

    private void launch(GameType t, List<Player> queued) {
        int max = t.max(plugin);
        List<Player> ps = new ArrayList<>(queued.subList(0, Math.min(max, queued.size())));
        for (Player p : ps) queues.get(t).remove(p.getUniqueId());
        if (ps.isEmpty()) { tryStart(); return; }
        Bukkit.broadcast(Msg.mm(Msg.PREFIX + t.fancy() + " <gray>is starting with <white>" + ps.size() + "</white> players!"));
        current = t.create(plugin);
        current.begin(ps);
    }

    public void forceStart(CommandSender s, GameType t) {
        if (current != null) { s.sendMessage(Msg.mm(Msg.PREFIX + "<red>A game is already running. Use /pg stop.")); return; }
        if (s instanceof Player p && queueOf(p) != t) { removeFromQueues(p); queues.get(t).add(p.getUniqueId()); }
        List<Player> q = onlineQueued(t);
        if (q.size() < t.min(plugin) && !plugin.getConfig().getBoolean("allow-force-with-fewer", true)) {
            s.sendMessage("Not enough players (need " + t.min(plugin) + ")."); return;
        }
        if (q.isEmpty()) { s.sendMessage("Nobody is in that queue."); return; }
        if (countdownTask != null) cancelCountdown("<gray>An admin started a game.");
        launch(t, q);
    }

    public void stop() {
        if (current != null) current.finish(List.of(), "<red>The game was stopped by an admin.");
    }

    void gameEnded(Game g) {
        if (current == g) current = null;
        Bukkit.getScheduler().runTaskLater(plugin, this::tryStart, 40L);
    }

    public void shutdown() {
        if (countdownTask != null) countdownTask.cancel();
        if (current != null) {
            for (Player p : current.online()) { Game.reset(p); p.setGameMode(org.bukkit.GameMode.ADVENTURE); }
            current = null;
        }
    }
}
