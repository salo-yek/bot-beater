// Decides when to think and when to move, and draws the panel and the arrow.

(() => {
  if (window.__botBeater) return;
  window.__botBeater = true;

  // Pages that can hold a game we should play. Checked in the page bridge too;
  // here it only decides whether the panel is worth showing.
  const GAME_PAGE = /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(?:game(?:\/(?:live|daily|\d+))?|play\/(?:computer|online)|analysis|practice|puzzles)(?:\/|$)/i;
  const SPEEDS = { fast: 250, strong: 1000, max: 3000 }; // ms of engine time per move
  const onGamePage = () => GAME_PAGE.test(location.pathname);

  // humanize: realistic timing + human-like pointer movement.
  // think: "auto" uses the clock, "fixed" uses Speed only.
  // elo: playing strength (600..3200, 3200 = full strength).
  const ELO_MIN = 600, ELO_MAX = 3200;
  const settings = { auto: false, arrow: true, speed: "fast", humanize: true, think: "auto", elo: ELO_MAX, x: null, y: null, folded: false };
  const save = () => chrome.storage.local.set({ settings }).catch(() => {});

  // ---------- Panel ----------

  const host = document.createElement("div");
  const root = host.attachShadow({ mode: "open" });
  root.innerHTML = `
    <style>
      :host { all: initial; }
      * { box-sizing: border-box; }
      [hidden] { display: none !important; }
      #arrow { position: fixed; pointer-events: none; z-index: 2147483000; }
      #panel {
        position: fixed; left: 16px; bottom: 16px; width: 216px; z-index: 2147483001;
        background: #262421; color: #f1f0ee; border: 1px solid #45423d; border-radius: 8px;
        font: 13px/1.4 system-ui, sans-serif; box-shadow: 0 6px 24px rgba(0,0,0,.45);
      }
      header { display: flex; align-items: center; padding: 8px 6px 8px 12px; cursor: move; user-select: none; touch-action: none; }
      header b { flex: 1; font-size: 14px; }
      button { font: inherit; color: inherit; cursor: pointer; border: 0; background: none; border-radius: 5px; }
      button:focus-visible, input:focus-visible { outline: 2px solid #a5d36a; outline-offset: 2px; }
      #fold { width: 28px; height: 28px; font-size: 16px; }
      #fold:hover { background: #3a3733; }
      main { padding: 0 12px 12px; display: grid; gap: 10px; }
      #auto { padding: 9px; font-weight: 700; background: #6d9c3f; color: #10160a; }
      #auto:hover { background: #7cae4a; }
      #auto[aria-pressed="true"] { background: #e6e4e0; color: #262421; }
      #speeds { display: grid; grid-template-columns: repeat(3, 1fr); gap: 2px; padding: 2px; background: #1b1a18; border-radius: 6px; }
      #speeds button { padding: 5px 0; color: #c9c6c1; }
      #speeds button[aria-pressed="true"] { background: #45423d; color: #fff; }
      label { display: flex; gap: 8px; align-items: center; cursor: pointer; }
      input { accent-color: #7cae4a; margin: 0; }
      #think { display: grid; grid-template-columns: 1fr 1fr; gap: 2px; padding: 2px; background: #1b1a18; border-radius: 6px; }
      #think button { padding: 4px 0; color: #c9c6c1; font-size: 12px; }
      #think button[aria-pressed="true"] { background: #45423d; color: #fff; }
      #timing { display: flex; justify-content: space-between; color: #c9c6c1; font-size: 12px; min-height: 1.3em; font-variant-numeric: tabular-nums; }
      #eloRow { display: grid; gap: 4px; }
      #eloHead { display: flex; justify-content: space-between; align-items: baseline; }
      #eloHead span:last-child { font-weight: 700; font-variant-numeric: tabular-nums; }
      #elo { width: 100%; accent-color: #7cae4a; margin: 0; }
      #eloHint { color: #c9c6c1; font-size: 12px; line-height: 1.25; min-height: 2.5em; }
      #info { display: flex; justify-content: space-between; font-variant-numeric: tabular-nums; }
      #score { font-weight: 700; }
      #status { color: #c9c6c1; min-height: 1.4em; }
    </style>
    <svg id="arrow" viewBox="0 0 8 8" hidden preserveAspectRatio="none">
      <path fill="#f0a020" fill-opacity=".82" stroke="#f0a020" stroke-opacity=".82" stroke-width=".06" stroke-linejoin="round" stroke-linecap="round"/>
    </svg>
    <section id="panel" aria-label="Bot Beater">
      <header><b>Bot Beater</b><button id="fold"></button></header>
      <main>
        <button id="auto"></button>
        <div id="speeds" role="group" aria-label="Thinking time per move">
          <button data-speed="fast" title="0.25 seconds per move">Fast</button>
          <button data-speed="strong" title="1 second per move">Strong</button>
          <button data-speed="max" title="3 seconds per move">Max</button>
        </div>
        <label><input id="show" type="checkbox"> Show best move</label>
        <label><input id="human" type="checkbox"> Human timing</label>
        <div id="think" role="group" aria-label="How long to think">
          <button data-think="auto" title="Stay under the clock, like a person">Clock</button>
          <button data-think="fixed" title="Always wait the Speed amount">Fixed</button>
        </div>
        <div id="timing"><span id="thinkTime"></span><span></span></div>
        <div id="eloRow">
          <div id="eloHead"><span>Strength</span><span id="eloVal"></span></div>
          <input id="elo" type="range" min="600" max="3200" step="25" aria-label="Playing strength in Elo">
          <div id="eloHint"></div>
        </div>
        <div id="info"><span id="score">–</span><span id="best"></span></div>
        <div id="status" role="status">Starting engine…</div>
      </main>
    </section>`;
  const $ = (sel) => root.querySelector(sel);
  const setStatus = (text) => { if ($("#status").textContent !== text) $("#status").textContent = text; };

  function place() {
    const panel = $("#panel");
    if (settings.x === null) return;
    const x = Math.max(0, Math.min(settings.x, innerWidth - panel.offsetWidth));
    const y = Math.max(0, Math.min(settings.y, innerHeight - panel.offsetHeight));
    Object.assign(panel.style, { left: `${x}px`, top: `${y}px`, bottom: "auto" });
  }

  function eloHint(elo) {
    if (elo >= 3190) return "Full Stockfish strength.";
    if (elo >= 2500) return "Master level. Very strong.";
    if (elo >= 2000) return "Expert. Strong club player.";
    if (elo >= 1600) return "Solid club player.";
    if (elo >= 1320) return "Intermediate. Uses Stockfish's own limiter.";
    if (elo >= 1000) return "Casual player. Sometimes misses the best move.";
    if (elo >= 700) return "Beginner. Makes frequent mistakes.";
    return "New player. Blunders a lot.";
  }

  function renderElo() {
    const elo = settings.elo;
    $("#elo").value = String(elo);
    $("#eloVal").textContent = elo >= ELO_MAX ? "Full" : `~${elo} Elo`;
    $("#eloHint").textContent = eloHint(elo);
  }

  function renderSettings() {
    $("#auto").textContent = settings.auto ? "Stop auto-play" : "Start auto-play";
    $("#auto").setAttribute("aria-pressed", settings.auto);
    $("#show").checked = settings.arrow;
    $("#human").checked = settings.humanize;
    renderElo();
    for (const b of root.querySelectorAll("#speeds button")) b.setAttribute("aria-pressed", b.dataset.speed === settings.speed);
    for (const b of root.querySelectorAll("#think button")) b.setAttribute("aria-pressed", b.dataset.think === settings.think);
    $("#think").hidden = !settings.humanize;
    $("main").hidden = settings.folded;
    $("#fold").textContent = settings.folded ? "+" : "–";
    $("#fold").setAttribute("aria-label", settings.folded ? "Expand panel" : "Collapse panel");
    place();
  }

  $("#auto").onclick = () => { settings.auto = !settings.auto; save(); renderSettings(); schedule(); };
  $("#show").onchange = (e) => { settings.arrow = e.target.checked; save(); drawArrow(); };
  $("#human").onchange = (e) => { settings.humanize = e.target.checked; save(); renderSettings(); };
  $("#fold").onclick = () => { settings.folded = !settings.folded; save(); renderSettings(); };
  $("#think").onclick = (e) => {
    const think = e.target.dataset.think;
    if (!think || think === settings.think) return;
    settings.think = think;
    save();
    renderSettings();
  };
  // Live update while dragging; only re-think when the slider is let go.
  $("#elo").oninput = (e) => {
    settings.elo = Math.max(ELO_MIN, Math.min(ELO_MAX, Math.round(+e.target.value)));
    renderElo();
  };
  $("#elo").onchange = (e) => {
    settings.elo = Math.max(ELO_MIN, Math.min(ELO_MAX, Math.round(+e.target.value)));
    save();
    renderElo();
    // A move that is already being played stays; otherwise search again at the
    // new strength (the arrow and score update).
    if (!moving) { result = null; searchedFen = null; act(); }
  };
  $("#speeds").onclick = (e) => {
    const speed = e.target.dataset.speed;
    if (!speed || speed === settings.speed) return;
    settings.speed = speed;
    save();
    renderSettings();
    if (!moving) { result = null; searchedFen = null; act(); }
  };
  $("header").onpointerdown = (e) => {
    if (e.target.id === "fold") return;
    const box = $("#panel").getBoundingClientRect();
    const dx = e.clientX - box.left, dy = e.clientY - box.top;
    const header = e.currentTarget;
    header.setPointerCapture(e.pointerId);
    header.onpointermove = (m) => { settings.x = m.clientX - dx; settings.y = m.clientY - dy; place(); };
    header.onpointerup = header.onpointercancel = () => { header.onpointermove = null; save(); };
  };

  // ---------- Arrow ----------

  function drawArrow() {
    const svg = $("#arrow");
    // The board actually on screen (pages can keep hidden boards around).
    let board = null, bestArea = 0;
    for (const b of document.querySelectorAll("wc-chess-board, chess-board")) {
      const box = b.getBoundingClientRect();
      const area = box.width * box.height;
      if (area > bestArea && b.offsetParent !== null) { board = b; bestArea = area; }
    }
    const show = settings.arrow && board && result?.move && state?.fen === result.fen && state?.fen;
    svg.toggleAttribute("hidden", !show);
    if (!show) return;
    const r = board.getBoundingClientRect();
    Object.assign(svg.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });

    const point = (sq) => {
      const f = sq.charCodeAt(0) - 97, k = +sq[1] - 1;
      return state.flipped ? [7.5 - f, k + 0.5] : [f + 0.5, 7.5 - k];
    };
    const [x1, y1] = point(result.move.slice(0, 2));
    const [x2, y2] = point(result.move.slice(2, 4));
    const len = Math.hypot(x2 - x1, y2 - y1);
    const ux = (x2 - x1) / len, uy = (y2 - y1) / len;
    const at = (along, across) => `${(x1 + ux * along - uy * across).toFixed(3)},${(y1 + uy * along + ux * across).toFixed(3)}`;
    const start = 0.2;                 // leave the piece on the from-square visible
    const neck = len - 0.52;           // where the head starts
    const tip = len - 0.04;
    const shaft = 0.085, head = 0.3;
    // Same shape as chess.com's own best-move arrow: a slim shaft and a wide,
    // rounded triangular head. Round joins are set on the SVG element.
    $("#arrow path").setAttribute(
      "d",
      `M${at(start, -shaft)} L${at(neck, -shaft)} L${at(neck, -head)} L${at(tip, 0)} L${at(neck, head)} L${at(neck, shaft)} L${at(start, shaft)}Z`
    );
  }

  // ---------- Engine connection ----------

  let port = null;
  let connecting = null;
  let searchId = 0;

  function connect() {
    connecting ??= (async () => {
      const reply = await chrome.runtime.sendMessage({ type: "ensure-engine" });
      if (!reply?.ok) throw new Error(reply?.error || "no reply");
      port = chrome.runtime.connect({ name: "engine" });
      port.onMessage.addListener(onEngine);
      port.onDisconnect.addListener(() => { port = null; searchedFen = null; });
    })().finally(() => { connecting = null; });
    return connecting;
  }

  function onEngine(msg) {
    if (msg.id !== searchId) return;
    if (msg.type === "error") {
      setStatus("Engine restarted");
      searchedFen = null;
      return;
    }
    result = { fen: searchedFen, move: msg.move, info: msg.info, weakened: !!msg.weakened, bestMove: msg.bestMove || msg.move };
    renderResult();
    act();
  }

  function renderResult() {
    const info = result?.info;
    $("#score").textContent = !info ? "–"
      : info.kind === "mate" ? (info.value > 0 ? `Mate in ${info.value}` : `Mated in ${-info.value}`)
      : `${info.value >= 0 ? "+" : "−"}${(Math.abs(info.value) / 100).toFixed(1)}`;
    const label = result?.san || result?.move || "";
    // At a reduced strength the engine may have deliberately chosen a weaker
    // move; mark the hint so it is clear this is the move that will be played,
    // not the engine's top line (the score is still the engine's evaluation).
    const weakened = result?.move && result?.weakened && settings.elo < 3190;
    $("#best").textContent = weakened ? `${label} ?` : label;
    drawArrow();
  }

  // ---------- Game tracking ----------
  // Stockfish needs the moves so far, not only the position, to avoid repetition draws.

  let state = null;       // latest report from the page
  let track = null;       // { game, start, moves, chess, fresh }
  let searchedFen = null;
  let result = null;      // { fen, move, info, san }
  let moving = null;      // { id, fen, attempts }
  // On live/daily games moves are made with real clicks first; the board API is
  // only used when clicking did not work on this game.
  let apiPreferred = false;
  let gameChangedPending = false;
  let moveSeq = 0;
  let pendingTimer = 0;
  let failedFen = null, failedCount = 0;

  const samePosition = (a, b) => a.split(" ").slice(0, 2).join() === b.split(" ").slice(0, 2).join();
  const toUci = (m) => m.from + m.to + (m.promotion || "");

  function findMoves(chess, fen, plies) {
    for (const m of chess.moves({ verbose: true })) {
      if (samePosition(m.after, fen)) return [toUci(m)];
      if (plies > 1) {
        chess.move(m);
        const rest = findMoves(chess, fen, plies - 1);
        chess.undo();
        if (rest) return [toUci(m), ...rest];
      }
    }
    return null;
  }

  function follow({ fen, game, history }) {
    // Preferred: chess.com tells us the whole move list. Replay it from the
    // standard start position so the engine gets an accurate move history.
    if (Array.isArray(history)) {
      try {
        const chess = new BotBeaterChess.Chess();
        const moves = [];
        for (const san of history) {
          const m = chess.move(san);
          moves.push(toUci(m));
        }
        if (samePosition(chess.fen(), fen)) {
          track = { game, start: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1", moves, chess, fresh: true };
          return;
        }
      } catch {}
    }
    if (track?.chess && track.game === game) {
      if (samePosition(track.chess.fen(), fen)) return;
      const found = findMoves(track.chess, fen, 1) || findMoves(track.chess, fen, 2);
      if (found) {
        for (const m of found) track.chess.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] });
        track.moves.push(...found);
        return;
      }
    }
    // New game, takeback or a position we joined halfway.
    let chess = null;
    try { chess = new BotBeaterChess.Chess(fen, { skipValidation: true }); } catch {}
    track = { game, start: fen, moves: [], chess, fresh: true };
  }

  // ---------- Main loop ----------

  document.addEventListener("bb:state", (e) => {
    const before = state;
    state = JSON.parse(e.detail);
    if (before?.fen !== state.fen || before?.game !== state.game) {
      result = null;
      plan = null;
      failedFen = null;
      failedCount = 0;
      clearInterval(showPlanTimer);
      // A new position always restarts the "thinking" clock, even if it is our
      // turn again (opponent premoved, analysis board, undo, ...).
      planAt = Date.now();
      planWhy = state.fen || null;
      if (before?.game !== state.game) {
        apiPreferred = false;
        gameChangedPending = true;
        // Some games you just play faster or slower than others.
        gameVariance = 0.65 + Math.random() * 0.8;
      }
      if (state.fen) follow(state);
      renderResult();
      showThinkTime();
    }
    // The moment the game actually starts (Play pressed) is when thinking starts.
    const gameJustStarted = (before?.waiting && !state.waiting) || (before && !before.active && state.active);
    if (state.fen && gameJustStarted) { planAt = Date.now(); planWhy = state.fen; }
    act();
  });

  document.addEventListener("bb:result", (e) => {
    const msg = JSON.parse(e.detail);
    if (!moving || msg.id !== moving.id) return;
    moving = null;
    if (msg.ok) {
      // Clicks and drags go through chess.com's own input handlers, so they work
      // on real games. If the bridge had to fall back to the board API (clicks
      // failed), keep using that for this game rather than failing every move.
      if (msg.method === "api") apiPreferred = true;
      if (state?.fen === result?.fen) result.move = null; // that move is already on the board
    } else if (msg.reason === "busy") {
      // The bridge is still finishing the previous attempt; look again shortly.
      setTimeout(act, 400);
      return;
    } else if (msg.reason === "stale" || msg.reason === "turn" || msg.reason === "waiting") {
      // Board moved on or it is not our turn any more: just look again.
    } else if (msg.reason === "not-playing") {
      // Lobby/passive board: nothing to send, just look again later.
      setTimeout(act, 600);
    } else {
      // Real clicks failed (and so did the drag/API fallbacks inside the bridge).
      // Prefer the API on the next attempt for this game.
      apiPreferred = true;
      if (failedFen === state?.fen) failedCount++;
      else { failedFen = state?.fen; failedCount = 1; }
      if (failedCount >= 8) {
        setStatus("Could not move here. Is it your turn and is the board free?");
        return;
      }
    }
    act();
  });

  // ---------- Human-like timing ----------
  // Real players do not move in a constant number of milliseconds. They spend
  // time depending on the position (opening lines are fast, messy middlegames
  // and endgames slower), the clock, and random daily variation; they sometimes
  // hesitate and almost always sit on the position for a moment after deciding.

  const HUMAN = {
    // Typical fraction of the remaining clock a move takes, by time control.
    // Chosen so a 10-minute rapid game averages a few seconds a move in the
    // opening, more in the middlegame, and the occasional long think.
    fraction: { bullet: 0.018, blitz: 0.015, rapid: 0.012, daily: 0.03, classical: 0.01 },
    // absolute ceiling for one "think" in a clocked game
    maxMs: { bullet: 2500, blitz: 6000, rapid: 12000, daily: 20000, classical: 20000 },
  };

  let plan = null;        // { forFen, thinkMs, pauseMs }
  let planAt = 0;         // when the position on our turn first appeared (thinking starts)
  let planWhy = null;     // position key planAt belongs to
  let gameVariance = 1;   // per-game speed factor, some days you are quicker
  let showPlanTimer = 0;

  // How puzzling is this position for a human? Materials off, checks/captures,
  // pawn moves, pieces developed: the usual suspects. Returns roughly 0.6..1.6.
  function positionWeight(fen) {
    const pieceCount = (fen.split(" ")[0].match(/[a-zA-Z]/g) || []).length;
    const chess = track?.chess;
    let busy = 0;
    if (chess) {
      const legal = chess.moves({ verbose: true });
      if (chess.inCheck()) busy += 0.2;
      const captures = legal.filter((m) => m.captured).length;
      const promotions = legal.filter((m) => m.promotion).length;
      // A position with several captures or a promotion available feels "busy".
      if (captures >= 2) busy += 0.1;
      if (promotions) busy += 0.1;
      // Quiet move in the opening: theory, played quickly.
      const moveNo = +(fen.split(" ")[5] || 1);
      if (moveNo <= 6 && !captures && !busy) return 0.72;
    }
    let base = 0.85;
    if (pieceCount >= 28) base = 0.78;          // early
    else if (pieceCount >= 18) base = 1.0;      // middlegame
    else if (pieceCount >= 10) base = 1.12;     // late middlegame / endgame
    else base = 1.28;                            // bare endgames take calculation
    return base + busy;
  }

  function fixedThinkMs() {
    // Speed button only, with the same shape of randomness so fixed mode is
    // still not a metronome (unless human timing is off).
    const base = SPEEDS[settings.speed];
    if (!settings.humanize) return base + 20;
    return base * (0.8 + Math.random() * 0.7);
  }

  function planThinkMs() {
    const fixed = fixedThinkMs();
    if (!settings.humanize) return fixed;
    if (settings.think === "fixed" || !state?.clock) return fixed + 400 + Math.random() * 1400;

    const clock = state.clock;
    const type = clock.type && Object.hasOwn(HUMAN.fraction, clock.type) ? clock.type : null;
    const remaining = clock.remaining;
    if (remaining == null || !type) return fixed + 400 + Math.random() * 1400;

    const fraction = HUMAN.fraction[type];
    const ceiling = Math.min(HUMAN.maxMs[type], remaining * 0.4);
    // Nominal time from the clock, per move (a player uses a bit more or less
    // as the game goes on; early moves come faster because of known theory).
    let nominal = Math.max(350, remaining * fraction);
    nominal *= positionWeight(state.fen);
    // Random per-move factor, heavy tail: occasionally you sink into a think.
    const r = Math.random();
    let factor = 0.45 + r * 0.85;         // 0.45 .. 1.30
    if (Math.random() < 0.07) factor *= 1.6 + Math.random() * 0.8; // rare long think
    nominal *= factor * gameVariance;

    // Very short on time? Hurry, but never flag (the engine's own move arrives
    // in SPEEDS ms anyway).
    if (remaining < 20000) nominal = Math.min(nominal, remaining * 0.18);
    if (remaining < 8000) nominal = Math.min(nominal, Math.max(300, remaining * 0.1));
    // Don't think longer than the clock ceiling.
    return Math.max(250, Math.min(ceiling, nominal));
  }

  function computePlan() {
    const thinkMs = Math.round(planThinkMs());
    // A person who has decided still needs a moment to actually move; after a
    // fast decision that pause is usually longer ("obvious move, still took a breath").
    const pause = settings.humanize ? (Math.random() < 0.12 ? 350 + Math.random() * 600 : 60 + Math.random() * 220) : 0;
    return { forFen: state.fen, thinkMs, pauseMs: Math.round(thinkMs + pause) };
  }

  // Engine time for a position. With human timing on, a short planned think
  // means a quick position (only one or two candidate moves), so the search is
  // kept short too and the move is not held in "Thinking..." longer than the
  // planned time. Longer plans get more engine time, up to the Speed setting.
  function searchTimeMs(fen) {
    const cap = SPEEDS[settings.speed];
    if (!settings.humanize) return cap;
    if (!plan || plan.forFen !== fen) return cap;
    return Math.round(Math.max(200, Math.min(cap, plan.thinkMs * 0.9 + 80)));
  }

  function showThinkTime() {
    const el = $("#thinkTime");
    if (!el) return;
    const text = plan && plan.forFen === state?.fen ? `~${(plan.pauseMs / 1000).toFixed(1)}s` : "";
    if (el.textContent !== text) el.textContent = text;
  }

  function schedule() {
    clearTimeout(pendingTimer);
    pendingTimer = 0;
    if (!state || result?.fen !== state.fen || !result.move || !settings.auto || moving) return;
    if (!plan || plan.forFen !== state.fen) {
      plan = computePlan();
      planAt = Date.now();
    }
    // Time already spent since the opponent's move appeared counts as thinking.
    if (planWhy !== state.fen) { planAt = Date.now(); planWhy = state.fen; }
    const elapsed = Date.now() - planAt;
    const wait = Math.max(0, plan.pauseMs - elapsed);
    showThinkTime();
    showPlanTimer = setInterval(showThinkTime, 200);
    pendingTimer = setTimeout(() => { pendingTimer = 0; clearInterval(showPlanTimer); play(); }, wait);
  }

  function act() {
    if (!onGamePage() || !state) return;
    if (!state.fen) return setStatus("Waiting for a board…");
    if (state.over) {
      return setStatus(state.result && state.result !== "*" ? `Game over (${state.result})` : "Game over");
    }
    if (state.mode === "playing" && state.waiting) {
      return setStatus(gameChangedPending ? "Press Play on chess.com to start" : "Waiting for the game to start");
    }
    if (state.active) gameChangedPending = false;
    if (!state.active && state.mode !== "analysis") return setStatus("Waiting for a game…");
    // On the analysis board there is no "your side": always play the side to move.
    const myTurn = state.mode === "analysis" || state.fen.split(" ")[1] === state.me;
    if (!myTurn) {
      clearTimeout(pendingTimer);
      pendingTimer = 0;
      return setStatus("Opponent's turn");
    }
    if (moving) return;

    if (result?.fen === state.fen) {
      if (result.move && settings.auto) {
        // After repeated failures, stop hammering the board for this position.
        if (failedFen === state.fen && failedCount >= 8) return;
        if (moving || pendingTimer) return;
        schedule();
        if (!pendingTimer) setStatus("Your move");
        return;
      }
      return setStatus("Your move");
    }

    if (searchedFen === state.fen) return; // already thinking about it

    clearTimeout(pendingTimer);
    pendingTimer = 0;

    const legal = Array.isArray(state.legal) ? state.legal : (track?.chess?.moves({ verbose: true }) || []).map(toUci);
    const fen = state.fen;
    searchedFen = fen;
    const id = ++searchId;
    if (legal.length === 0) {
      result = { fen, move: null, info: null };
      renderResult();
      return setStatus("No legal moves");
    }
    if (legal.length === 1) { // nothing to think about
      result = { fen, move: legal[0], info: null };
      renderResult();
      return act();
    }

    setStatus("Thinking…");
    (async () => {
      try {
        if (!port) await connect();
        if (id !== searchId) return;
        port.postMessage({ type: "search", id, fen: track.start, moves: track.moves, newGame: track.fresh, movetime: searchTimeMs(fen), elo: settings.elo });
        track.fresh = false;
      } catch (err) {
        searchedFen = null; // the next report tries again
        setStatus(chrome.runtime?.id ? `Engine did not start: ${err.message}` : "Extension updated. Reload this page.");
      }
    })();
  }

  function play() {
    if (!state || !result || moving || !settings.auto) return;
    if (result.fen !== state.fen) return;
    const id = ++moveSeq;
    moving = { id, fen: state.fen };
    // First choice: real clicks on the board (this is what sends the move to the
    // server on live/daily games). The page bridge also tries a drag and then the
    // board API by itself if the clicks do not land.
    const method = apiPreferred ? "api" : "clicks";
    setStatus("Moving…");
    const detail = JSON.stringify({ id, uci: result.move, fen: state.fen, method });
    document.dispatchEvent(new CustomEvent("bb:move", { detail }));

    // If the page bridge never answers (tab frozen, board replaced), recover.
    setTimeout(() => {
      if (!moving || moving.id !== id) return;
      moving = null;
      act();
    }, 6000);
  }

  // chess.com can change page without reloading: leave no trace on pages with no board.
  function checkPage() {
    const here = onGamePage() && !!document.querySelector("wc-chess-board, chess-board");
    if (here && !host.isConnected) document.documentElement.append(host);
    if (!here && host.isConnected) host.remove();
    if (onGamePage() && host.isConnected) drawArrow();
  }

  addEventListener("resize", () => { place(); drawArrow(); });
  addEventListener("scroll", drawArrow, true);
  setInterval(checkPage, 250);

  chrome.storage.local.get("settings").then(({ settings: saved }) => {
    Object.assign(settings, saved);
    if (!SPEEDS[settings.speed]) settings.speed = "fast";
    if (typeof settings.humanize !== "boolean") settings.humanize = true;
    if (settings.think !== "auto" && settings.think !== "fixed") settings.think = "auto";
    settings.elo = Math.max(ELO_MIN, Math.min(ELO_MAX, Math.round(Number(settings.elo) || ELO_MAX)));
    gameVariance = 0.65 + Math.random() * 0.8;
    checkPage();
    renderSettings();
    connect().catch(() => {});
    act();
  });
})();
