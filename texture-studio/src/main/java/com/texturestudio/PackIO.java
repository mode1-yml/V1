package com.texturestudio;

import net.minecraft.client.MinecraftClient;
import net.minecraft.resource.InputSupplier;
import net.minecraft.resource.Resource;
import net.minecraft.resource.ResourcePack;
import net.minecraft.resource.ResourcePackManager;
import net.minecraft.resource.ResourcePackProfile;
import net.minecraft.resource.ResourceType;
import net.minecraft.text.Text;
import net.minecraft.util.Identifier;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.TreeMap;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

/** Everything that touches resource packs on disk or in the pack manager. */
public final class PackIO {
    private PackIO() {}

    /** Pseudo pack id meaning "whatever texture the game is using right now". */
    public static final String ACTIVE = "<active>";
    public static final String EDITS_FOLDER = "TextureStudio_Edits";
    public static final String EDITS_ID = "file/" + EDITS_FOLDER;
    public static final String EDITABLE_SUFFIX = "_editable";
    /** Resource pack format of Minecraft 1.21.11. */
    public static final int PACK_FORMAT = 75;

    private static MinecraftClient mc() { return MinecraftClient.getInstance(); }
    private static ResourcePackManager manager() { return mc().getResourcePackManager(); }
    public static Path packsDir() { return mc().getResourcePackDir(); }
    public static Path editsRoot() { return packsDir().resolve(EDITS_FOLDER); }

    // ------------------------------------------------------------------ packs

    public static void rescan() {
        try {
            ensureEditsPack();
        } catch (IOException e) {
            TextureStudioClient.LOG.error("Could not create the edits pack", e);
        }
        manager().scanPacks();
    }

    /** Every pack Minecraft knows about, highest priority first for enabled packs. */
    public static List<ResourcePackProfile> allProfiles() {
        List<ResourcePackProfile> out = new ArrayList<>(manager().getEnabledProfiles());
        java.util.Collections.reverse(out);
        for (ResourcePackProfile p : manager().getProfiles())
            if (!out.contains(p)) out.add(p);
        return out;
    }

    public static ResourcePackProfile profile(String id) { return manager().getProfile(id); }

    public static boolean isEnabled(String id) { return manager().getEnabledIds().contains(id); }

    public static Text displayName(String id) {
        if (ACTIVE.equals(id)) return Text.literal("Active game textures");
        if (EDITS_ID.equals(id)) return Text.literal("Texture Studio Edits");
        ResourcePackProfile p = profile(id);
        return p == null ? Text.literal(id) : p.getDisplayName();
    }

    /** Folder pack inside the resourcepacks folder, or null. */
    public static Path folderOf(String id) {
        if (id == null || !id.startsWith("file/")) return null;
        Path p = packsDir().resolve(id.substring(5)).normalize();
        return p.startsWith(packsDir()) && Files.isDirectory(p) ? p : null;
    }

    /** Zip pack inside the resourcepacks folder, or null. */
    public static Path zipOf(String id) {
        if (id == null || !id.startsWith("file/")) return null;
        Path p = packsDir().resolve(id.substring(5)).normalize();
        return p.startsWith(packsDir()) && Files.isRegularFile(p) ? p : null;
    }

    /** Packs we can save into: the edits pack first, then every pack in the resourcepacks folder. */
    public static List<String> writableTargets() {
        List<String> out = new ArrayList<>();
        out.add(EDITS_ID);
        for (ResourcePackProfile p : allProfiles()) {
            String id = p.getId();
            if (id.equals(EDITS_ID)) continue;
            if (folderOf(id) != null || zipOf(id) != null) out.add(id);
        }
        return out;
    }

    public static String targetLabel(String id) {
        String name = displayName(id).getString();
        if (zipOf(id) != null) return name + " (zip)";
        if (!EDITS_ID.equals(id) && !isEnabled(id)) return name + " (off)";
        return name;
    }

    public static void ensureEditsPack() throws IOException {
        Path root = editsRoot();
        Files.createDirectories(root.resolve("assets/minecraft/textures"));
        Path meta = root.resolve("pack.mcmeta");
        if (!Files.exists(meta)) {
            String json = "{\n  \"pack\": {\n    \"pack_format\": " + PACK_FORMAT + ",\n    \"min_format\": " + PACK_FORMAT
                    + ",\n    \"max_format\": " + PACK_FORMAT
                    + ",\n    \"description\": \"Your Texture Studio edits\"\n  }\n}\n";
            Files.writeString(meta, json, StandardCharsets.UTF_8);
        }
    }

    // ---------------------------------------------------------------- reading

    public record TexRef(Identifier id, String packId) {}

    /** All .png files under {@code prefix} (e.g. "textures" or "textures/item") in one pack, or in the active game. */
    public static List<TexRef> listTextures(String packId, String prefix) {
        Map<Identifier, TexRef> found = new TreeMap<>();
        if (ACTIVE.equals(packId)) {
            for (Map.Entry<Identifier, Resource> e : mc().getResourceManager()
                    .findResources(prefix, id -> id.getPath().endsWith(".png")).entrySet())
                found.put(e.getKey(), new TexRef(e.getKey(), e.getValue().getPackId()));
        } else {
            ResourcePackProfile profile = profile(packId);
            if (profile == null) return List.of();
            try (ResourcePack pack = profile.createResourcePack()) {
                for (String ns : pack.getNamespaces(ResourceType.CLIENT_RESOURCES))
                    pack.findResources(ResourceType.CLIENT_RESOURCES, ns, prefix, (id, sup) -> {
                        if (id.getPath().endsWith(".png")) found.put(id, new TexRef(id, packId));
                    });
            } catch (Exception e) {
                TextureStudioClient.LOG.error("Could not list textures of {}", packId, e);
            }
        }
        return new ArrayList<>(found.values());
    }

    public static Identifier mcmetaId(Identifier png) { return png.withPath(png.getPath() + ".mcmeta"); }

    /** A texture's png and optional mcmeta, read from one specific pack. */
    public record TexData(byte[] png, byte[] mcmeta) {}

    public static TexData read(String packId, Identifier id) throws IOException {
        if (ACTIVE.equals(packId)) {
            Optional<Resource> res = mc().getResourceManager().getResource(id);
            if (res.isEmpty()) throw new IOException("Texture not found: " + id);
            return readFrom(res.get().getPack(), id);
        }
        ResourcePackProfile profile = profile(packId);
        if (profile == null) throw new IOException("Pack not found: " + packId);
        try (ResourcePack pack = profile.createResourcePack()) {
            return readFrom(pack, id);
        }
    }

    public static TexData readFrom(ResourcePack pack, Identifier id) throws IOException {
        byte[] png = readBytes(pack.open(ResourceType.CLIENT_RESOURCES, id));
        if (png == null) throw new IOException("Texture not found in pack: " + id);
        return new TexData(png, readBytes(pack.open(ResourceType.CLIENT_RESOURCES, mcmetaId(id))));
    }

    private static byte[] readBytes(InputSupplier<InputStream> sup) throws IOException {
        if (sup == null) return null;
        try (InputStream in = sup.get()) {
            return in.readAllBytes();
        }
    }

    /** Every pack (enabled, lowest priority first) that contains this texture. */
    public static List<Resource> versionsOf(Identifier id) {
        return mc().getResourceManager().getAllResources(id);
    }

    // ---------------------------------------------------------------- writing

    /**
     * Folder to write into for a target pack. Zip packs are never rewritten (Minecraft keeps
     * them open, and Windows locks open files), so the first time a zip is used as a target it
     * is extracted once into "&lt;name&gt;_editable" which then replaces the zip in the pack list.
     */
    public static Target writableFolder(String id) throws IOException {
        if (EDITS_ID.equals(id)) {
            ensureEditsPack();
            return new Target(EDITS_ID, editsRoot(), false);
        }
        Path folder = folderOf(id);
        if (folder != null) return new Target(id, folder, false);
        Path zip = zipOf(id);
        if (zip == null) throw new IOException("Can't write into this pack: " + displayName(id).getString());

        String base = zip.getFileName().toString();
        if (base.toLowerCase().endsWith(".zip")) base = base.substring(0, base.length() - 4);
        Path dest = packsDir().resolve(base + EDITABLE_SUFFIX);
        boolean created = false;
        if (!Files.isDirectory(dest)) {
            extractZip(zip, dest);
            created = true;
        }
        String newId = "file/" + dest.getFileName();
        boolean wasEnabled = isEnabled(id);
        manager().scanPacks();
        if (wasEnabled) {
            List<String> ids = new ArrayList<>(manager().getEnabledIds());
            int i = ids.indexOf(id);
            ids.remove(newId);
            if (i >= 0) ids.set(ids.indexOf(id), newId); else ids.add(newId);
            manager().setEnabledProfiles(ids);
            mc().options.refreshResourcePacks(manager());
        }
        return new Target(newId, dest, created);
    }

    /** Where a write ended up. {@code createdCopy} is true when a zip was just turned into an editable folder. */
    public record Target(String id, Path root, boolean createdCopy) {}

    private static void extractZip(Path zip, Path dest) throws IOException {
        Path tmp = dest.resolveSibling(dest.getFileName() + ".tmp");
        deleteTree(tmp);
        Files.createDirectories(tmp);
        try (ZipInputStream in = new ZipInputStream(Files.newInputStream(zip))) {
            ZipEntry e;
            while ((e = in.getNextEntry()) != null) {
                String name = e.getName().replace('\\', '/');
                if (name.startsWith("__MACOSX/") || name.endsWith(".DS_Store")) continue;
                Path out = tmp.resolve(name).normalize();
                if (!out.startsWith(tmp)) continue; // ignore entries escaping the folder
                if (e.isDirectory()) {
                    Files.createDirectories(out);
                } else {
                    Files.createDirectories(out.getParent());
                    try (OutputStream os = Files.newOutputStream(out)) {
                        in.transferTo(os);
                    }
                }
            }
        }
        // Some zips wrap everything in one top folder; Minecraft needs pack.mcmeta at the root.
        if (!Files.exists(tmp.resolve("pack.mcmeta"))) {
            try (var list = Files.list(tmp)) {
                List<Path> kids = list.toList();
                if (kids.size() == 1 && Files.exists(kids.get(0).resolve("pack.mcmeta"))) {
                    Path inner = kids.get(0);
                    Files.move(inner, dest);
                    deleteTree(tmp);
                    return;
                }
            }
        }
        Files.move(tmp, dest);
    }

    private static void deleteTree(Path p) throws IOException {
        if (!Files.exists(p)) return;
        try (var walk = Files.walk(p)) {
            for (Path q : walk.sorted(java.util.Comparator.reverseOrder()).toList()) Files.delete(q);
        }
    }

    public static Path assetPath(Path root, Identifier id) {
        Path p = root.resolve("assets").resolve(id.getNamespace()).resolve(id.getPath()).normalize();
        if (!p.startsWith(root)) throw new IllegalArgumentException("Bad path: " + id);
        return p;
    }

    /** Writes a texture and keeps its animation file in sync (removing a stale one). */
    public static void writeTexture(Path root, Identifier id, byte[] png, byte[] mcmeta) throws IOException {
        Path file = assetPath(root, id);
        Files.createDirectories(file.getParent());
        Files.write(file, png);
        writeMcmeta(root, id, mcmeta);
    }

    public static void writeMcmeta(Path root, Identifier id, byte[] mcmeta) throws IOException {
        Path meta = assetPath(root, mcmetaId(id));
        if (mcmeta != null) Files.write(meta, mcmeta);
        else Files.deleteIfExists(meta);
    }

    /**
     * Makes saved changes visible: the edits pack is enabled on top of all other packs,
     * then resources reload. Returns a short status message.
     */
    public static String apply(String targetId) {
        ResourcePackManager m = manager();
        m.scanPacks();
        if (EDITS_ID.equals(targetId)) {
            List<String> ids = new ArrayList<>(m.getEnabledIds());
            boolean onTop = !ids.isEmpty() && ids.get(ids.size() - 1).equals(EDITS_ID);
            if (!onTop) {
                ids.remove(EDITS_ID);
                ids.add(EDITS_ID);
                m.setEnabledProfiles(ids);
                mc().options.refreshResourcePacks(m); // reloads because the list changed
                return "Saved. Texture Studio Edits enabled on top, reloading...";
            }
        } else if (!isEnabled(targetId)) {
            return "Saved. That pack is turned off, enable it to see the change.";
        }
        mc().reloadResources();
        return "Saved, reloading textures...";
    }

    public static Collection<String> enabledIds() { return manager().getEnabledIds(); }
}
