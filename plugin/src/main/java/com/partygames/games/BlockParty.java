package com.partygames.games;

import com.partygames.PartyGames;
import com.partygames.core.Game;
import com.partygames.core.GameType;
import com.partygames.util.Build;
import com.partygames.util.Items;
import com.partygames.util.Msg;
import org.bukkit.Location;
import org.bukkit.Material;
import org.bukkit.Sound;
import org.bukkit.World;
import org.bukkit.entity.Player;
import org.bukkit.event.entity.EntityDamageEvent;

import java.util.*;

/** Music plays, a color is called, every other color disappears. Last one standing wins. */
public class BlockParty extends Game {
    private static final int Y = 64, H = 16; // floor is 32x32: -16..15
    // a little melody (note-block pitches)
    private static final float[] SONG = {1.0f, 1.19f, 1.33f, 1.5f, 1.33f, 1.19f, 1.0f, 0.89f, 1.0f, 1.19f, 1.5f, 1.78f, 1.5f, 1.33f, 1.19f, 1.0f};

    private int round = 0, color;
    private final List<UUID> outThisRound = new ArrayList<>();

    public BlockParty(PartyGames plugin) { super(plugin, GameType.BLOCKPARTY); }

    @Override protected int voidY() { return Y - 8; }

    @Override
    protected void onStart() {
        world = plugin.arenas().get("pg_blockparty", 1, BlockParty::build);
        world.setSpawnLocation(new Location(world, 0.5, Y + 6, 0.5));
        drawFloor(4);
        List<Player> ps = online();
        for (int i = 0; i < ps.size(); i++) {
            double a = Math.toRadians(360.0 * i / ps.size());
            ps.get(i).teleport(new Location(world, 0.5 + Math.cos(a) * 8, Y + 1, 0.5 + Math.sin(a) * 8));
        }
        updateSidebar();
        later(60, this::dance);
    }

    /** Music phase with a new pattern. */
    private void dance() {
        round++;
        outThisRound.clear();
        int cell = round < 4 ? 4 : round < 8 ? 3 : round < 12 ? 2 : 1;
        drawFloor(cell);
        bar.name(Msg.mm("<light_purple>♫ Dance! <gray>Round " + round));
        bar.progress(1f);
        updateSidebar();
        int beats = 10 + rnd.nextInt(8);
        final int[] i = {0};
        final org.bukkit.scheduler.BukkitTask[] t = new org.bukkit.scheduler.BukkitTask[1];
        t[0] = every(0, 4, () -> {
            float pitch = SONG[i[0] % SONG.length];
            for (Player p : online()) {
                p.playSound(p.getLocation(), Sound.BLOCK_NOTE_BLOCK_HARP, 0.8f, pitch);
                if (i[0] % 2 == 0) p.playSound(p.getLocation(), Sound.BLOCK_NOTE_BLOCK_BASS, 0.6f, pitch * 0.5f);
            }
            if (++i[0] >= beats) { t[0].cancel(); callColor(); }
        });
    }

    private void callColor() {
        // pick a color that exists on the floor
        Set<Integer> present = new HashSet<>();
        for (int x = -H; x < H; x += 1) for (int z = -H; z < H; z += 1) {
            Material m = world.getBlockAt(x, Y, z).getType();
            for (int c = 0; c < 16; c++) if (Items.CONCRETE[c] == m) present.add(c);
        }
        List<Integer> pl = new ArrayList<>(present);
        color = pl.get(rnd.nextInt(pl.size()));
        String name = Items.COLOR_TAGS[color] + "<b>" + Items.COLOR_NAMES[color].toUpperCase();
        for (Player p : alivePlayers()) for (int s = 0; s < 9; s++) p.getInventory().setItem(s, Items.of(Items.CONCRETE[color], name));
        Msg.title(online(), name, "<white>Get on it!");
        double secs = Math.max(1.3, 4.5 - round * 0.25);
        int ticks = (int) (secs * 20);
        final int[] left = {ticks};
        final org.bukkit.scheduler.BukkitTask[] t = new org.bukkit.scheduler.BukkitTask[1];
        t[0] = every(0, 2, () -> {
            bar.name(Msg.mm(name + " <gray>" + String.format("%.1f", left[0] / 20.0) + "s"));
            bar.progress(Math.max(0f, left[0] / (float) ticks));
            if (left[0] % 10 == 0) for (Player p : online()) p.playSound(p.getLocation(), Sound.BLOCK_NOTE_BLOCK_HAT, 1f, 1.5f);
            left[0] -= 2;
            if (left[0] <= 0) { t[0].cancel(); drop(); }
        });
    }

    private void drop() {
        Material keep = Items.CONCRETE[color];
        for (int x = -H; x < H; x++) for (int z = -H; z < H; z++)
            if (world.getBlockAt(x, Y, z).getType() != keep) world.getBlockAt(x, Y, z).setType(Material.AIR, false);
        for (Player p : online()) { p.getInventory().clear(); p.playSound(p.getLocation(), Sound.BLOCK_PISTON_CONTRACT, 1f, 0.8f); }
        bar.name(Msg.mm("<red>Don't fall!"));
        later(70, () -> {
            for (Player p : alivePlayers()) addScore(p, 1);
            if (running) dance();
        });
    }

    private void drawFloor(int cell) {
        Material[] cells = new Material[(32 / cell + 1) * (32 / cell + 1)];
        int per = 32 / cell + 1;
        int colors = Math.min(16, 6 + round);
        for (int i = 0; i < cells.length; i++) cells[i] = Items.CONCRETE[rnd.nextInt(colors)];
        for (int x = -H; x < H; x++) for (int z = -H; z < H; z++) {
            int cx = (x + H) / cell, cz = (z + H) / cell;
            world.getBlockAt(x, Y, z).setType(cells[cx * per + cz], false);
        }
    }

    @Override
    protected void onFatal(Player p, EntityDamageEvent.DamageCause cause, Player killer) {
        outThisRound.add(p.getUniqueId());
        eliminate(p, "<gray>" + p.getName() + " fell! <dark_gray>(round " + round + ")");
        if (running) p.teleport(world.getSpawnLocation());
    }

    @Override
    protected void checkWin() {
        if (players.size() >= 2 && alive.size() == 1) finish(new ArrayList<>(alive), null);
        else if (alive.isEmpty()) {
            if (players.size() >= 2) finish(new ArrayList<>(outThisRound), "<yellow>Everyone fell at once - it's a tie!");
            else finish(round >= 10 ? List.copyOf(players) : List.of(), "<gray>You survived <white>" + (round - 1) + "</white> rounds"
                    + (round >= 10 ? " - solo win!" : " (survive 9 for a solo win)"));
        }
        updateSidebar();
    }

    private void updateSidebar() {
        sidebar.lines(List.of("<gray>Round: <white>" + Math.max(1, round), "<gray>Alive: <green>" + alive.size(), " ",
                "<light_purple>Stand on the called color!"));
    }

    private static void build(World w) {
        Build.fill(w, -22, Y - 6, -22, 22, Y + 12, 22, Material.AIR);
        // lava-free void under the floor; decorative rim and walls
        for (int x = -H - 1; x <= H; x++) for (int z = -H - 1; z <= H; z++) {
            boolean rim = x == -H - 1 || x == H || z == -H - 1 || z == H;
            if (rim) {
                Build.set(w, x, Y, z, Material.SEA_LANTERN);
                Build.fill(w, x, Y + 1, z, x, Y + 4, z, Material.GLASS);
            }
        }
        // speakers / lights
        for (int[] c : new int[][]{{-H - 1, -H - 1}, {H, -H - 1}, {-H - 1, H}, {H, H}}) {
            Build.fill(w, c[0], Y + 1, c[1], c[0], Y + 6, c[1], Material.NOTE_BLOCK);
            Build.set(w, c[0], Y + 7, c[1], Material.JACK_O_LANTERN);
        }
    }
}
