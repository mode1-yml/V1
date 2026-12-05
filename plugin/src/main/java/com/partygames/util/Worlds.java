package com.partygames.util;

import org.bukkit.Bukkit;
import org.bukkit.Difficulty;
import org.bukkit.GameRules;
import org.bukkit.World;
import org.bukkit.WorldCreator;
import org.bukkit.WorldType;
import org.bukkit.generator.ChunkGenerator;

import java.io.File;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Comparator;
import java.util.stream.Stream;

public final class Worlds {
    private Worlds() {}

    /** Empty world generator. */
    public static class Void extends ChunkGenerator {}

    public static World voidWorld(String name) {
        World w = Bukkit.getWorld(name);
        if (w == null) {
            w = new WorldCreator(name).generator(new Void()).type(WorldType.FLAT).generateStructures(false).createWorld();
        }
        if (w != null) setupRules(w, true);
        return w;
    }

    public static void setupRules(World w, boolean frozen) {
        w.setGameRule(GameRules.SPAWN_MOBS, false);
        w.setGameRule(GameRules.SPAWN_MONSTERS, false);
        w.setGameRule(GameRules.SPAWN_PHANTOMS, false);
        w.setGameRule(GameRules.SPAWN_PATROLS, false);
        w.setGameRule(GameRules.SPAWN_WANDERING_TRADERS, false);
        w.setGameRule(GameRules.SHOW_ADVANCEMENT_MESSAGES, false);
        w.setGameRule(GameRules.SHOW_DEATH_MESSAGES, false);
        w.setGameRule(GameRules.IMMEDIATE_RESPAWN, true);
        w.setGameRule(GameRules.MOB_GRIEFING, false);
        if (frozen) {
            w.setGameRule(GameRules.ADVANCE_TIME, false);
            w.setGameRule(GameRules.ADVANCE_WEATHER, false);
            w.setTime(6000);
            w.setStorm(false);
            w.setThundering(false);
            w.setDifficulty(Difficulty.NORMAL);
        }
    }

    /** Unload a world (without saving) and delete its folder. */
    public static void deleteWorld(String name) {
        World w = Bukkit.getWorld(name);
        File folder = w != null ? w.getWorldFolder() : new File(Bukkit.getWorldContainer(), name);
        if (w != null) Bukkit.unloadWorld(w, false);
        deleteFolder(folder.toPath());
    }

    public static void deleteFolder(Path p) {
        if (!Files.exists(p)) return;
        try (Stream<Path> s = Files.walk(p)) {
            s.sorted(Comparator.reverseOrder()).forEach(f -> { try { Files.delete(f); } catch (IOException ignored) {} });
        } catch (IOException ignored) {}
    }
}
