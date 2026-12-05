package com.partygames.core;

import com.partygames.PartyGames;
import org.bukkit.configuration.ConfigurationSection;
import org.bukkit.configuration.file.YamlConfiguration;

import java.io.File;
import java.io.IOException;
import java.util.*;

/** Per-player, per-game stats in plugins/PartyGames/stats.yml. */
public class Stats {
    private final PartyGames plugin;
    private final File file;
    private YamlConfiguration data;

    public record Entry(String name, int value) {}

    public Stats(PartyGames plugin) {
        this.plugin = plugin;
        this.file = new File(plugin.getDataFolder(), "stats.yml");
        this.data = YamlConfiguration.loadConfiguration(file);
    }

    public void record(UUID u, String name, String game, boolean win, int score) {
        String base = "players." + u + ".";
        if (name != null) data.set(base + "name", name);
        String g = base + "games." + game + ".";
        data.set(g + "played", data.getInt(g + "played") + 1);
        if (win) {
            data.set(g + "wins", data.getInt(g + "wins") + 1);
            data.set(base + "total-wins", data.getInt(base + "total-wins") + 1);
        }
        data.set(g + "score", data.getInt(g + "score") + Math.max(0, score));
        data.set(g + "best", Math.max(data.getInt(g + "best"), score));
        data.set(base + "total-played", data.getInt(base + "total-played") + 1);
    }

    public void save() {
        try { data.save(file); } catch (IOException e) { plugin.getLogger().warning("Could not save stats: " + e); }
    }

    /** game = null for total wins. */
    public List<Entry> top(String game, int n) {
        List<Entry> l = new ArrayList<>();
        ConfigurationSection ps = data.getConfigurationSection("players");
        if (ps == null) return l;
        for (String k : ps.getKeys(false)) {
            String name = ps.getString(k + ".name", "?");
            int v = game == null ? ps.getInt(k + ".total-wins") : ps.getInt(k + ".games." + game + ".wins");
            if (v > 0) l.add(new Entry(name, v));
        }
        l.sort((a, b) -> b.value() - a.value());
        return l.size() > n ? l.subList(0, n) : l;
    }

    public UUID findByName(String name) {
        ConfigurationSection ps = data.getConfigurationSection("players");
        if (ps == null) return null;
        for (String k : ps.getKeys(false)) if (name.equalsIgnoreCase(ps.getString(k + ".name"))) return UUID.fromString(k);
        return null;
    }

    public List<String> describe(UUID u) {
        List<String> out = new ArrayList<>();
        String base = "players." + u;
        ConfigurationSection s = data.getConfigurationSection(base);
        if (s == null) { out.add("<gray>No games played yet."); return out; }
        out.add("<gold><b>" + s.getString("name", "?") + "</b> <gray>- " + s.getInt("total-wins") + " wins / "
                + s.getInt("total-played") + " games");
        ConfigurationSection g = s.getConfigurationSection("games");
        if (g != null) for (String k : g.getKeys(false)) {
            out.add(" <yellow>" + k + "<gray>: <white>" + g.getInt(k + ".wins") + "<gray> wins, <white>"
                    + g.getInt(k + ".played") + "<gray> played, best <white>" + g.getInt(k + ".best"));
        }
        return out;
    }
}
