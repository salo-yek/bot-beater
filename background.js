// Creates the hidden page that hosts the engine, and injects the scripts when
// chess.com moves to a game without a full page load.

const CHESS_URL = /^https:\/\/(?:www\.)?chess\.com\//i;

let creating = null;

async function ensureEngineHost() {
  if (await chrome.offscreen.hasDocument()) return;
  creating ??= chrome.offscreen
    .createDocument({
      url: "offscreen.html",
      reasons: ["WORKERS"],
      justification: "Runs the Stockfish chess engine in a web worker.",
    })
    .finally(() => { creating = null; });
  await creating;
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type !== "ensure-engine") return;
  ensureEngineHost().then(
    () => sendResponse({ ok: true }),
    (err) => sendResponse({ ok: false, error: String(err?.message || err) })
  );
  return true;
});

// The URL is only visible here for pages covered by host_permissions.
chrome.tabs.onUpdated.addListener(async (tabId, change) => {
  if (!change.url || !CHESS_URL.test(change.url)) return;
  const target = { tabId };
  try {
    await chrome.scripting.executeScript({ target, world: "MAIN", files: ["page-bridge.js"] });
    await chrome.scripting.executeScript({ target, files: ["lib/chess.js", "content.js"] });
  } catch {
    // Page still loading: the manifest's content scripts cover that case.
  }
});
