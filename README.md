# Mini Mayhem

A multiplayer party-game website with 18 real-time minigames. Players pick a username, an icon and a colour, open a room and share a 4-letter code (or invite link). Everyone plays live in the browser, on phones or laptops.

The landing page is an animated 3D scroll site (Three.js, GSAP ScrollTrigger and Lenis). It lists every game with a description and a "how to play" drawer, and shows diagrams of the Chess Royale boards.

## Games

| # | Game | Players | Type |
|---|------|---------|------|
| 1 | **Chess Royale**: free-for-all chess on new boards: classic 8×8 (2), cross board (3–4), 20×14 arena (5–6), 20×20 grand arena (7–8) | 2–8 | Strategy |
| 2 | **Find the Imposter**: one-word clues; the imposter doesn't know the word | 3–12 | Deduction |
| 3 | **Imposter Sketch**: drawing version: one stroke each on a shared canvas | 3–10 | Drawing |
| 4 | **Color Rush**: match colour or number, Skip/Reverse/+2/Wild, shout RUSH | 2–10 | Cards |
| 5 | **Telephone Sketch**: write → draw → guess → draw… then reveal the chains | 3–12 | Drawing |
| 6 | **Sketch Race**: one player draws, everyone else guesses in chat | 2–12 | Drawing |
| 7 | **Liar's Dice**: hidden dice, rising bids, call LIAR | 2–8 | Dice |
| 8 | **Bluff**: play cards face down, lie, call bluffs | 3–8 | Cards |
| 9 | **Boom Deck**: don't draw the bomb; defuse, skip, attack, peek, steal | 2–8 | Cards |
| 10 | **Two Truths & a Lie** | 3–12 | Party |
| 11 | **Odd Question Out**: one player secretly got a different question | 3–12 | Deduction |
| 12 | **Mind Meld**: score by matching the most common answer | 3–16 | Party |
| 13 | **Word Chain**: next word starts with the last letter, against the clock | 2–12 | Words |
| 14 | **Line Up Four**: four in a row for up to 6 players | 2–6 | Strategy |
| 15 | **Dots & Boxes** | 2–8 | Strategy |
| 16 | **Reaction Duel**: wait for green, click first | 2–16 | Reflex |
| 17 | **Type Race**: race the same passage with live progress bars | 1–16 | Reflex |
| 18 | **Village Night**: wolves, seer, doctor and villagers; night kills, day votes | 5–16 | Deduction |

Full descriptions and rules live in `shared/games-meta.js`. The landing page, the lobby and the in-game "How to play" button all read from that file.

## Run it

```bash
npm install
npm run build     # builds the website into dist/
npm start         # http://localhost:3000
```

For development with hot reload: `npm run dev` (one process runs Express, Socket.io and Vite middleware).

`PORT` sets the port. Invite links look like `http://host/play/ABCD`.

## How it's built

```
server/
  index.js          Express + Socket.io, serves dist/, rewrites /play/ABCD
  rooms.js          rooms, hosts, chat, scores, reconnects, per-player views
  games/*.js        one engine per game: setup / action / view / onLeave
shared/games-meta.js  names, descriptions, how-to-play for every game
web/
  index.html        landing page (immersive 3D scroll site)
  play.html         the game app (profile, lobby, rooms, games)
  src/modules/      landing page modules (hero, loader, kinetic type, games list…)
  src/play/         play app shell + one renderer per game + drawing pad
test/games.test.js  plays every game to completion with random bots
```

- **The server is authoritative.** Clients send actions. The server validates them and sends each player a personal view, so hidden information like hands, roles, dice and secret words never reaches other players' browsers.
- **Identity** is a random id kept in `localStorage`. Refreshing or reconnecting puts you back in your room and seat.
- **Scores** add up across games within a room. The host can reset them.
- The host can switch games, change settings, end games and remove players. If the host leaves, the host role passes to another player.

## Tests

```bash
npm test                    # all games
node test/games.test.js chess colorrush   # just some
```

Each game is played many times at several table sizes by random bots. The test fails on programming errors or on games that never finish.
