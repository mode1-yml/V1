package com.partygames.core;

import com.partygames.PartyGames;
import com.partygames.util.Worlds;
import org.bukkit.World;
import org.bukkit.configuration.file.YamlConfiguration;

import java.io.File;
import java.io.IOException;
import java.util.function.Consumer;

/** Remembers which arenas were already generated (and their version) in arenas.yml. */
public class Arenas {
    private final PartyGames plugin;
    private final File file;
    private final YamlConfiguration data;

    public Arenas(PartyGames plugin) {
        this.plugin = plugin;
        this.file = new File(plugin.getDataFolder(), "arenas.yml");
        this.data = YamlConfiguration.loadConfiguration(file);
    }

    /** Get (create) a void world and build the arena into it if it isn't built at this version yet. */
    public World get(String world, int version, Consumer<World> builder) {
        World w = Worlds.voidWorld(world);
        if (data.getInt(world, -1) != version) {
            plugin.getLogger().info("Building arena " + world + " (v" + version + ")...");
            builder.accept(w);
            data.set(world, version);
            save();
        }
        return w;
    }

    public void forget(String world) { data.set(world, null); save(); }

    public void forgetAll() { for (String k : data.getKeys(false)) data.set(k, null); save(); }

    private void save() {
        try { data.save(file); } catch (IOException e) { plugin.getLogger().warning("arenas.yml: " + e); }
    }
}
