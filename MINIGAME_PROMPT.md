# Build Prompt: Friends Mini-Game Server

## Context
- **Server:** Hostinger KVM 1 VPS, 4 GB RAM, Ubuntu 26.04, IP `189.72.147.80`.
- **Already installed** (by `mc-setup.sh`): Paper (latest), running as the systemd service `minecraft`, user `mc`, folder `/home/mc/server`, plus Geyser and Floodgate for Bedrock players.
- **Access:** no direct SSH from the build agent. All changes are shipped as files in this GitHub repo (`mode1-yml/V1`) plus **one install command** the owner pastes into the Hostinger Web console.
- **Audience:** 4–10 friends, Java and Bedrock players. Only **one game runs at a time**, so this is a single server, not a network.
- **Memory budget:** 3 GB for the server. Use lightweight plugins and no proxy (BungeeCord or Velocity).

## Goal
One Paper server with:
- A **lobby** containing an NPC or portal for each game, plus a compass menu (`/play`) to join queues.
- **9 mini-games**.
- **Stats and leaderboards.**

## Build approach (Mix)
- Use **free, maintained plugins** where a good one exists for the current Paper version.
- Write **one custom plugin** (Java 21, Paper API, Gradle) named `PartyGames` for the games that have no good existing plugin, and for shared features: queues, the stats database, and leaderboards.
- Before choosing any third-party plugin, check that it supports the installed Paper version. If it doesn't, build that game inside `PartyGames` instead.

## Lobby
- **World:** a void lobby world with a built spawn island.
- **NPCs or portals:** one per game, showing a name and live player count (FancyNpcs or Citizens, plus DecentHolograms).
- **Compass:** right-click opens a GUI listing every game, its status (waiting / in game) and how many players are queued.
- **Leaderboards:** hologram leaderboards in the lobby, showing top wins per game and overall.
- **Lobby rules:** no hunger, no damage, no block breaking. Players return here after every game.

## Games
| # | Game | Source | Notes |
|---|------|--------|-------|
| 1 | **Murder Mystery** | Plugin (e.g. Plugily Projects Murder Mystery) | Roles: 1 murderer, 1 detective, rest innocents. Minimum 3 players. |
| 2 | **Hide and Seek** | Custom (or a maintained plugin) | Hiders get disguised as blocks (prop hunt style). 1 seeker, more seekers as hiders are found. 5-minute rounds. |
| 3 | **Among Us** | Custom | Crewmates complete tasks shown as simple in-game puzzles and buttons. 1–2 impostors with a kill cooldown, sabotage and vents. Emergency button and body reports open a meeting, where players vote with a GUI and chat. Win conditions: all tasks done, impostors ejected, or impostors reach parity with crewmates. |
| 4 | **Item / Block Race** | Custom | Every player gets the same random target item or block and races to obtain it. First to get it scores a point, then a new target is drawn. Played in a fresh survival world. Most points after X rounds or Y minutes wins. Skips are allowed, with a limit. |
| 5 | **Block Party** | Plugin (or custom) | Music plays, then a color is announced. All other floor colors vanish, and players who fall are out. Each round is faster. |
| 6 | **Minemillion** | Custom + Gemini | AI trivia scored by answer rarity. Two modes: **Classic** and **Creeper Party**. Rules below. |
| 7 | **Deathrun** | Custom (or a maintained plugin) | 1 trapper activates traps with buttons. Runners race through the course. |
| 8 | **Lucky Block Wars** | Custom (or a plugin with lucky blocks) | Players break lucky blocks on islands for random good or bad results, then fight. Last player alive wins. |
| 9 | **Trivia** | Custom + Gemini | Classic quiz with 4 choices (A/B/C/D) picked by clicking chat or a GUI. Faster correct answers earn more points. 10 questions per game. Topics: Minecraft, general knowledge, or mixed (players vote). |

## Minemillion rules
Based on the online game Mineillion, plus the owner's description:
1. **Prompts:** each round shows a category prompt, e.g. *"Name a Minecraft mob that can fly"* or *"Name a block you can find in the Nether."* Most prompts are Minecraft-themed, with some general ones.
2. **Answering:** every player types an answer in chat within a **time limit** (default 25 seconds, configurable). Players can't see each other's answers until the round ends.
3. **Scoring by rarity:** Gemini checks whether each answer is valid and rates how rare it is. Rarer answers earn more points:
   - Common: **3**
   - Uncommon: **5**
   - Rare: **7**
   - Legendary: **10**
   - Mythic: **14**
   - One in a Mineillion: **18**
4. **Repeats:** an answer already used for the current prompt doesn't count. If two players give the same answer in the same round, both get only half points.
5. **Hearts:** every player starts with **3 hearts**. A wrong, invalid or repeated answer, or no answer before the timer ends, costs **1 heart**.
6. **New prompt:** whenever **anyone loses a heart**, the prompt changes. As long as everyone answers validly, the same prompt continues, and each player needs a new answer.
7. **Elimination:** a player with 0 hearts is out but can keep watching.
8. **Winner:** the last player standing wins, with points as the tiebreaker. Also stop after a maximum number of rounds, in which case the highest score wins.
9. **Display:** a boss bar shows the timer, and a scoreboard shows hearts and points. At the end of each round, show every player's answer, its rarity tier and the points it earned.

### Minemillion mode 2: Creeper Party
A hot-potato version of Minemillion, inspired by the multiplayer "TNT Party" mode on Minerillion. Players vote on the mode in the pre-game lobby, choosing **Classic** or **Creeper Party**.
1. **Setup:** players stand in a circle on the quiz stage, and one category prompt is shown to everyone.
2. **The creeper:** a random player starts holding the **charged creeper**. It appears as a creeper head on their helmet slot and a hissing creeper riding above them, and they glow.
3. **Answering:** only the holder answers, by typing a valid answer to the prompt in chat.
   - **Valid answer:** the creeper passes to the next player, clockwise or to a random player (configurable). The holder earns rarity points as in Classic mode.
   - **Invalid or repeated answer:** the creeper stays with the holder, who can keep trying.
4. **Fuse:** a hidden random fuse of 20–45 seconds (configurable) runs across the whole prompt, not per turn. Hissing and particles get faster as it nears zero.
5. **Explosion:** when the fuse ends, the creeper explodes on whoever holds it. This is a visual explosion only, with no block damage and no death. That player **loses 1 heart**, then:
   - the prompt changes,
   - a new fuse starts,
   - and the player who exploded starts holding the next creeper.
6. **Winner:** players start with **3 hearts**. A player at 0 hearts is out and becomes a spectator. The last player standing wins, with points as the tiebreaker.
7. **Speed rule:** answers are validated in batches, so the pass must feel instant. A local cache of known valid answers and a first-pass fuzzy match accept common answers immediately. Gemini judges uncertain answers and assigns rarity, with a timeout of 3 seconds or less. If the timeout is hit, accept the answer as Common.
8. **Stats:** track Creeper Party separately, counting games, wins, explosions survived, and the rarest answer.

## AI integration (Gemini)
- Call the Gemini API from `PartyGames` with Java's HttpClient, using the current Flash model. The model name must be configurable.
- **API key:** stored only in `/home/mc/server/plugins/PartyGames/config.yml` on the VPS. Never put it in the repo or in chat. The install script asks for it, or the owner edits the file.
- **Requests:** ask for strict JSON responses. Validate them, and retry once if a response is malformed.
- **Trivia:** generate questions in batches and cache them. Avoid repeating a question within ~200 questions.
- **Minemillion:** one request generates a prompt. A second request judges all player answers for that round at once and returns valid or invalid, the rarity tier, and a short reason for each answer.
- **Fallback:** a built-in offline question bank (at least 100 trivia questions and 50 Minemillion prompts) for when the API fails or the key is missing.
- **Limits:** run all API calls asynchronously, never on the main server thread, and add rate limiting.

## Maps
- If a good **free map** exists whose license allows downloading and use, the install script downloads it. Record each map's source and license in `MAPS.md`.
- Otherwise, generate a **simple playable arena** in code or with a schematic, so every game works on day one:
  - Murder Mystery: a house or mansion
  - Hide and Seek: a village
  - Among Us: a spaceship-like base with rooms and vents
  - Block Party: a 32×32 floor
  - Deathrun: a linear course with about 10 traps
  - Lucky Block Wars: 8 islands
  - Minemillion and Trivia: a quiz stage with podiums
  - Item / Block Race: a fresh survival world each game
- Each game gets its own world, managed with Multiverse-Core. Arenas reset after every game.

## Stats and leaderboards
- **Database:** SQLite at `plugins/PartyGames/stats.db`.
- **Tracked per player, per game:** games played, wins, and a key stat (kills, points, items found).
- **Commands:** `/stats [player]` and `/leaderboard <game>`.
- **Display:** lobby holograms refresh every 60 seconds. Expose PlaceholderAPI placeholders.

## Admin
- `/pg admin` opens a GUI to start or stop games, force-start with fewer players, and reload the config.
- Every game reads its minimum and maximum players, timers and rewards from `config.yml`.

## Delivery
1. **Code:** the `PartyGames` source in `plugin/`. Build the jar with Gradle in CI or locally, and attach it to the repo (a release or the `dist/` folder).
2. **Install script:** `minigames-setup.sh`, installed with one `curl … | bash` command. It must be safe to re-run without breaking anything. It:
   - backs up the existing server
   - downloads the third-party plugins from their official sources
   - installs PartyGames
   - downloads or builds the maps
   - asks for the Gemini key
   - restarts the `minecraft` service
3. **Owner guide:** `MINIGAMES.md`, a short guide for a phone user covering how to start games, set the key, add maps, and fix common problems.
4. **Testing:** test locally on Paper before shipping. Report honestly what was and wasn't tested.
