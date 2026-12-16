/* Phone standings. The TV's snapshot on rooms/{code}/night wins when it
   is there. This phone's own ledger shows if the TV never published. */
import { db, ensureUser } from "./auth.js";
import { ref, onValue } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-database.js";

const $ = (id) => document.getElementById(id);
const roomCode = (new URLSearchParams(location.search).get("room") || "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4);
let remote = null;

function listOf(node) {
  if (!node || typeof node !== "object") return [];
  return Object.keys(node).sort().map((k) => node[k]).filter(Boolean);
}

function fromNode(node) {
  if (!node || typeof node !== "object") return null;
  const games = listOf(node.games).map((row) => ({
    id: row.id || "",
    title: row.title || "Game",
    winners: String(row.win || "").split(" & ").map((s) => s.trim()).filter(Boolean),
    moment: row.moment ? { line: row.moment } : null
  }));
  const rows = listOf(node.rows).map((row) => ({
    name: row.n || "",
    pts: row.p || 0,
    wins: row.w || 0,
    games: 0
  })).filter((row) => row.name);
  return {
    at: node.at || Date.now(),
    monthName: node.month || "",
    lead: node.lead || "",
    tied: !!node.tied,
    games,
    rows
  };
}

function localView() {
  const N = window.GNNight;
  if (!N) return null;
  const cup = N.cup();
  const last = N.last();
  const games = (last && last.games && last.games.length) ? last.games : N.games();
  return {
    at: (last && last.at) || Date.now(),
    monthName: cup.monthName,
    lead: cup.lead,
    tied: cup.tied,
    games,
    rows: cup.rows
  };
}

function current() {
  if (remote && (remote.rows.length || remote.games.length)) return remote;
  return localView();
}

function paint() {
  const view = current();
  const rows = (view && view.rows) || [];
  const lead = $("cup-lead");
  const kicker = $("cup-kicker");
  const list = $("cup-rows");
  const empty = $("cup-empty");
  const card = $("cup-card");
  const share = $("cup-share");
  if (!view || (!rows.length && !(view.games || []).length)) {
    lead.textContent = "No scores yet";
    kicker.textContent = "This month";
    list.innerHTML = "";
    empty.hidden = false;
    card.hidden = true;
    share.hidden = true;
    return;
  }
  empty.hidden = true;
  kicker.textContent = view.monthName ? view.monthName + " cup" : "This month";
  lead.textContent = view.lead
    ? view.lead + (view.tied ? " lead " : " leads ") + (view.monthName || "the month")
    : "Scores are open";
  list.innerHTML = rows.map((row, i) =>
    '<li><span class="cup-place">' + (i + 1) + '</span><span class="cup-name">' + esc(row.name) +
    '<span class="cup-wins">' + (row.wins || 0) + (row.wins === 1 ? " win" : " wins") + "</span></span>" +
    '<span class="cup-pts">' + (row.pts || 0) + "</span></li>"
  ).join("");
  if (view.games && view.games.length && window.GNNight) {
    const url = window.GNNight.png(view);
    card.src = url;
    card.hidden = false;
    share.hidden = false;
    share.dataset.png = url;
  } else {
    card.hidden = true;
    share.hidden = true;
  }
}

function esc(t) {
  return String(t == null ? "" : t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

async function share() {
  const btn = $("cup-share");
  const url = btn.dataset.png;
  if (!url) return;
  const blob = await (await fetch(url)).blob();
  const file = new File([blob], "game-night.png", { type: "image/png" });
  if (navigator.share && (!navigator.canShare || navigator.canShare({ files: [file] }))) {
    try {
      await navigator.share({ files: [file], title: "Game Night", text: "Tonight's recap" });
      return;
    } catch (e) {
      if (e && e.name === "AbortError") return;
    }
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "game-night.png";
  document.body.appendChild(a);
  a.click();
  a.remove();
}

$("cup-share").addEventListener("click", () => { share(); });
paint();

ensureUser().then(() => {
  if (!/^[A-Z]{4}$/.test(roomCode)) return;
  onValue(ref(db, "rooms/" + roomCode + "/night"), (snap) => {
    remote = fromNode(snap.val());
    paint();
  });
}).catch(() => {});
