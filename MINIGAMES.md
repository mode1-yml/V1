# PartyGames: Mini-game Server Guide

## Install or update (one command)
Open the **Web console** on Hostinger and paste:
```bash
curl -fsSL https://raw.githubusercontent.com/mode1-yml/V1/ccr-8bbc518c-91kh9t/minigames-setup.sh | bash
```
The script does the following:
- Backs up your server.
- Installs Java 25.
- Updates Paper, Geyser and Floodgate.
- Installs PartyGames.
- Asks for your Gemini key. You can press Enter to skip it.
- Restarts the server.

You can run it again at any time to update. It keeps your 3 newest backups.

**Make yourself admin:** `/home/mc/op.sh YourJavaName`

## Playing
- Everyone spawns in the **lobby**: a floating island with one villager per game.
- To join a game, **click a villager** or **right-click the compass**.
- A game starts automatically, after a 10-second countdown, once enough players are in its queue. Only one game runs at a time.
- The leaderboard in the middle of the lobby shows total wins. Each villager shows the champion of its game.

| Game | Players | How it works |
|---|---|---|
| Murder Mystery | 3+ | One secret murderer gets a knife after 10s, and one detective has a bow. Innocents who collect 10 gold get a one-shot bow. |
| Hide and Seek | 2+ | Hiders turn into blocks. Right-click a block with an empty hand to copy it, and stand still for 3s to go solid. Seekers need 3 hits to catch a hider. |
| Among Us | 4+ | Crewmates do task puzzles at the labelled blocks. Impostors punch to kill and sneak on iron trapdoors to vent. Right-click a body or the red button for a meeting. Living players can only chat in meetings. |
| Item Race | 1+ | Played in a fresh survival world. Everyone hunts the same target item, and the first to get it scores. Type `skip` in chat to vote-skip a target. |
| Block Party | 1+ | Stand on the color that's called before the floor disappears. |
| Minemillion | 1+ | Vote for **Classic** or **Creeper Party**. Name things that fit the prompt; rarer answers score more. |
| Deathrun | 2+ | The trapper presses buttons to fire traps, and runners race to the gold finish. |
| Lucky Block Wars | 2+ | Break the sponges (lucky blocks) for loot or trouble, then fight. The last player alive wins. |
| Trivia | 1+ | AI questions. Answer by typing a/b/c/d or right-clicking a wool block. Faster correct answers score more. |

Bedrock players can play everything. Answers are typed in chat or picked with hotbar items, never clickable chat.

### Minemillion scoring
Common 3 · Uncommon 5 · Rare 7 · Legendary 10 · Mythic 14 · One in a Mineillion 18

- **Classic:** everyone answers each round. A missing, wrong or repeated answer costs a ❤, and the prompt changes. If two players give the same answer, each gets half points.
- **Creeper Party:** only the player holding the charged creeper answers. A valid answer passes the creeper on. When the hidden fuse (20–45s) runs out, the holder loses a ❤ and a new prompt starts.
- The last player standing wins. Solo players need 50 points to win.

## Bedrock players (phone, Xbox, PlayStation, Switch)
- Add a server with your VPS IP and port **19132**.
- Bedrock players don't need a Java account. Floodgate handles their login, and their names start with a `.`.
- They can play every game. A few things look different on Bedrock:
  - Floating holograms may not show. The villagers have name tags instead, and every quiz question is also posted in chat.
  - In Hide and Seek, Bedrock seekers only see a hider's block once the hider has gone solid (stood still for 3s).
  - Custom item icons are Java-only. Bedrock players see the normal vanilla items, but they still get the lucky block texture.
- If Bedrock players can't connect, open the Hostinger panel, go to **VPS → Security → Firewall**, and allow **UDP 19132**.

## Older Java versions (ViaVersion)
The installer adds **ViaVersion**, **ViaBackwards** and **ViaRewind**, so Java players on older versions can join (roughly 1.8 and up).
- **Best experience: 1.20.5 or newer.** Older clients can play, but some things may not show for them:
  - floating text and block disguises (pre-1.19.4)
  - custom item icons (pre-1.21.4)
  - the resource pack prompt
- If an old version can't connect right after a brand-new Minecraft release, Via may not support that release yet. Run the installer again in a few days to update it.

## Performance
- **Memory:** Java runs with *Aikar's flags*, the standard memory tuning for Minecraft servers, with 3 GB for the server.
- **Server settings:** view distance 8, simulation distance 6, faster chunk saving.
- **spark profiler:** if the server lags, type `/spark profiler start`, wait a minute, then type `/spark profiler stop`. Send me the link it prints.

## Resource pack
- **Java:** players are asked to download the pack when they join. They get custom icons for the game items (answer coins, knife, task tablet, ballot, game menu and more) and a **lucky block** texture on sponges.
- **Bedrock:** players get the lucky block texture through Geyser.
- Files: `dist/PartyGames-pack.zip` and `dist/PartyGames-bedrock.mcpack`. They're generated by `resourcepack/generate.py`; all the pixel art is original.

## AI (Google Gemini)
- Get a free key at https://aistudio.google.com/apikey.
- In game, type `/pg setkey <key>` as admin, then `/pg aitest` to check it works.
- **Without a key**, the games use built-in questions: 100 trivia questions and 31 Minemillion prompts. In Minemillion, any answer that isn't on the built-in list counts as wrong.
- **With a key**, the AI writes every prompt along with a full answer list, and judges unusual answers. If the AI is too slow to judge an answer (3s in Creeper Party, 8s in Classic), the answer counts as Common.

## Admin commands
| Command | What it does |
|---|---|
| `/pg start <game>` | Start now with whoever is in that queue (you join automatically). |
| `/pg stop` | End the running game. |
| `/pg setkey <key>` / `/pg aitest` | Set and test the Gemini key. |
| `/pg rebuild` | Rebuild all arenas the next time each game starts. |
| `/pg reload` | Reload `config.yml`. |
| `/pg stats [player]`, `/pg top [game]` | Show stats and leaderboards (anyone can use these). |

Game IDs: `murder hideseek amongus itemrace blockparty minemillion deathrun luckywars trivia`

## Settings
All settings are in `/home/mc/server/plugins/PartyGames/config.yml`, including minimum and maximum players, timers, kill cooldown and hearts. After editing it, use `/pg reload`.

## Files
- Stats: `plugins/PartyGames/stats.yml`
- Arena build records: `plugins/PartyGames/arenas.yml`
- Arena worlds: `pg_lobby`, `pg_quiz`, `pg_murder`, `pg_hideseek`, `pg_amongus`, `pg_blockparty`, `pg_deathrun` and `pg_luckywars`. They're built automatically the first time each game is played. `pg_race` is created fresh for every Item Race and deleted afterwards.

## Problems?
- **Live log:** `journalctl -u minecraft -f` (Ctrl+C to exit).
- **Restart:** `systemctl restart minecraft`
- **Restore a backup:**
  ```bash
  systemctl stop minecraft
  cd /home/mc
  tar -xzf backup-XXXX.tar.gz
  systemctl start minecraft
  ```
- **Something broken in a game?** Send a screenshot of the log.
