package com.partygames.core;

import com.partygames.PartyGames;
import com.partygames.util.Msg;
import org.bukkit.Bukkit;
import org.bukkit.command.Command;
import org.bukkit.command.CommandSender;
import org.bukkit.command.TabExecutor;
import org.bukkit.entity.Player;

import java.util.*;

public class Commands implements TabExecutor {
    private final PartyGames plugin;

    public Commands(PartyGames plugin) { this.plugin = plugin; }

    @Override
    public boolean onCommand(CommandSender s, Command cmd, String label, String[] a) {
        if (cmd.getName().equalsIgnoreCase("play")) {
            if (s instanceof Player p) {
                if (a.length > 0 && GameType.byId(a[0]) != null) plugin.games().join(p, GameType.byId(a[0]));
                else plugin.lobby().openMenu(p);
            }
            return true;
        }
        String sub = a.length > 0 ? a[0].toLowerCase() : "help";
        boolean admin = s.hasPermission("partygames.admin");
        Player p = s instanceof Player pl ? pl : null;
        switch (sub) {
            case "join" -> {
                if (p == null) return true;
                GameType t = a.length > 1 ? GameType.byId(a[1]) : null;
                if (t == null) { list(s); return true; }
                plugin.games().join(p, t);
            }
            case "leave" -> { if (p != null) plugin.games().leave(p); }
            case "list", "games" -> list(s);
            case "stats" -> {
                UUID u = a.length > 1 ? plugin.stats().findByName(a[1]) : (p != null ? p.getUniqueId() : null);
                if (u == null) { s.sendMessage(Msg.mm(Msg.PREFIX + "<red>No stats for that player.")); return true; }
                for (String line : plugin.stats().describe(u)) s.sendMessage(Msg.mm(line));
            }
            case "top" -> {
                GameType t = a.length > 1 ? GameType.byId(a[1]) : null;
                String key = t != null ? t.id : (a.length > 1 && a[1].equalsIgnoreCase("creeper") ? "creeper_party" : null);
                s.sendMessage(Msg.mm(Msg.PREFIX + "<gold>Top wins - " + (key == null ? "all games" : key)));
                int i = 1;
                for (Stats.Entry e : plugin.stats().top(key, 10))
                    s.sendMessage(Msg.mm(" <yellow>#" + i++ + " <white>" + Msg.esc(e.name()) + " <gray>- " + e.value()));
            }
            case "start" -> {
                if (!admin) return noPerm(s);
                GameType t = a.length > 1 ? GameType.byId(a[1]) : null;
                if (t == null) { list(s); return true; }
                plugin.games().forceStart(s, t);
            }
            case "stop" -> { if (!admin) return noPerm(s); plugin.games().stop(); }
            case "reload" -> {
                if (!admin) return noPerm(s);
                plugin.reloadConfig();
                plugin.gemini().reload();
                s.sendMessage(Msg.mm(Msg.PREFIX + "<green>Config reloaded."));
            }
            case "rebuild" -> {
                if (!admin) return noPerm(s);
                if (plugin.games().current() != null) { s.sendMessage(Msg.mm(Msg.PREFIX + "<red>Stop the running game first.")); return true; }
                plugin.arenas().forgetAll();
                s.sendMessage(Msg.mm(Msg.PREFIX + "<green>Arenas will be rebuilt the next time each game starts (lobby: after restart)."));
            }
            case "setkey" -> {
                if (!admin) return noPerm(s);
                if (a.length < 2) { s.sendMessage("Usage: /pg setkey <gemini-api-key>"); return true; }
                plugin.getConfig().set("gemini.api-key", a[1].trim());
                plugin.saveConfig();
                plugin.gemini().reload();
                s.sendMessage(Msg.mm(Msg.PREFIX + "<green>Gemini key saved. Testing..."));
                plugin.gemini().test().thenAccept(msg -> Bukkit.getScheduler().runTask(plugin,
                        () -> s.sendMessage(Msg.mm(Msg.PREFIX + Msg.esc(msg)))));
            }
            case "aitest" -> {
                if (!admin) return noPerm(s);
                plugin.gemini().test().thenAccept(msg -> Bukkit.getScheduler().runTask(plugin,
                        () -> s.sendMessage(Msg.mm(Msg.PREFIX + Msg.esc(msg)))));
            }
            default -> help(s, admin);
        }
        return true;
    }

    private boolean noPerm(CommandSender s) {
        s.sendMessage(Msg.mm(Msg.PREFIX + "<red>Only admins can do that."));
        return true;
    }

    private void list(CommandSender s) {
        s.sendMessage(Msg.mm(Msg.PREFIX + "<gold>Games:"));
        for (GameType t : GameType.values())
            s.sendMessage(Msg.mm(" " + t.fancy() + " <dark_gray>(" + t.id + ") <gray>- " + t.desc));
    }

    private void help(CommandSender s, boolean admin) {
        String[] lines = {
                "<gold><b>PartyGames commands",
                " <yellow>/play</yellow> <gray>- open the game menu",
                " <yellow>/pg join <game></yellow> <gray>- join a game queue",
                " <yellow>/pg leave</yellow> <gray>- leave queue or game",
                " <yellow>/pg stats [player]</yellow> <gray>- show stats",
                " <yellow>/pg top [game]</yellow> <gray>- leaderboard",
                " <yellow>/pg list</yellow> <gray>- all games"};
        for (String l : lines) s.sendMessage(Msg.mm(l));
        if (admin) for (String l : new String[]{
                "<red><b>Admin",
                " <yellow>/pg start <game></yellow> <gray>- force start (uses the queue)",
                " <yellow>/pg stop</yellow> <gray>- stop the running game",
                " <yellow>/pg setkey <key></yellow> <gray>- set Gemini API key",
                " <yellow>/pg aitest</yellow> <gray>- test the AI connection",
                " <yellow>/pg rebuild</yellow> <gray>- rebuild all arenas",
                " <yellow>/pg reload</yellow> <gray>- reload config"}) s.sendMessage(Msg.mm(l));
    }

    @Override
    public List<String> onTabComplete(CommandSender s, Command cmd, String label, String[] a) {
        List<String> out = new ArrayList<>();
        if (cmd.getName().equalsIgnoreCase("play")) {
            if (a.length == 1) for (GameType t : GameType.values()) out.add(t.id);
        } else if (a.length == 1) {
            out.addAll(List.of("join", "leave", "list", "stats", "top", "help"));
            if (s.hasPermission("partygames.admin")) out.addAll(List.of("start", "stop", "reload", "rebuild", "setkey", "aitest"));
        } else if (a.length == 2 && List.of("join", "start", "top").contains(a[0].toLowerCase())) {
            for (GameType t : GameType.values()) out.add(t.id);
        }
        String last = a.length > 0 ? a[a.length - 1].toLowerCase() : "";
        out.removeIf(x -> !x.startsWith(last));
        return out;
    }
}
