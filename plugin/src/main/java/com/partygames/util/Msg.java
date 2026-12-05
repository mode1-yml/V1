package com.partygames.util;

import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.minimessage.MiniMessage;
import net.kyori.adventure.text.serializer.plain.PlainTextComponentSerializer;
import net.kyori.adventure.title.Title;
import org.bukkit.Sound;
import org.bukkit.entity.Player;

import java.time.Duration;
import java.util.Collection;

/** Small helpers for MiniMessage text, titles and sounds. */
public final class Msg {
    private static final MiniMessage MM = MiniMessage.miniMessage();
    public static final String PREFIX = "<gradient:#ff7a18:#ffd200><b>Party</b></gradient><gray> » </gray>";

    private Msg() {}

    public static Component mm(String s) { return MM.deserialize(s); }

    /** Escape user text so it can be inserted into MiniMessage safely. */
    public static String esc(String s) { return MM.escapeTags(s); }

    public static String plain(Component c) { return PlainTextComponentSerializer.plainText().serialize(c); }

    public static void send(Player p, String s) { p.sendMessage(mm(PREFIX + s)); }

    public static void send(Collection<? extends Player> ps, String s) {
        Component c = mm(PREFIX + s);
        for (Player p : ps) p.sendMessage(c);
    }

    public static void raw(Collection<? extends Player> ps, String s) {
        Component c = mm(s);
        for (Player p : ps) p.sendMessage(c);
    }

    public static void title(Player p, String title, String sub, int fadeIn, int stay, int fadeOut) {
        p.showTitle(Title.title(mm(title), mm(sub), Title.Times.times(
                Duration.ofMillis(fadeIn * 50L), Duration.ofMillis(stay * 50L), Duration.ofMillis(fadeOut * 50L))));
    }

    public static void title(Collection<? extends Player> ps, String title, String sub) {
        for (Player p : ps) title(p, title, sub, 5, 40, 10);
    }

    public static void actionBar(Player p, String s) { p.sendActionBar(mm(s)); }

    public static void sound(Player p, Sound s, float pitch) { p.playSound(p.getLocation(), s, 1f, pitch); }

    public static void sound(Collection<? extends Player> ps, Sound s, float pitch) {
        for (Player p : ps) sound(p, s, pitch);
    }
}
