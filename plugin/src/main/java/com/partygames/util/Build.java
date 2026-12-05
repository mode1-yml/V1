package com.partygames.util;

import org.bukkit.Location;
import org.bukkit.Material;
import org.bukkit.World;
import org.bukkit.block.Block;
import org.bukkit.block.data.BlockData;

/** Simple block-building helpers used by the arena generators. */
public final class Build {
    private Build() {}

    public static void fill(World w, int x1, int y1, int z1, int x2, int y2, int z2, Material m) {
        int ax = Math.min(x1, x2), bx = Math.max(x1, x2);
        int ay = Math.min(y1, y2), by = Math.max(y1, y2);
        int az = Math.min(z1, z2), bz = Math.max(z1, z2);
        for (int x = ax; x <= bx; x++)
            for (int y = ay; y <= by; y++)
                for (int z = az; z <= bz; z++)
                    w.getBlockAt(x, y, z).setType(m, false);
    }

    /** Walls only (no floor/ceiling). */
    public static void walls(World w, int x1, int y1, int z1, int x2, int y2, int z2, Material m) {
        fill(w, x1, y1, z1, x2, y2, z1, m);
        fill(w, x1, y1, z2, x2, y2, z2, m);
        fill(w, x1, y1, z1, x1, y2, z2, m);
        fill(w, x2, y1, z1, x2, y2, z2, m);
    }

    /** Floor, walls and ceiling with air inside. */
    public static void room(World w, int x1, int y1, int z1, int x2, int y2, int z2, Material floor, Material wall, Material ceil) {
        fill(w, x1, y1, z1, x2, y2, z2, Material.AIR);
        fill(w, x1, y1, z1, x2, y1, z2, floor);
        walls(w, x1, y1, z1, x2, y2, z2, wall);
        if (ceil != null) fill(w, x1, y2, z1, x2, y2, z2, ceil);
    }

    public static void set(World w, int x, int y, int z, Material m) { w.getBlockAt(x, y, z).setType(m, false); }

    public static void set(World w, int x, int y, int z, BlockData d) { w.getBlockAt(x, y, z).setBlockData(d, false); }

    public static Block block(World w, int x, int y, int z) { return w.getBlockAt(x, y, z); }

    public static Location loc(World w, double x, double y, double z) { return new Location(w, x + 0.5, y, z + 0.5); }

    public static Location loc(World w, double x, double y, double z, float yaw) {
        Location l = loc(w, x, y, z);
        l.setYaw(yaw);
        return l;
    }

    /** Simple oak tree. */
    public static void tree(World w, int x, int y, int z) {
        for (int i = 0; i < 5; i++) set(w, x, y + i, z, Material.OAK_LOG);
        for (int dx = -2; dx <= 2; dx++)
            for (int dz = -2; dz <= 2; dz++)
                for (int dy = 3; dy <= 5; dy++) {
                    if (Math.abs(dx) + Math.abs(dz) > (dy == 5 ? 1 : 3)) continue;
                    if (dx == 0 && dz == 0 && dy < 5) continue;
                    set(w, x + dx, y + dy, z + dz, Material.OAK_LEAVES);
                }
    }
}
