# Texture Studio

A client-side Fabric mod for Minecraft **1.21.11**: search an item, see its texture from every
resource pack you have side by side, use the one you like, or draw your own, right in game.

## Install

1. Install [Fabric Loader](https://fabricmc.net/use/) for Minecraft 1.21.11.
2. Put **Fabric API** (for 1.21.11) and `texture-studio-1.0.0+mc1.21.11.jar` in your `mods` folder.

## How to use

1. Press **K** in game (the item in your hand is picked for you), or open
   Options > Resource Packs > **Texture Studio** from the main menu.
2. Type in the search box (for example `apple` or `sword`) and click an item.
3. On the right you see that item from **every pack you have installed** (turned on or off) and
   the default Minecraft one. Animated ones move. A green tick marks the one in use now.
   Some items have more than one texture file. They get tabs: **Icon** is the picture in your
   inventory, **Placed** / **In hand** is what you see in the world (End Crystal, Trident, Shield,
   Chests, Conduit, Bell). Change the placed crystal on the **Placed** tab.
4. Click a picture, then:
   - **Use this one**: puts it in your game straight away (double-click a picture does the same).
   - **Edit**: opens the drawing screen with that picture.
   - **Reset**: back to how your packs had it.

   A picture whose shape doesn't fit (for example a placed-crystal picture on the crystal icon)
   can't be used there. If one was saved into the wrong file earlier, it shows up on the right
   tab marked "(icon file)", and **Use it** moves it to the right place.

Your choices and drawings are saved in a pack called **Texture Studio Edits** in your
`resourcepacks` folder. It sits on top of your other packs and your own packs are never changed,
so you can share or zip it like any pack.

## Drawing

- **Draw**, **Erase**, **Fill**, **Pick colour** (take a colour from the picture).
- Right-click always erases. Mouse wheel zooms, middle mouse moves the picture.
- **Undo** / **Redo** (Ctrl+Z / Ctrl+Y).
- Colours: the colour square and rainbow bar, the colours already in the texture, or basic colours.
- Animated textures: **All frames** (default) draws on every frame at once; switch to
  **One frame** and use **<** **>** to draw frame by frame.
- **Save** puts it in the game; **Cancel** leaves without saving.

## Extras

- **All textures...**: every texture (GUI, particles, blocks, mobs...), not only items.
- **Copy to a pack...**: tick many textures in one pack and copy them into another pack.
  Zip packs are never rewritten: the first copy into a zip makes an editable folder copy
  (`<name>_editable`) that takes the zip's place in your pack list.

## Build from source

Requires JDK 21: `./gradlew build`, the jar is in `build/libs/`.
