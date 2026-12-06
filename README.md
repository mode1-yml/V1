# Mini Mayhem

A multiplayer party-game website with 18 real-time minigames. Players pick a username and a profile picture (upload their own or choose one of 47 ready-made ones), open a room and share the invite link. Everyone plays live in the browser, on phones or laptops, with built-in voice chat.

The landing page is an animated 3D scroll site (Three.js, GSAP ScrollTrigger and Lenis). It lists every game with a description and a "how to play" drawer, and shows diagrams of the Chess Royale boards.

## Games

| # | Game | Players | Type |
|---|------|---------|------|
| 1 | **Chess Royale**: free-for-all chess on new boards: classic 8×8 (2), cross board (3–4), 20×14 arena (5–6), 20×20 grand arena (7–8) | 2–8 | Strategy |
| 2 | **Find the Imposter**: one-word clues; the imposter doesn't know the word | 3–12 | Deduction |
| 3 | **Imposter Sketch**: drawing version: one stroke each on a shared canvas | 3–10 | Drawing |
| 4 | **Color Rush**: match colour or number, Skip/Reverse/+2/Wild, shout RUSH | 2–10 | Cards |
| 5 | **Telephone Sketch**: write → draw → guess → draw… then reveal the chains | 3–12 | Drawing |
| 6 | **Sketch Race**: pick an easy / medium / hard word, draw it, everyone races to guess. Fill bucket, eraser, hints, podium. AI words from Gemini | 2–12 | Drawing |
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

### Settings (environment variables)

| Variable | What it does |
|---|---|
| `PORT` | Port to listen on (default 3000) |
| `GEMINI_API_KEY` | Turns on AI words for Sketch Race. Gemini writes fresh easy / medium / hard words for the chosen theme. Without it, the built-in word lists are used |
| `GEMINI_MODEL` | Gemini model to use (default `gemini-flash-latest`) |
| `TURN_URL`, `TURN_USER`, `TURN_PASS` | Optional TURN relay for voice chat, for players behind strict networks (some offices and mobile carriers). STUN alone works for most home networks |

Keep the Gemini key on the server only, for example in your hosting provider's secret settings. Never put it in the code.

## Rooms, voice and profiles

- **Invite links**: creating a room copies its link (`http://host/play/ABCD`). The lobby has Copy and Share buttons.
- **Open rooms**: public rooms are listed on the play page and in "Live rooms" on the home page, so anyone can join in one click. The host can make a room private (link or code only).
- **Voice chat** in every room: peer-to-peer WebRTC audio. Join voice, then Mute (M), Deafen (D, stops you hearing others and mutes you) or leave. A player's picture lights up while they talk. The host can mute anyone.
- **Profile pictures**: upload and crop your own, or pick one of the ready-made pictures in `web/public/avatars/`.
- **Icons** are hand-drawn SVGs in `shared/icons.js` (no emoji).

## Put it on a VPS (Ubuntu / Debian)

```bash
sudo git clone -b claude/multiplayer-minigame-website-n1dgkj https://github.com/mode1-yml/V1.git /opt/minimayhem
cd /opt/minimayhem
sudo bash deploy/install-on-server.sh your-domain.com
```

The script installs Node.js and nginx if needed, builds the site, runs the game server as a service that restarts by itself, sets up nginx (WebSockets included) and gets a free HTTPS certificate. Voice chat needs HTTPS, so use a domain that points at the VPS. Without a domain (`sudo bash deploy/install-on-server.sh`) everything except voice works on `http://YOUR_IP`.

- Update: `cd /opt/minimayhem && sudo git pull && sudo bash deploy/install-on-server.sh your-domain.com`
- Settings and keys: `sudo nano /etc/minimayhem.env`, then `sudo systemctl restart minimayhem`
- Logs: `sudo journalctl -u minimayhem -f`

## How it's built

```
server/
  index.js          Express + Socket.io, serves dist/, rewrites /play/ABCD
  rooms.js          rooms, hosts, chat, scores, reconnects, voice signalling, per-player views
  words.js          Sketch Race words: built-in lists + Gemini
  avatars.js        uploaded profile pictures
  games/*.js        one engine per game: setup / action / view / onLeave
shared/games-meta.js  names, descriptions, how-to-play for every game
shared/icons.js       hand-drawn SVG icons for games and the interface
web/
  index.html        landing page (immersive 3D scroll site)
  play.html         the game app (profile, lobby, rooms, games)
  src/modules/      landing page modules (hero, loader, kinetic type, games list…)
  src/play/         play app shell, voice chat, profile pictures, one renderer per game, drawing pad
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
