package com.partygames.games;

import com.partygames.PartyGames;
import com.partygames.core.Game;
import com.partygames.core.GameType;
import com.partygames.util.Build;
import com.partygames.util.Msg;
import org.bukkit.Location;
import org.bukkit.Material;
import org.bukkit.World;
import org.bukkit.entity.Display;
import org.bukkit.entity.Player;
import org.bukkit.entity.TextDisplay;
import org.bukkit.event.EventHandler;
import org.bukkit.event.block.Action;
import org.bukkit.event.player.PlayerInteractEvent;
import org.bukkit.event.player.PlayerMoveEvent;
import org.bukkit.inventory.EquipmentSlot;
import org.bukkit.util.Transformation;
import org.joml.AxisAngle4f;
import org.joml.Vector3f;

import java.util.ArrayList;
import java.util.List;

/** Shared quiz stage for Trivia and Minemillion: players stand on podiums around a big screen. */
public abstract class QuizGame extends Game {
    protected static final int Y = 64;
    protected final List<TextDisplay> screens = new ArrayList<>();
    protected boolean frozen = true;

    protected QuizGame(PartyGames plugin, GameType type) { super(plugin, type); }

    protected void setupStage() {
        world = plugin.arenas().get("pg_quiz", 1, QuizGame::build);
        world.setSpawnLocation(new Location(world, 0.5, Y + 6, 0.5));
        List<Player> ps = online();
        for (int i = 0; i < ps.size(); i++) ps.get(i).teleport(seat(world, i, ps.size()));
        // four screens so everyone can read
        for (int i = 0; i < 4; i++) {
            float yaw = i * 90f;
            Location l = new Location(world, 0.5, Y + 3.2, 0.5);
            double rad = Math.toRadians(yaw);
            l.add(-Math.sin(rad) * 1.6, 0, Math.cos(rad) * 1.6);
            l.setYaw(yaw);
            TextDisplay td = world.spawn(l, TextDisplay.class, d -> {
                d.setBillboard(Display.Billboard.FIXED);
                d.setPersistent(false);
                d.setLineWidth(220);
                d.setShadowed(true);
                d.setBackgroundColor(org.bukkit.Color.fromARGB(160, 10, 10, 30));
                d.setTransformation(new Transformation(new Vector3f(), new AxisAngle4f(),
                        new Vector3f(0.9f, 0.9f, 0.9f), new AxisAngle4f()));
            });
            screens.add(td);
        }
    }

    protected void screen(String mini) {
        for (TextDisplay td : screens) if (td.isValid()) td.text(Msg.mm(mini));
    }

    public static Location seat(World w, int i, int n) {
        int spots = Math.max(n, 6);
        double a = Math.toRadians(360.0 * i / spots);
        double r = 7;
        Location l = new Location(w, 0.5 + Math.cos(a) * r, Y + 2, 0.5 + Math.sin(a) * r);
        l.setDirection(new Location(w, 0.5, Y + 2, 0.5).toVector().subtract(l.toVector()));
        l.setPitch(-10);
        return l;
    }

    @Override
    protected void onEnd() {
        for (TextDisplay td : screens) td.remove();
        screens.clear();
    }

    @EventHandler(ignoreCancelled = true)
    public void quizFreeze(PlayerMoveEvent e) {
        if (!frozen || !isAlive(e.getPlayer())) return;
        Location f = e.getFrom(), t = e.getTo();
        if (f.getX() != t.getX() || f.getZ() != t.getZ() || t.getY() > f.getY()) {
            Location keep = f.clone();
            keep.setYaw(t.getYaw());
            keep.setPitch(t.getPitch());
            e.setTo(keep);
        }
    }

    @EventHandler
    public void quizItem(PlayerInteractEvent e) {
        if (e.getHand() != EquipmentSlot.HAND || !isAlive(e.getPlayer()) || e.getItem() == null) return;
        if (e.getAction() == Action.PHYSICAL) return;
        e.setCancelled(true);
        onItem(e.getPlayer(), e.getPlayer().getInventory().getHeldItemSlot());
    }

    /** A player right/left-clicked with the item in this hotbar slot. */
    protected void onItem(Player p, int slot) {}

    private static void build(World w) {
        Build.fill(w, -16, Y - 3, -16, 16, Y + 10, 16, Material.AIR);
        for (int x = -14; x <= 14; x++)
            for (int z = -14; z <= 14; z++) {
                double d = Math.sqrt(x * x + z * z);
                if (d > 14.5) continue;
                Material m = d > 13.5 ? Material.GOLD_BLOCK : (Math.abs(d - 7) < 1) ? Material.SMOOTH_QUARTZ
                        : ((x + z) & 1) == 0 ? Material.POLISHED_BLACKSTONE : Material.BLACKSTONE;
                Build.set(w, x, Y, z, m);
                Build.set(w, x, Y - 1, z, Material.BLACKSTONE);
                if (d > 13.5) Build.set(w, x, Y + 1, z, Material.GLASS_PANE);
            }
        // podium ring (players stand on it)
        for (int x = -9; x <= 9; x++)
            for (int z = -9; z <= 9; z++) {
                double d = Math.sqrt((x + 0.5 - 0.5) * (x + 0.5 - 0.5) + (z + 0.5 - 0.5) * (z + 0.5 - 0.5));
                if (Math.abs(d - 7) < 0.9) Build.set(w, x, Y + 1, z, Material.QUARTZ_BLOCK);
            }
        // center screen pillar
        for (int y = Y + 1; y <= Y + 2; y++) Build.fill(w, 0, y, 0, 0, y, 0, Material.SEA_LANTERN);
        Build.set(w, 0, Y + 3, 0, Material.BEACON);
        // light posts
        for (int i = 0; i < 8; i++) {
            double a = Math.toRadians(45.0 * i);
            int x = (int) Math.round(Math.cos(a) * 11), z = (int) Math.round(Math.sin(a) * 11);
            Build.fill(w, x, Y + 1, z, x, Y + 3, z, Material.POLISHED_BLACKSTONE_WALL);
            Build.set(w, x, Y + 4, z, Material.SEA_LANTERN);
        }
    }
}
