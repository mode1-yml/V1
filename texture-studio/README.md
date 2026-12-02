# Texture Studio

A client-side Fabric mod for Minecraft **1.21.11** that lets you edit textures in-game, from the
game itself or from any resource pack, and copy textures from one pack to another.

## Install

1. Install [Fabric Loader](https://fabricmc.net/use/) for Minecraft 1.21.11.
2. Put **Fabric API** (for 1.21.11) and `texture-studio-1.0.0+mc1.21.11.jar` in your `mods` folder.

## Open it

- In a world: press **K** (rebind it in Options > Controls > Key Binds > Texture Studio).
- From the main menu: Options > Resource Packs > **Texture Studio** button (top left).

## Browse & edit

- **From:** picks where textures come from. "Active game textures" is what you see in game right
  now (the column on the right shows which pack each one comes from), or pick any single pack,
  even one that's turned off.
- **Show:** filters by Items, Blocks, Entities, GUI, Particles, Other or All. Type to search.
- Click a texture to preview it, double-click (or **Edit**) to open the editor.
- **Edit held item** jumps straight to the item in your main hand.

### Editor

| Action | How |
| --- | --- |
| Draw | Left mouse with **Pencil** (B) |
| Erase | Right mouse, or **Eraser** (E) |
| Fill an area | **Fill** (G) |
| Pick a colour from the texture | **Picker** (I), or Alt + click |
| Zoom / move | Mouse wheel / middle-mouse drag, **0** resets |
| Undo / redo | Ctrl+Z / Ctrl+Y (or Ctrl+Shift+Z) |
| Save | Ctrl+S or **Save** |
| Animated textures | **< Frame / Frame >** (or arrow keys); **Copy prev** copies the previous frame |
| Symmetric drawing | **Mirror** (M) |
| Whole-texture tools | Flip H/V, Rotate, Hue -/+, Darker/Lighter, Clear (current frame) |

Colours: drag in the square (saturation/brightness), the rainbow bar (hue) and the checkered bar
(transparency), or type a hex code like `#FFAA00` or `#80FFAA00` (with alpha). "Recent" keeps
the colours you used; "In texture" lists the colours already in the texture.

**From:** (top right) switches between every enabled pack that has this texture, so you can
start from another pack's version.

### Where saves go

**Save to:** picks the target:

- **Texture Studio Edits** (default): a folder pack the mod creates in your `resourcepacks`
  folder and keeps on top of your other packs. Your original packs are never touched, and you
  can share or zip this folder like any other pack.
- **A folder pack**: written straight into that pack.
- **A zip pack**: Minecraft keeps zips open (and Windows locks open files), so the mod never
  rewrites a zip. The first save extracts it once into `<name>_editable/`, which takes the zip's
  place in your pack list; all later saves go there. The original zip stays as a backup.

Textures reload automatically after saving.

## Copy textures between packs

1. **From:** any pack (including the default Minecraft textures).
2. **To:** the edits pack or any pack in your resourcepacks folder (zips work as above).
3. Tick textures (Items are shown by default; the category button switches), or use **All** /
   **x** to tick or untick everything shown.
4. **Copy**: the png and its animation file (`.png.mcmeta`) are copied. If the source texture
   isn't animated, a stale animation file in the target is removed so it doesn't break.

## Build from source

Requires JDK 21.

```
./gradlew build
```

The jar is in `build/libs/`.
