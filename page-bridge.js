// Runs in the page itself, because chess.com's board object is only reachable there.
// Reports the position to content.js and makes the moves it asks for.
//
// On real games (live and daily) chess.com sends a move to the server from its own
// pointer handlers, so the primary way of moving here is to click the squares like
// a person would. The pointer input is humanised: the cursor travels to the piece
// (with an arc, a small overshoot and a correction), settles on it, presses, makes
// small movements while the button is held, then either clicks the target or drags
// the piece there with a pause and tiny adjustments before letting go.
// board.game.move() is kept as a last-resort fallback.

(() => {
  // Don't run twice in the same page (manifest + scripting fallback).
  const GUARD = Symbol.for("chess.assist.bridge");
  if (window[GUARD]) return;
  Object.defineProperty(window, GUARD, { value: true });

  const POLL_MS = 60;
  const HEARTBEAT_MS = 1000;
  const sleep = (ms) => new Promise((r) => setTimeout(r, Math.max(0, ms)));
  const rand = (min, max) => min + Math.random() * (max - min);
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const gauss = () => {
    let u = 0, v = 0;
    while (!u) u = Math.random();
    while (!v) v = Math.random();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };

  const attempt = (fn, fallback = null) => {
    try { return fn() ?? fallback; } catch { return fallback; }
  };

  const isVisible = (el) => {
    if (!el || !el.isConnected) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && (el.offsetParent !== null || getComputedStyle(el).position === "fixed");
  };

  // The board that is actually on screen. Some pages (analysis/playground) keep
  // more than one wc-chess-board around, hidden or tiny.
  function findBoard() {
    const boards = [...document.querySelectorAll("wc-chess-board, chess-board")];
    let best = null, bestScore = -1;
    for (const board of boards) {
      if (!isVisible(board)) continue;
      const game = board.game;
      if (!game || typeof game.getFEN !== "function") continue;
      const r = board.getBoundingClientRect();
      const mode = attempt(() => game.getMode().name, "");
      let score = r.width * r.height;
      if (mode === "playing") score *= 3;
      if (mode === "analysis") score *= 2;
      if (score > bestScore) { best = board; bestScore = score; }
    }
    return best;
  }

  const gameIds = new WeakMap();
  let gameCount = 0;
  const idOf = (game) => {
    if (!gameIds.has(game)) gameIds.set(game, ++gameCount);
    return gameIds.get(game);
  };

  const isFlipped = (board) => {
    if (board.classList.contains("flipped") || board.getAttribute("data-flipped") === "true") return true;
    return !!attempt(() => board.game.getOptions().flipped, false);
  };

  function mySide(board) {
    const side = attempt(() => board.game.getPlayingAs());
    if (side === 1 || side === "w" || side === "white") return "w";
    if (side === 2 || side === "b" || side === "black") return "b";
    return isFlipped(board) ? "b" : "w"; // your pieces are at the bottom
  }

  // A visible "Play"/"Continue"/"Rematch" call-to-action in the board area means
  // the game has not started (or has ended). The lobby sidebar has its own
  // "New Game" button, so only look inside the board layout and the modals.
  const CTA_SELECTORS = [
    ".bot-selection-cta-button-component button",
    ".selection-menu-primaryCta button",
    ".game-over-modal-content button",
    ".modal-game-over-component button",
    "[class*='game-over'] button",
    "[data-cy='rematch-button']",
    "#board-layout-chessboard button",
    "#board-layout-main button",
  ].join(",");
  const CTA_TEXT = /^(play|continue|rematch|play again|new game|to move|your move)$/i;
  function waitingForStart() {
    for (const btn of document.querySelectorAll(CTA_SELECTORS)) {
      if (!isVisible(btn) || btn.disabled) continue;
      const text = (btn.getAttribute("aria-label") || btn.textContent || "").trim();
      if (CTA_TEXT.test(text)) return true;
    }
    return false;
  }

  function gameKey(board) {
    const headers = attempt(() => board.game.getHeaders(), {}) || {};
    return [location.pathname, headers.White, headers.Black, headers.Date, headers.TimeControl, idOf(board.game)].join("|");
  }

  // Remaining time on your own clock (used for human-like think times).
  function parseClock(text) {
    if (!text) return null;
    const m = text.trim().match(/^(?:(\d+):)?(\d+):(\d+(?:\.\d+)?)$/);
    if (!m) return null;
    const h = m[1] ? +m[1] : 0;
    return Math.round(((h * 60 + +m[2]) * 60 + +m[3]) * 1000);
  }

  function readClock(board, mode) {
    if (mode !== "playing") return null;
    const el = document.querySelector(".clock-bottom .clock-time-monospace");
    const remaining = parseClock(el?.textContent);
    const tc = attempt(() => board.game.timeControl.get(), null);
    const type = attempt(() => board.game.timeControl.getType(), null);
    if (remaining == null && !tc) return null;
    return {
      remaining: remaining == null ? null : Math.round(remaining / 250) * 250, // rounded so the state does not churn
      base: tc && typeof tc.baseTime === "number" ? tc.baseTime : null,
      increment: tc && typeof tc.increment === "number" ? tc.increment : null,
      type: typeof type === "string" ? type : null,
    };
  }

  function readState() {
    const board = findBoard();
    if (!board) return { fen: null };
    const game = board.game;
    const fen = attempt(() => game.getFEN());
    if (typeof fen !== "string" || fen.split(" ").length < 4) return { fen: null };

    const mode = attempt(() => game.getMode().name, "unknown");
    const over = !!attempt(() => game.isGameOver(), false);
    const waiting = mode === "playing" ? waitingForStart() : false;
    const active = mode === "playing" && !waiting;
    const history = attempt(() => game.getHistorySANs());
    const legal = attempt(() => game.getLegalMoves(), [])
      .map((m) => m.from + m.to + (m.promotion || ""))
      .filter((m) => /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(m));

    return {
      fen,
      me: mySide(board),
      flipped: isFlipped(board),
      over,
      result: attempt(() => game.getResult(), "*"),
      game: gameKey(board),
      mode,
      waiting,
      active,
      history: Array.isArray(history) ? history : null,
      legal: over ? [] : legal,
      clock: readClock(board, mode),
    };
  }

  let lastKey = "";
  let lastSent = 0;
  function report() {
    let state;
    try { state = readState(); } catch { state = { fen: null }; }
    const key = JSON.stringify(state);
    const now = Date.now();
    if (key === lastKey && now - lastSent < HEARTBEAT_MS) return;
    lastKey = key;
    lastSent = now;
    document.dispatchEvent(new CustomEvent("bb:state", { detail: key }));
  }

  // ---------- Human-like pointer input ----------

  const cursor = { x: null, y: null };

  const isInBoard = (board, el) => !!el && (el === board || board.contains(el));

  // Element under (x, y), but never one of unrelated overlays (cookie banner,
  // chat popup, ...): those would swallow the events, so the board gets them.
  function pickTarget(board, x, y, anchor) {
    const el = document.elementFromPoint(x, y);
    if (isInBoard(board, el)) return el;
    return anchor || board;
  }

  // A piece or the board itself: descendants bubble to the board's handler, so
  // using the board element works even when an overlay covers it.
  function pressTarget(board, x, y) {
    const el = document.elementFromPoint(x, y);
    if (isInBoard(board, el)) return el;
    return board.querySelector(".piece") || board;
  }

  // All the remaining moves of a press/drag go to the same element that got
  // pointerdown. The board listens on itself and our target is inside it (or is
  // the board), so the events bubble up and reach it; sending pointermove to
  // whatever is under the cursor instead would break a drag as soon as the
  // cursor leaves the original element.
  function emitTrail(board, target, x, y, pointerId, buttons) {
    const dx = x - (cursor.x ?? x), dy = y - (cursor.y ?? y);
    const buttonsMask = buttons ? 1 : 0;
    target.dispatchEvent(new PointerEvent("pointermove", {
      bubbles: true, cancelable: true, composed: true, view: window,
      clientX: x, clientY: y, movementX: dx, movementY: dy,
      button: 0, buttons: buttonsMask,
      pointerId, pointerType: "mouse", isPrimary: true,
      pressure: buttons ? 0.5 : 0, width: 1, height: 1,
    }));
    target.dispatchEvent(new MouseEvent("mousemove", {
      bubbles: true, cancelable: true, composed: true, view: window,
      clientX: x, clientY: y, movementX: dx, movementY: dy,
      button: 0, buttons: buttonsMask,
    }));
    cursor.x = x; cursor.y = y;
  }

  function firePress(target, type, x, y, pointerId) {
    const down = type === "pointerdown";
    target.dispatchEvent(new PointerEvent(type, {
      bubbles: true, cancelable: true, composed: true, view: window,
      clientX: x, clientY: y, button: 0, buttons: down ? 1 : 0,
      pointerId, pointerType: "mouse", isPrimary: true,
      pressure: down ? 0.5 : 0, width: 1, height: 1,
    }));
    target.dispatchEvent(new MouseEvent(down ? "mousedown" : "mouseup", {
      bubbles: true, cancelable: true, composed: true, view: window,
      clientX: x, clientY: y, button: 0, buttons: down ? 1 : 0,
    }));
  }

  function squarePoint(rect, flipped, square) {
    const file = square.charCodeAt(0) - 97;
    const rank = +square[1] - 1;
    const sx = rect.width / 8, sy = rect.height / 8;
    const col = flipped ? 7 - file : file;
    const row = flipped ? rank : 7 - rank;
    return { x: rect.left + (col + 0.5) * sx, y: rect.top + (row + 0.5) * sy, sx, sy };
  }

  async function scrollIntoViewIfNeeded(board) {
    const rect = board.getBoundingClientRect();
    if (rect.top < 4 || rect.bottom > innerHeight - 4 || rect.left < 4 || rect.right > innerWidth - 4) {
      attempt(() => board.scrollIntoView({ block: "center", inline: "center", behavior: "instant" }));
      await sleep(rand(100, 180));
    }
    return board.getBoundingClientRect();
  }

  // Where the cursor might be resting before it starts moving: over the move list
  // (right of the board) or somewhere beside the board.
  function restingPlace(board) {
    const rect = board.getBoundingClientRect();
    const right = rect.right + rand(30, 150);
    const x = right < innerWidth - 8 ? right : Math.max(8, rect.left - rand(30, 120));
    return { x, y: clamp(rect.top + rand(0.05, 0.95) * rect.height, 8, innerHeight - 8) };
  }

  // Move the cursor from its current position to `to`: a curved path with a
  // quick start, slowing down into the target, an occasional small overshoot
  // followed by a correction, and a little tremor along the way. When dragging,
  // `opts.target` is the element that received pointerdown and gets every move.
  async function glide(board, to, opts = {}) {
    const pointerId = opts.pointerId ?? 1;
    const anchor = opts.anchor || null;
    const drag = !!opts.drag;
    const trailTarget = opts.target || null;
    if (cursor.x == null) {
      const start = restingPlace(board);
      cursor.x = start.x; cursor.y = start.y;
    }
    const from = { x: cursor.x, y: cursor.y };
    const dx = to.x - from.x, dy = to.y - from.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 1) {
      emitTrail(board, trailTarget || pickTarget(board, to.x, to.y, anchor), to.x, to.y, pointerId, opts.buttons);
      return;
    }

    // Fitts' law-ish duration: longer for distant or very precise targets.
    const base = clamp(90 + 50 * Math.log2(1 + dist / 8), 95, 430) * (opts.speed ?? 1);
    const duration = base * rand(0.8, 1.3);
    const steps = Math.max(3, Math.round(duration / 16));
    const angle = Math.atan2(dy, dx);
    const bend = Math.min(48, dist * 0.16) * rand(0.35, 1) * (Math.random() < 0.5 ? -1 : 1);
    const nx = -Math.sin(angle), ny = Math.cos(angle);
    const ux = dx / dist, uy = dy / dist;
    const overshoot = !opts.noOvershoot && dist > 60 && Math.random() < 0.75 ? rand(1.5, 5) : 0;
    const end = overshoot ? { x: to.x + ux * overshoot, y: to.y + uy * overshoot } : to;
    // Dragging a piece often pauses briefly half-way.
    const hesitateAt = drag && Math.random() < 0.5 ? rand(0.45, 0.7) : 0;
    let hesitated = false;

    for (let i = 1; i <= steps; i++) {
      const u = i / steps;
      const e = 1 - Math.pow(1 - u, 2.4);
      const bow = Math.sin(Math.PI * u) * bend;
      const tremor = (1 - 0.55 * u) * 0.8;
      const x = from.x + (end.x - from.x) * e + nx * bow + gauss() * tremor;
      const y = from.y + (end.y - from.y) * e + ny * bow + gauss() * tremor;
      if (hesitateAt && !hesitated && u >= hesitateAt) {
        hesitated = true;
        await sleep(rand(35, 110));
      }
      await sleep((duration / steps) * rand(0.65, 1.35));
      emitTrail(board, trailTarget || pickTarget(board, x, y, anchor), x, y, pointerId, opts.buttons);
    }

    if (overshoot) {
      // Corrective sub-movement onto the actual target.
      const corr = 2 + Math.floor(Math.random() * 2);
      const fromOver = { ...cursor };
      for (let i = 1; i <= corr; i++) {
        const t = i / corr;
        await sleep(rand(12, 28));
        const x = fromOver.x + (to.x - fromOver.x) * t + gauss() * 0.35;
        const y = fromOver.y + (to.y - fromOver.y) * t + gauss() * 0.35;
        emitTrail(board, trailTarget || pickTarget(board, x, y, anchor), x, y, pointerId, opts.buttons);
      }
    }
    cursor.x = to.x; cursor.y = to.y;
  }

  // Press, keep the button down for a human amount of time while making tiny
  // movements, then release at wherever the cursor ended up.
  async function humanPress(board, x, y, pointerId, extraHold = 0) {
    const target = pressTarget(board, x, y);
    firePress(target, "pointerdown", x, y, pointerId);
    const hold = rand(55, 140) + extraHold;
    const started = Date.now();
    let wobbles = 0;
    while (Date.now() - started < hold) {
      await sleep(rand(12, 28));
      if (wobbles++ < 4) emitTrail(board, target, x + gauss() * 0.5, y + gauss() * 0.5, pointerId, true);
    }
    firePress(target, "pointerup", cursor.x, cursor.y, pointerId);
  }

  // Travel to a square, settle on the piece, hesitate a moment sometimes, click.
  async function humanClickSquare(board, square, pointerId) {
    const rect = await scrollIntoViewIfNeeded(board);
    const p = squarePoint(rect, isFlipped(board), square);
    const aim = { x: p.x + rand(-0.24, 0.24) * p.sx, y: p.y + rand(-0.24, 0.24) * p.sy };
    await glide(board, aim, { pointerId });
    await sleep(rand(22, 85));
    if (Math.random() < 0.14) await sleep(rand(80, 220)); // short hesitation on the piece
    await humanPress(board, aim.x, aim.y, pointerId);
  }

  async function humanClickElement(board, el, pointerId) {
    const r = el.getBoundingClientRect();
    const aim = { x: r.left + r.width * rand(0.28, 0.72), y: r.top + r.height * rand(0.28, 0.72) };
    await glide(board, aim, { pointerId, anchor: el });
    await sleep(rand(25, 80));
    await humanPress(board, aim.x, aim.y, pointerId);
  }

  async function choosePromotion(board, color, piece) {
    // chess.com builds a .promotion-window with .promotion-piece.<color><piece>
    // children and handles pointerdown on the chosen piece.
    const deadline = Date.now() + 1500;
    while (Date.now() < deadline) {
      const pieces = [...document.querySelectorAll(".promotion-window .promotion-piece, .promotion-piece")].filter(isVisible);
      if (pieces.length) {
        const wanted = pieces.find((p) => p.classList.contains(color + piece))
          || pieces.find((p) => p.classList.contains(color + "q"))
          || null;
        if (wanted) {
          await sleep(rand(90, 220)); // time to notice the picker and choose
          await humanClickElement(board, wanted, 1 + Math.floor(Math.random() * 1000));
          return true;
        }
      }
      await sleep(40);
    }
    return false;
  }

  async function waitForChange(board, fen, timeout) {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      const now = attempt(() => board.game.getFEN());
      if (now && now !== fen) return true;
      await sleep(50);
    }
    return false;
  }

  async function moveWithClicks(board, uci, fen) {
    const from = uci.slice(0, 2), to = uci.slice(2, 4), promo = uci[4];
    const pointerId = 1 + Math.floor(Math.random() * 1000);
    await humanClickSquare(board, from, pointerId);
    // A person does not go for the target at the very same instant the piece is picked.
    await sleep(rand(90, 260) + (Math.random() < 0.15 ? rand(150, 400) : 0));
    if (await waitForChange(board, fen, 140)) return true; // the press already moved it
    await humanClickSquare(board, to, pointerId);
    if (promo) {
      const color = fen.split(" ")[1] === "b" ? "b" : "w";
      await choosePromotion(board, color, promo);
    }
    return waitForChange(board, fen, promo ? 3500 : 1500);
  }

  // For accounts whose chess.com setting is "drag pieces": press the piece,
  // wiggle while holding it, drag it along an arc with a pause, adjust a couple
  // of pixels over the target, then let go.
  async function moveWithDrag(board, uci, fen) {
    const from = uci.slice(0, 2), to = uci.slice(2, 4), promo = uci[4];
    const rect = await scrollIntoViewIfNeeded(board);
    const flipped = isFlipped(board);
    const a = squarePoint(rect, flipped, from), b = squarePoint(rect, flipped, to);
    const pointerId = 1 + Math.floor(Math.random() * 1000);
    const aim = { x: a.x + rand(-0.2, 0.2) * a.sx, y: a.y + rand(-0.2, 0.2) * a.sy };
    await glide(board, aim, { pointerId });
    await sleep(rand(22, 80));
    const start = pressTarget(board, aim.x, aim.y);
    firePress(start, "pointerdown", aim.x, aim.y, pointerId);
    // The piece is lifted; the hand still shakes a little before it starts moving.
    for (let i = 0; i < 2 + Math.floor(Math.random() * 3); i++) {
      await sleep(rand(14, 32));
      emitTrail(board, start, aim.x + gauss() * 1.4, aim.y + gauss() * 1.4, pointerId, true);
    }
    const dest = { x: b.x + rand(-0.16, 0.16) * b.sx, y: b.y + rand(-0.16, 0.16) * b.sy };
    await glide(board, dest, { pointerId, target: start, speed: 1.15, drag: true, buttons: true, noOvershoot: true });
    // Small adjustments over the square before letting go.
    for (let i = 0; i < 2 + Math.floor(Math.random() * 3); i++) {
      await sleep(rand(18, 46));
      emitTrail(board, start, cursor.x + gauss() * 0.7, cursor.y + gauss() * 0.7, pointerId, true);
    }
    await sleep(rand(35, 100));
    firePress(start, "pointerup", cursor.x, cursor.y, pointerId);
    if (promo) {
      const color = fen.split(" ")[1] === "b" ? "b" : "w";
      await choosePromotion(board, color, promo);
    }
    return waitForChange(board, fen, promo ? 3500 : 1600);
  }

  function moveWithApi(board, uci, fen) {
    const from = uci.slice(0, 2), to = uci.slice(2, 4), promotion = uci[4];
    const legal = attempt(() => board.game.getLegalMoves(), []).filter((m) => m.from === from && m.to === to);
    const base = legal.find((m) => (m.promotion || undefined) === promotion) || legal[0] || { from, to };
    const move = { ...base, animate: false, userGenerated: true };
    if (promotion) move.promotion = promotion;
    board.game.move(move);
    return attempt(() => board.game.getFEN()) !== fen;
  }

  let busy = false;
  async function performMove(req) {
    const { id, uci, fen, method } = req;
    const reply = (ok, reason, used) => {
      document.dispatchEvent(new CustomEvent("bb:result", { detail: JSON.stringify({ id, ok, reason, method: used }) }));
      report();
    };
    const board = findBoard();
    if (!board) return reply(false, "no-board");
    const game = board.game;
    const current = attempt(() => game.getFEN());
    if (current !== fen) return reply(false, "stale");
    if (method !== "api") {
      const mode = attempt(() => game.getMode().name, "");
      if (mode !== "playing" && mode !== "analysis") return reply(false, "not-playing");
      if (mode === "playing" && waitingForStart()) return reply(false, "waiting");
      // Only "playing" boards have a side to play for; analysis boards play
      // whichever side is to move.
      if (mode === "playing" && fen.split(" ")[1] !== mySide(board)) return reply(false, "turn");
    }
    try {
      if (method === "api") {
        // Give the board a moment in case it is still animating the opponent's move.
        await sleep(rand(40, 100));
        const changed = moveWithApi(board, uci, fen);
        return reply(changed, changed ? null : "nochange", "api");
      }
      let changed = await moveWithClicks(board, uci, fen);
      if (changed) return reply(true, null, "clicks");
      // Fallback 1: drag the piece (accounts set to "drag pieces" only).
      if (attempt(() => game.getFEN()) === fen) {
        // Clicking the piece may have left it selected; clear that before we drag.
        if (document.querySelector("wc-chess-board .piece.selected, wc-chess-board .highlight")) {
          attempt(() => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
          await sleep(rand(50, 100));
        }
        changed = await moveWithDrag(board, uci, fen);
        if (changed) return reply(true, null, "drag");
      }
      // Fallback 2: only if the position is still waiting for the same move.
      if (attempt(() => game.getFEN()) === fen) {
        const changedApi = moveWithApi(board, uci, fen);
        if (changedApi) return reply(true, null, "api");
      }
      return reply(false, "nochange", "clicks");
    } catch (err) {
      console.debug("[bb]", err);
      return reply(false, "error", method);
    }
  }

  document.addEventListener("bb:move", (e) => {
    const req = JSON.parse(e.detail);
    if (busy) {
      document.dispatchEvent(new CustomEvent("bb:result", { detail: JSON.stringify({ id: req.id, ok: false, reason: "busy", method: req.method }) }));
      return;
    }
    busy = true;
    performMove(req).finally(() => { busy = false; });
  });

  setInterval(report, POLL_MS);
})();
