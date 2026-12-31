<div align="center">

<img src="assets/banner-v3.svg" alt="Bot Beater for Chess.com" width="100%">

<br>

**A Stockfish 19 assistant for Chess.com that plays like a person.**
Runs entirely on your computer. No servers, no accounts, no telemetry.

[![Latest release](https://shieldcn.dev/github/release/salo-yek/bot-beater.svg?variant=secondary&mode=dark&radius=999)](https://github.com/salo-yek/bot-beater/releases/latest)
[![Chrome 116+](https://shieldcn.dev/badge/Chrome-116%2B-27272a.svg?variant=secondary&mode=dark&radius=999&logo=googlechrome)](https://github.com/salo-yek/bot-beater/releases/latest)
[![License GPL-3.0](https://shieldcn.dev/badge/License-GPL--3.0-27272a.svg?variant=secondary&mode=dark&radius=999)](LICENSE-GPL-3.0.txt)

[![Download](assets/nav-download.svg)](#-download) [![Install](assets/nav-install.svg)](#-install) [![Features](assets/nav-features.svg)](#-features) [![How it works](assets/nav-how-it-works.svg)](#-how-it-works) [![FAQ](assets/nav-faq.svg)](#-faq) [![Disclaimer](assets/nav-disclaimer.svg)](#-educational-use--fair-play)

</div>

> [!IMPORTANT]
> **For educational purposes only.** This is a browser-extension project made to
> learn about chess engines, browser extensions and human-like input simulation.
> Using engine assistance in games against other people on Chess.com counts as
> cheating under Chess.com's Fair Play Policy and can get your account restricted
> or closed. You are responsible for how you use it.

---

## ✨ What is Bot Beater?

Bot Beater is a Manifest V3 Chrome extension that runs **Stockfish 19 (WASM)** locally
and can play moves for you on Chess.com — in **bot games**, **live and daily games**,
and on the **analysis board**.

It was built to not *look* like a bot:

<div align="center">
<img src="assets/screenshot.png" alt="Bot Beater playing on the Chess.com analysis board: engine arrow on the board and the control panel with strength slider" width="720">
<br>
<sub><i>The extension on a Chess.com board: the engine's move as an arrow, the control panel, strength slider and planned think time.</i></sub>
</div>

<br>

| | |
| --- | --- |
| ♟️ **Real Stockfish 19** | The full engine, compiled to WebAssembly, bundled in the extension. Runs on your CPU. |
| 🎯 **Playing strength** | An Elo slider from **600 to 3200** — from "drops a pawn every few moves" to full engine strength. |
| ⏱️ **Human-like timing** | Clock-aware "thinking": opening theory is fast, busy middlegames and endgames take longer, random pauses and the occasional long think. |
| 🖱️ **Human-like mouse** | The cursor glides to the piece along a curved path, hesitates, presses, makes tiny movements while holding, then clicks the target square. |
| 🧠 **Knows the position** | Replays the full move list so the engine understands repetition, castling and promotion. |
| 🏠 **Runs locally** | Stockfish runs in your browser; nothing is sent anywhere. No analytics, no accounts, no backend. |
| 🎨 **Clean panel** | Small floating panel in the page, draggable and collapsible, with score, best move and planned think time. |

---

## 📥 Download

Grab the latest packaged build from the **[Releases page](https://github.com/salo-yek/bot-beater/releases/latest)**:

| File | What it is |
| --- | --- |
| `bot-beater-v2.0.0.zip` | The full extension, ready to unzip and load in Chrome. |

Or clone the repository directly:

```bash
git clone https://github.com/salo-yek/bot-beater.git
```

---

## 🚀 Install

1. **Download** the zip from the [latest release](https://github.com/salo-yek/bot-beater/releases/latest) and **unzip** it somewhere you will keep it (Chrome loads it from that folder every time).
2. Open `chrome://extensions` in Chrome.
3. Turn on **Developer mode** (top-right corner).
4. Click **Load unpacked** and select the unzipped `bot-beater` folder.
5. Open or reload [chess.com](https://www.chess.com).

> [!NOTE]
> Requires Chrome **116 or newer** (or any Chromium browser with MV3 offscreen-document
> support, such as Edge, Brave or Arc). The rest of the setup happens on its own.

---

## 🎮 Use

Open any game on Chess.com and the **Bot Beater** panel appears in the bottom-left
corner of the page.

<div align="center">
<img src="assets/panel.png" alt="The Bot Beater panel: auto-play, speed, show best move, human timing, clock/fixed, strength slider, score and status" width="230">
</div>

| Control | What it does |
| --- | --- |
| **Start auto-play** | Makes your moves for you. In bot games, press *Play* or *Continue* on Chess.com first. |
| **Fast / Strong / Max** | Engine time cap per move — 0.25 s, 1 s or 3 s. |
| **Show best move** | Draws the engine's move as an arrow on the board (works with or without auto-play). |
| **Human timing** | Clock-aware think time + human-like mouse movement. Turn it off for instant, deterministic moves. |
| **Clock / Fixed** | **Clock** (default) plans think time from your remaining clock; **Fixed** uses only the Speed setting. |
| **Strength** | Elo slider, **600–3200**. See [Playing strength](#-playing-strength-elo-slider). |
| **Score / best move** | Engine evaluation from your side, in pawns, and the move that will be played (`?` = deliberately weakened move). |

*Drag the panel by its title to move it around; fold it with the **–** button.*

### Strength (Elo slider)

| Elo | Behaviour |
| --- | --- |
| **3190 – 3200** | Full Stockfish strength. |
| **1320 – 3190** | Stockfish's own strength limiter (`UCI_LimitStrength` + `UCI_Elo`). |
| **Below 1320** | The engine searches the top 4 lines and, with a chance that grows as you lower the rating (`(1320 − Elo) / 1400`), plays the 2nd/3rd/4th best move instead of the best. It misses tactics and gives away pawns like a weaker human, not like a slow engine. |

### Human timing

When **Human timing** is on, the extension does not play on a metronome:

- **Clock-aware** — bullet, blitz, rapid and daily have different time budgets. Moves never exceed 40% of your remaining time, and low-time play speeds up so it never flags.
- **Position-aware** — quiet opening moves are fast, middlegames normal, bare endgames slower; checks, multiple captures and promotions get a small bump.
- **Human-shaped** — each move gets a random factor with a heavy tail (the occasional long think), some games are played faster or slower than others, and there is a short pause after deciding.
- **Engine time follows the plan** — a quick planned move gets a quick search, so it never sits in *Thinking…* for seconds after you already decided to move.

The panel shows the planned think time, e.g. `~2.4s`.

### Pointer input

Moves go through **real mouse events** on the board, not the board's internal API (which on live games can desync your screen from the server):

1. The cursor rests off the board and **glides** to the piece along a curved path — quick start, slow end, slight tremor, an overshoot and a small correction.
2. It settles, sometimes hesitates, and **presses**.
3. The button is held for 55–140 ms while making tiny movements.
4. It releases, pauses, then travels to the target square the same way and clicks it.
5. Promotions wait for Chess.com's piece picker and click the chosen piece.

If clicking fails, the bridge tries a **humanised drag** (lift, wiggle, arc, pause, adjust over the square, release), and only then the board API as a last resort.

---

## 🧩 How it works

```text
chess.com page (MAIN world)          extension content script            hidden extension page
┌─────────────────────────┐          ┌───────────────────────┐          ┌────────────────────┐
│ page-bridge.js          │  state   │ content.js            │  search  │ offscreen.js       │
│ • reads FEN, clock,     │ ───────► │ • panel + arrow       │ ───────► │ • Stockfish 19 WASM│
│   whose turn, history   │          │ • clock / Elo logic   │ ◄─────── │ • strength limiter │
│ • humanised clicks/drag │ ◄─────── │ • decides when to play│ bestmove │ • Move-by-move RPC │
└─────────────────────────┘  bb:move └───────────────────────┘          └────────────────────┘
```

- **`page-bridge.js`** runs in the page's own JavaScript world so it can read the `wc-chess-board` element (`getFEN`, `getLegalMoves`, `getHistorySANs`, `timeControl`, clocks). It reports the position to the content script and performs the mouse input.
- **`content.js`** draws the panel and arrow, tracks the game with `chess.js`, plans think time, and decides when to play.
- **`offscreen.js`** hosts one Stockfish worker shared by all open Chess.com tabs (offscreen document, `WORKERS` reason). It applies the Elo limiter and the weakened-move logic.
- **`engine/`** is Stockfish 19.0.2 lite (`stockfish.js` by nmrugg), multi- and single-threaded WASM builds.
- **`lib/chess.js`** is chess.js 1.4.0 (BSD-2-Clause).

### Permissions

| Permission | Why |
| --- | --- |
| `host_permissions: https://www.chess.com/*` | The only site the content scripts run on. |
| `storage` | Remembers your panel settings (strength, speed, arrow, human timing, panel position). |
| `offscreen` | Runs the Stockfish worker in a hidden page. |
| `scripting` | Re-injects the scripts when Chess.com navigates without a full reload. |

The engine runs locally in WebAssembly. No remote code, no analytics, nothing is sent anywhere; the only network traffic is the Chess.com page itself loading.

### Project layout

```text
bot-beater/
├── manifest.json       # MV3 manifest
├── background.js       # service worker: engine host + SPA re-injection
├── page-bridge.js      # page-world reader + humanised pointer input
├── content.js          # panel, arrow, timing, Elo planning
├── offscreen.html/js   # hidden engine host (Stockfish)
├── engine/             # Stockfish 19.0.2 lite WASM builds
├── lib/                # chess.js 1.4.0
├── icons/              # extension icons
├── assets/             # README banner and screenshots
└── LICENSE-GPL-3.0.txt
```

---

## 🩺 If it stops moving

Chess.com can change its board at any time. The extension tries three ways of moving
in `page-bridge.js` (`moveWithClicks`, `moveWithDrag`, `moveWithApi`). Moves that fall
back to the board API make it stick with the API for the rest of that game. If all
three fail for the same position eight times, it stops trying and says so in the
panel; the arrow may still show you what to play.

Open the console on a Chess.com tab and filter by `[bb]` to see bridge errors.

---

## ❓ FAQ

<details>
<summary><b>Does it work against real players?</b></summary>

Yes — on live and daily games it moves by clicking the board like a person, so the
move goes through Chess.com's own input pipeline and your opponent sees it.
</details>

<details>
<summary><b>Is it detectable?</b></summary>

Nothing on a web page can hide how strong the moves are; Chess.com's fair-play
analysis is server-side. What this extension does is make the *input* look human:
curved mouse paths, overshoots, randomized think times and pauses, and no direct
board-API calls on live games. It cannot guarantee anything about detection.
</details>

<details>
<summary><b>Why does a low Elo sometimes show a different move than Stockfish's best?</b></summary>

That is the point of the slider. Below 1320 Elo the extension deliberately picks a
runner-up move some of the time. The `?` next to the move means "this is a weakened
choice, not the engine's top line".
</details>

<details>
<summary><b>Does it collect any data?</b></summary>

No. The extension makes no requests of its own — the only network traffic is the
Chess.com page itself. The engine runs locally in WebAssembly.
</details>

<details>
<summary><b>Can I use it in Firefox?</b></summary>

The code is Chrome MV3 (offscreen documents, `world: "MAIN"` content scripts).
Firefox 128+ has most of what is needed, but it has not been tested there — PRs welcome.
</details>

---

## ⚖️ Educational use & fair play

Bot Beater is published **for educational purposes only** — as a study of chess
engines, browser extension architecture and human-like input simulation.

- Against **Chess.com bots**, engine use is explicitly allowed by Chess.com's Fair Play Policy.
- In **games against other people**, using an engine is considered cheating by Chess.com. Accounts can be restricted or closed for it.
- The authors provide no guarantee of any particular outcome, and you take full responsibility for how you use it.

---

## 📄 License

- **Bot Beater** — GPL-3.0, because it bundles Stockfish (see [`LICENSE-GPL-3.0.txt`](LICENSE-GPL-3.0.txt)).
- **Stockfish 19** — GPL-3.0, source: [nmrugg/stockfish.js](https://github.com/nmrugg/stockfish.js) (version 19.0.2).
- **chess.js 1.4.0** — BSD-2-Clause, see [`lib/chess.js.LICENSE.txt`](lib/chess.js.LICENSE.txt).

<div align="center">
<sub>Built with ♟️ for learning. Use responsibly.</sub>
</div>
