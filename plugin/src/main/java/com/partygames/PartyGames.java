package com.partygames;

import com.partygames.ai.Gemini;
import com.partygames.ai.QuestionBank;
import com.partygames.core.*;
import org.bukkit.Bukkit;
import org.bukkit.entity.Player;
import org.bukkit.plugin.java.JavaPlugin;

public final class PartyGames extends JavaPlugin {
    private static PartyGames instance;
    private GameManager games;
    private Stats stats;
    private Lobby lobby;
    private Arenas arenas;
    private Gemini gemini;
    private QuestionBank questions;

    public static PartyGames get() { return instance; }

    @Override
    public void onEnable() {
        instance = this;
        saveDefaultConfig();
        arenas = new Arenas(this);
        stats = new Stats(this);
        gemini = new Gemini(this);
        questions = new QuestionBank(this);
        games = new GameManager(this);
        lobby = new Lobby(this);
        lobby.setup();

        getServer().getPluginManager().registerEvents(new LobbyListener(this), this);
        Commands cmds = new Commands(this);
        for (String c : new String[]{"pg", "play"}) {
            var pc = getCommand(c);
            if (pc != null) { pc.setExecutor(cmds); pc.setTabCompleter(cmds); }
        }
        for (Player p : Bukkit.getOnlinePlayers()) lobby.send(p);
        getLogger().info("PartyGames ready! AI " + (gemini.enabled() ? "enabled" : "disabled (set gemini.api-key or /pg setkey)"));
    }

    @Override
    public void onDisable() {
        if (games != null) games.shutdown();
        if (stats != null) stats.save();
    }

    public GameManager games() { return games; }
    public Stats stats() { return stats; }
    public Lobby lobby() { return lobby; }
    public Arenas arenas() { return arenas; }
    public Gemini gemini() { return gemini; }
    public QuestionBank questions() { return questions; }
}
