package com.partygames.core;

import com.partygames.PartyGames;
import com.partygames.games.*;
import org.bukkit.Material;
import org.bukkit.entity.Villager;

import java.util.function.Function;

public enum GameType {
    MURDER("murder", "Murder Mystery", "<red>", Material.IRON_SWORD, Villager.Profession.CLERIC,
            "Find the murderer before it's too late!", MurderMystery::new),
    HIDESEEK("hideseek", "Hide and Seek", "<green>", Material.OAK_LEAVES, Villager.Profession.FARMER,
            "Disguise as a block and hide!", HideAndSeek::new),
    AMONGUS("amongus", "Among Us", "<aqua>", Material.REDSTONE, Villager.Profession.CARTOGRAPHER,
            "Do tasks, find the impostor.", AmongUs::new),
    ITEMRACE("itemrace", "Item Race", "<gold>", Material.DIAMOND_PICKAXE, Villager.Profession.TOOLSMITH,
            "Race to find the target item.", ItemRace::new),
    BLOCKPARTY("blockparty", "Block Party", "<light_purple>", Material.MAGENTA_CONCRETE, Villager.Profession.SHEPHERD,
            "Stand on the right color!", BlockParty::new),
    MINEMILLION("minemillion", "Minemillion", "<yellow>", Material.CREEPER_HEAD, Villager.Profession.LIBRARIAN,
            "Rare answers = more points. Classic or Creeper Party!", Minemillion::new),
    DEATHRUN("deathrun", "Deathrun", "<dark_red>", Material.LAVA_BUCKET, Villager.Profession.WEAPONSMITH,
            "Run the course - dodge the traps.", Deathrun::new),
    LUCKYWARS("luckywars", "Lucky Block Wars", "<yellow>", Material.SPONGE, Villager.Profession.ARMORER,
            "Break lucky blocks, be the last alive.", LuckyBlockWars::new),
    TRIVIA("trivia", "Trivia", "<blue>", Material.BOOK, Villager.Profession.MASON,
            "AI quiz - fast correct answers win.", Trivia::new);

    public final String id, display, color, desc;
    public final Material icon;
    public final Villager.Profession profession;
    private final Function<PartyGames, Game> factory;

    GameType(String id, String display, String color, Material icon, Villager.Profession prof, String desc,
             Function<PartyGames, Game> factory) {
        this.id = id; this.display = display; this.color = color; this.icon = icon;
        this.profession = prof; this.desc = desc; this.factory = factory;
    }

    public String fancy() { return color + "<b>" + display + "</b>"; }

    public Game create(PartyGames plugin) { return factory.apply(plugin); }

    public int min(PartyGames p) { return p.getConfig().getInt("games." + id + ".min", 2); }

    public int max(PartyGames p) { return p.getConfig().getInt("games." + id + ".max", 12); }

    public static GameType byId(String s) {
        for (GameType t : values()) if (t.id.equalsIgnoreCase(s) || t.name().equalsIgnoreCase(s)) return t;
        return null;
    }
}
