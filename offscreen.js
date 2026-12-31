// Hosts Stockfish. One engine, shared by every open bot tab; one search at a time.

const IDLE_CLOSE_MS = 15000;
const threaded = self.crossOriginIsolated && typeof SharedArrayBuffer !== "undefined";
const threads = threaded ? Math.max(1, Math.min(8, (navigator.hardwareConcurrency || 2) - 1)) : 1;

// ---------- Playing strength (the Elo slider) ----------
// Native Stockfish UCI_LimitStrength covers 1320..3190.
//  * 1320..3190: Stockfish's own limiter (UCI_Elo), which weakens search/eval.
//  * below 1320: limiter off, MultiPV search, and some moves are replaced by a
//    plausible runner-up (more often the lower the rating) so it plays like a
//    weaker human instead of just a slow engine.
//  * above 3190: limiter off, full strength (ceiling of the native limiter).
const ELO_MIN = 600;
const ELO_MAX = 3200;
const ELO_NATIVE_MIN = 1320;
const ELO_NATIVE_MAX = 3190;
const WEAK_MULTIPV = 4;

function clampElo(v) {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n)) return ELO_MAX;
  return Math.max(ELO_MIN, Math.min(ELO_MAX, n));
}

const ports = new Set();
const queue = new Map(); // port -> latest waiting request
let engine = null;       // { worker, ready, elo }
let current = null;      // { port, req, cancelled, stopped, info, elo, candidates, multipv }
let idleTimer = null;

function startEngine() {
  const file = threaded ? "stockfish-19-lite.js" : "stockfish-19-lite-single.js";
  const worker = new Worker(`engine/${file}`);
  let markReady;
  engine = { worker, ready: new Promise((resolve) => (markReady = resolve)), elo: null };
  worker.onmessage = (e) => {
    const line = String(e.data);
    if (line === "readyok") markReady();
    else onLine(line);
  };
  worker.onerror = (e) => {
    const failed = current;
    engine = null;
    current = null;
    worker.terminate();
    failed?.port.postMessage({ type: "error", id: failed.req.id, error: e.message || "Engine crashed" });
    next();
  };
  worker.postMessage("uci");
  worker.postMessage(`setoption name Threads value ${threads}`);
  worker.postMessage("setoption name Hash value 64");
  worker.postMessage("setoption name MultiPV value 1");
  worker.postMessage("isready");
}

// Apply the strength setting for `elo` to the engine if it is not already set.
function setStrength(elo) {
  if (!engine || engine.elo === elo) return;
  engine.elo = elo;
  if (elo < ELO_NATIVE_MIN) {
    engine.worker.postMessage("setoption name UCI_LimitStrength value false");
  } else {
    engine.worker.postMessage("setoption name UCI_LimitStrength value true");
    engine.worker.postMessage(`setoption name UCI_Elo value ${Math.min(ELO_NATIVE_MAX, elo)}`);
  }
}

function stop() {
  if (!current || current.stopped) return;
  current.stopped = true;
  engine?.worker.postMessage("stop");
}

function onLine(line) {
  if (!current) return;

  if (line.startsWith("info ")) {
    if (current.cancelled) return;
    const score = line.match(/ score (cp|mate) (-?\d+)( lowerbound| upperbound)?/);
    const depth = line.match(/ depth (\d+)/);
    const pv = line.match(/ pv (\S+)/);
    if (!score || !depth) return;
    const rank = Math.max(1, +(line.match(/ multipv (\d+)/)?.[1] || 1)) - 1;

    if (current.weak) {
      if (pv && depth[1] >= "1") {
        const prev = current.candidates.find((c) => c.rank === rank);
        const cp = score[1] === "cp" ? +score[2] : (score[2] > 0 ? 100000 : -100000);
        if (!prev) current.candidates.push({ move: pv[1], rank, cp });
        else if (prev.move === pv[1]) prev.cp = cp; // freshest eval for this line
      }
      return; // weak ratings never stop early on mate; they want the whole pool
    }

    if (rank > 0 || score[3]) return;
    current.info = { depth: +depth[1], kind: score[1], value: +score[2] };
    // A forced mate is already won, so there is no reason to use up the clock.
    if (score[1] === "mate" && +score[2] > 0 && +depth[1] >= 2 * +score[2]) stop();
    return;
  }

  if (line.startsWith("bestmove")) {
    const state = current;
    current = null;
    let move = line.split(" ")[1];
    if (move === "(none)") move = null;
    const bestMove = move;
    let weakened = false;
    if (move && !state.cancelled && state.weak) {
      const chance = Math.min(0.85, (ELO_NATIVE_MIN - state.elo) / 1400);
      if (Math.random() < chance) {
        const alt = chooseWeakMove(state.candidates);
        if (alt) { move = alt; weakened = true; }
      }
    }
    if (!state.cancelled && ports.has(state.port)) {
      state.port.postMessage({
        type: "bestmove", id: state.req.id, move, bestMove, weakened,
        info: state.info, threads, elo: state.elo,
      });
    }
    next();
  }
}

// Choose a legal but suboptimal move for a weak rating. The 2nd-best move is
// most likely, deeper runner-ups get rarer, so it makes plausible human
// mistakes instead of random blunders.
function chooseWeakMove(candidates) {
  const best = candidates.filter((c) => c.rank === 0).map((c) => c.move);
  const pool = candidates.filter((c) => c.move && c.rank > 0 && !best.includes(c.move));
  if (!pool.length) return null;
  let total = 0;
  const weights = pool.map((c) => { const w = 1 / (1 + c.rank * 0.9); total += w; return w; });
  let r = Math.random() * total;
  for (let i = 0; i < pool.length; i++) {
    r -= weights[i];
    if (r <= 0) return pool[i].move;
  }
  return pool[pool.length - 1]?.move || null;
}

async function next() {
  if (current || !queue.size) return;
  if (!engine) startEngine();
  const active = engine;
  await active.ready;
  if (current || engine !== active || !queue.size) return;

  const [port, req] = queue.entries().next().value;
  queue.delete(port);
  const elo = clampElo(req.elo);
  setStrength(elo);
  const weak = elo < ELO_NATIVE_MIN;
  active.worker.postMessage(`setoption name MultiPV value ${weak ? WEAK_MULTIPV : 1}`);
  current = {
    port, req, cancelled: false, stopped: false, info: null, elo,
    weak, candidates: [],
  };
  if (req.newGame) active.worker.postMessage("ucinewgame");
  const moves = req.moves.length ? ` moves ${req.moves.join(" ")}` : "";
  active.worker.postMessage(`position fen ${req.fen}${moves}`);
  active.worker.postMessage(`go movetime ${req.movetime}`);
}

function cancel(port) {
  queue.delete(port);
  if (current?.port === port) {
    current.cancelled = true;
    stop();
  }
}

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== "engine") return;
  clearTimeout(idleTimer);
  ports.add(port);
  if (!engine) startEngine();

  port.onMessage.addListener((msg) => {
    cancel(port);
    if (msg.type === "search") {
      queue.set(port, msg);
      next();
    }
  });

  port.onDisconnect.addListener(() => {
    cancel(port);
    ports.delete(port);
    // Free the engine's memory once the last bot tab is gone.
    if (!ports.size) idleTimer = setTimeout(() => window.close(), IDLE_CLOSE_MS);
  });
});
