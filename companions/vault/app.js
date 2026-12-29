/* Vault Heist phone controller (ES module, Firebase 13.4.0). */
import { db, ensureUser, displayName, cleanName, EMULATOR } from "../../auth.js";
import {
  ref, get, set, update, remove, onValue, serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-database.js";
import {
  wantsQuickHost, createHostRoom, INIT, normalizeCode
} from "../quickhost.js";

const E = window.VaultEngine;
const $ = (id) => document.getElementById(id);

const els = {
  connect: $("connect"),
  error: $("error"),
  gate: $("gate"),
  gateArt: $("gate-art"),
  joinForm: $("join-form"),
  joinCode: $("join-code"),
  joinName: $("join-name"),
  lobby: $("lobby"),
  lobbyCode: $("lobby-code"),
  lobbyNote: $("lobby-note"),
  lobbyRoster: $("lobby-roster"),
  lobbyHostBar: $("lobby-host-bar"),
  hostStart: $("host-start"),
  lobbySettings: $("lobby-settings"),
  lobbySettingsPanel: $("lobby-settings-panel"),
  lobbySettingsClose: $("lobby-settings-close"),
  leaveBtn: $("leave-btn"),
  play: $("play"),
  pVault: $("p-vault"),
  pTimer: $("p-timer"),
  pFloor: $("p-floor"),
  pBag: $("p-bag"),
  pBank: $("p-bank"),
  pTraps: $("p-traps"),
  pRelicBanner: $("p-relic-banner"),
  pCardKicker: $("p-card-kicker"),
  pCardText: $("p-card-text"),
  pChoiceZone: $("p-choice-zone"),
  btnStay: $("btn-stay"),
  btnBail: $("btn-bail"),
  bailSub: $("bail-sub"),
  pLockedBox: $("p-locked-box"),
  pOutBox: $("p-out-box"),
  pOutTitle: $("p-out-title"),
  pOutSub: $("p-out-sub"),
  pUrgency: $("p-urgency"),
  pCampStrip: $("p-camp-strip"),
  pLostRelic: $("p-lost-relic"),
  pWelcome: $("p-welcome"),
  playHostBar: $("play-host-bar"),
  hostNext: $("host-next"),
  over: $("over"),
  overTitle: $("over-title"),
  overMine: $("over-mine"),
  overList: $("over-list"),
  overHostBar: $("over-host-bar"),
  hostAgain: $("host-again")
};

let uid = "";
let code = "";
let unsub = null;
let room = null;
let snapState = null;
let rxSeq = 0;
let cmdSeq = 0;
let serverOffset = 0;
let tickId = 0;
let rxLastSent = 0;
let rxCoolTimer = 0;
let welcomeShown = false;
let welcomeTimer = 0;
let hopping = false;
let leaving = false;
const RX_GAP_MS = 1500;

function show(el, on) {
  if (!el) return;
  if (on) el.removeAttribute("hidden");
  else el.setAttribute("hidden", "");
}

function setError(msg) {
  if (els.error) els.error.textContent = msg || "";
}

function setStatus(msg) {
  if (els.connect) {
    els.connect.textContent = msg || "";
    show(els.connect, !!msg);
  }
}

function param(name) {
  try { return new URLSearchParams(location.search).get(name) || ""; } catch (e) { return ""; }
}

function isHost() {
  return !!(room && uid && room.hostId === uid);
}

function sendCmd(action) {
  if (!code || !isHost()) return;
  cmdSeq += 1;
  set(ref(db, "rooms/" + code + "/vault/cmd"), { a: action, n: cmdSeq }).catch(() => {});
}

function sendChoice(choice) {
  if (!code || !uid || !snapState || snapState.phase !== "choose") return;
  set(ref(db, "rooms/" + code + "/vault/ch/" + uid), {
    t: snapState.turn,
    c: choice
  }).catch(() => {});
}

function setRxDisabled(on) {
  document.querySelectorAll(".vh-rx-btn").forEach((btn) => {
    btn.disabled = on;
    btn.classList.toggle("is-cool", on);
  });
}

function sendReaction(key) {
  if (!code || !uid) return;
  const now = Date.now();
  if (now - rxLastSent < RX_GAP_MS) return;
  rxLastSent = now;
  setRxDisabled(true);
  if (rxCoolTimer) clearTimeout(rxCoolTimer);
  rxCoolTimer = setTimeout(() => setRxDisabled(false), RX_GAP_MS);
  rxSeq += 1;
  set(ref(db, "rooms/" + code + "/vault/rx/" + uid), {
    k: key,
    n: rxSeq
  }).catch(() => {});
}

async function joinRoom(targetCode, rawName) {
  const c = normalizeCode(targetCode);
  const name = cleanName(rawName || "");
  if (c.length !== 4) { setError("Enter a 4-letter room code."); return false; }
  if (!name) { setStatus(""); setError("Enter your name to join."); return false; }
  setError("");
  setStatus("Joining " + c + "...");

  const snap = await get(ref(db, "rooms/" + c)).catch(() => null);
  const data = snap && snap.val();
  if (!data) {
    setStatus("");
    setError("Room " + c + " not found.");
    return false;
  }

  /* Route to the right game if this room code belongs to another game */
  if (data.game && data.game !== "vault" && window.HUB && window.HUB.hop) {
    const hopUrl = window.HUB.hop(data.game, location.href, c, name, EMULATOR);
    if (hopUrl) {
      hopping = true;
      location.replace(hopUrl);
      return true;
    }
  }

  /* House Rules join check (unique names & kicked list) */
  if (window.GnHouse && typeof window.GnHouse.blockJoin === "function") {
    const blocked = window.GnHouse.blockJoin(name, data.players, uid, data.house);
    if (blocked === "kicked") {
      if (window.GnHouse.showKicked) window.GnHouse.showKicked(name);
      setStatus("");
      setError("That name was removed by the host.");
      return false;
    }
    if (blocked === "taken") {
      setStatus("");
      setError("Someone already has that name. Pick another.");
      return false;
    }
  }

  const updates = {};
  updates["rooms/" + c + "/players/" + uid] = { name: name, joinedAt: serverTimestamp() };
  if (!data.hostId) {
    updates["rooms/" + c + "/hostId"] = uid;
  }
  await update(ref(db), updates);
  try {
    localStorage.setItem("gn-last-room", JSON.stringify({ code: c, game: "vault", name: name, uid: uid, at: Date.now() }));
  } catch (e) {}
  try {
    localStorage.setItem("vh-session", JSON.stringify({ code: c, game: "vault", name: name, uid: uid, at: Date.now() }));
  } catch (e) {}

  watchRoom(c);
  return true;
}

function hopTo(game, roomCode) {
  if (hopping) return true;
  const dest = game || "lobby";
  const next = roomCode || code;
  const name = displayName() || savedNameFor(next) || savedNameFor(code) || "";
  const hopUrl = window.HUB && window.HUB.hop && window.HUB.hop(dest, location.href, next, name, EMULATOR);
  if (!hopUrl) return false;
  hopping = true;
  location.replace(hopUrl);
  return true;
}

function stageNow() {
  const v = room && room.vault;
  return (v && v.stage) || "lobby";
}

function lifeSync() {
  if (!window.GnLife || !room || !code) return;
  const st = stageNow();
  window.GnLife.sync(room, {
    side: "phone",
    code: code,
    uid: uid,
    game: "vault",
    stage: st,
    inGame: st === "play",
    over: st === "over",
    isHost: isHost(),
    hostQuit: true,
    onLeave: () => leaveRoom(),
    onQuit: () => closeRoomForAll("quit"),
    name: displayName() || savedNameFor(code) || "",
    anon: true,
    now: () => Date.now() + serverOffset,
    followUrl: (next, game) => {
      const dest = game || "lobby";
      const name = displayName() || savedNameFor(code) || "";
      return (window.HUB && window.HUB.hop && window.HUB.hop(dest, location.href, next, name, EMULATOR)) ||
        ("../lobby/index.html?room=" + next + (name ? "&name=" + encodeURIComponent(name) : "") + (EMULATOR ? "&emu=1" : ""));
    },
    write: (patch) => update(ref(db, "rooms/" + code), patch)
  });
}

async function leaveRoom() {
  if (leaving) return;
  leaving = true;
  if (code && uid) {
    await remove(ref(db, "rooms/" + code + "/players/" + uid)).catch(() => {});
  }
  try { localStorage.removeItem("gn-last-room"); } catch (e) {}
  try { localStorage.removeItem("vh-session"); } catch (e) {}
}

async function closeRoomForAll(why) {
  if (!code) return;
  await update(ref(db, "rooms/" + code + "/life"), {
    closed: Date.now() + serverOffset,
    why: why || "done",
    pause: null
  }).catch(() => {});
}

function watchRoom(targetCode) {
  if (unsub) { unsub(); unsub = null; }
  code = targetCode;
  setStatus("");
  show(els.gate, false);

  unsub = onValue(ref(db, "rooms/" + code), (snap) => {
    if (hopping || leaving) return;
    room = snap.val();
    if (!room) {
      setError("Room " + code + " closed.");
      show(els.lobby, false);
      show(els.play, false);
      show(els.over, false);
      show(els.gate, true);
      return;
    }
    /* Closed rooms follow the TV's next lobby once. Skip the game-hop
       path so a game reset and life.next cannot both navigate. */
    if (room.life && room.life.closed) {
      if (room.life.next && hopTo(room.life.nextGame || "lobby", room.life.next)) return;
      setStatus("Waiting for the TV to pick the next game...");
      return;
    }
    if (room.game && room.game !== "vault") {
      if (hopTo(room.game, code)) return;
    }
    if (window.GnHouse && room.house) window.GnHouse.adopt(room.house);

    const v = room.vault || { stage: "lobby" };
    snapState = null;
    if (v.s) {
      try { snapState = JSON.parse(v.s); } catch (e) { snapState = null; }
    }

    if (!v.stage || v.stage === "lobby") {
      welcomeShown = true;
      renderLobby();
    } else if (v.stage === "over" && snapState) {
      renderOver();
    } else if (snapState) {
      renderPlay();
    }
    lifeSync();
  });
}

/* Saved name for this room from our own vh-session or the hub's gn-last-room. */
function savedNameFor(c) {
  const keys = ["vh-session", "gn-last-room"];
  for (const key of keys) {
    try {
      const rec = JSON.parse(localStorage.getItem(key) || "null");
      if (rec && normalizeCode(rec.code) === c && (!rec.game || rec.game === "vault") && rec.name) {
        if (rec.uid && uid && rec.uid !== uid) continue;
        const n = cleanName(rec.name);
        if (n) return n;
      }
    } catch (e) {}
  }
  return "";
}

function renderLobby() {
  show(els.lobby, true);
  show(els.play, false);
  show(els.over, false);
  els.lobbyCode.textContent = "ROOM " + code;

  const players = (room && room.players) || {};
  const ids = Object.keys(players).sort().filter((k) => players[k] && players[k].name);
  const names = ids.map((k) => players[k].name);
  const hostId = (room && room.hostId) || "";
  els.lobbyRoster.innerHTML = ids.map((k) =>
    "<li>" + esc(players[k].name) + (k === hostId ? ' <span class="vh-host-pill">Host</span>' : "") + (k === uid ? ' <span class="vh-you-pill">You</span>' : "") + "</li>"
  ).join("");

  const host = isHost();
  show(els.lobbyHostBar, host);
  if (host) {
    els.hostStart.disabled = names.length < 2;
    els.lobbyNote.textContent = "You're the host. " + (names.length >= 2
      ? "Crew is ready! Tap Play below or press OK on the TV."
      : "Need at least 2 players to start Vault 1.");
  } else {
    const hostName = hostId && players[hostId] && players[hostId].name ? players[hostId].name : "";
    els.lobbyNote.textContent = (hostName ? (hostName + " is the host. ") : "") + "Waiting for the host or TV to start Vault 1.";
  }
  paintCfg();
}

function roomCfg() {
  const raw = room && room.vault && room.vault.cfg ? room.vault.cfg : {};
  return E && E.normCfg ? E.normCfg(raw) : { v: 5, relics: 1, t: 12 };
}

function paintCfg() {
  const cfg = roomCfg();
  const panel = els.lobbySettingsPanel;
  if (!panel) return;
  panel.querySelectorAll("[data-cfg]").forEach((btn) => {
    const parts = String(btn.getAttribute("data-cfg") || "").split(":");
    let on = false;
    if (parts[0] === "v") on = String(cfg.v) === parts[1];
    if (parts[0] === "t") on = String(cfg.t) === parts[1];
    if (parts[0] === "relics") on = String(cfg.relics) === parts[1];
    btn.classList.toggle("is-on", on);
    btn.disabled = !isHost();
  });
}

function writeCfg(partial) {
  if (!code || !isHost()) return;
  const cfg = Object.assign(roomCfg(), partial);
  const next = E && E.normCfg ? E.normCfg(cfg) : cfg;
  set(ref(db, "rooms/" + code + "/vault/cfg"), next).catch(() => {});
}

function toggleSettings(force) {
  const panel = els.lobbySettingsPanel;
  const btn = els.lobbySettings;
  if (!panel) return;
  const open = force === true || force === false ? force : panel.hasAttribute("hidden");
  show(panel, open);
  if (btn) btn.setAttribute("aria-expanded", open ? "true" : "false");
}

function relicValueOnFloor(s) {
  let v = 0;
  (s.floorRelics || []).forEach((r) => { v += r.val; });
  return v;
}

function lostRelicText(s) {
  const sum = s.lastVaultSummary;
  let names = sum && sum.lostRelics ? sum.lostRelics : null;
  if ((!names || !names.length) && (s.phase === "bust") && s.floorRelics && s.floorRelics.length) {
    names = s.floorRelics.map((r) => r.name);
  }
  return names && names.length && E.lostRelicNote ? E.lostRelicNote(names) : "";
}

function maybeWelcomeBack(s) {
  if (welcomeShown) return;
  welcomeShown = true;
  const me = s && s.players && s.players[uid];
  if (!me || !els.pWelcome) return;
  const msg = me.inVault
    ? ("Welcome back, " + me.name + " — your $" + me.bag + "M bag is intact")
    : ("Welcome back, " + me.name + " — your $" + me.bank + "M bank is safe");
  els.pWelcome.textContent = msg;
  show(els.pWelcome, true);
  if (welcomeTimer) clearTimeout(welcomeTimer);
  welcomeTimer = setTimeout(() => show(els.pWelcome, false), 4500);
}

function renderPlay() {
  maybeWelcomeBack(snapState);
  show(els.lobby, false);
  show(els.play, true);
  show(els.over, false);

  const s = snapState;
  const me = s.players && s.players[uid];
  els.pVault.textContent = "VAULT " + s.vault + "/" + s.maxVaults;
  els.pFloor.textContent = "FLOOR $" + s.floorLoot + "M";

  const bag = me ? me.bag : 0;
  const bank = me ? me.bank : 0;
  els.pBag.textContent = "$" + bag + "M";
  els.pBank.textContent = "$" + bank + "M";

  /* Active Traps strip */
  els.pTraps.innerHTML = E.TRAPS.map((tr) => {
    const warn = s.seenTraps && s.seenTraps.indexOf(tr.id) !== -1;
    return '<span class="vh-trap-pill' + (warn ? " is-warn" : "") + '">' + esc(tr.shortName) + "</span>";
  }).join("");

  /* Relics on floor */
  if (s.floorRelics && s.floorRelics.length) {
    const relStr = s.floorRelics.map((r) => r.name + " (+$" + r.val + "M)").join(", ");
    els.pRelicBanner.textContent = "FLOOR RELIC (SOLO BAIL ONLY): " + relStr;
    show(els.pRelicBanner, true);
  } else {
    show(els.pRelicBanner, false);
  }

  /* Current Card summary */
  const lc = s.lastCard;
  if (s.phase === "vaultEnd" && s.lastVaultSummary) {
    els.pCardKicker.textContent = s.lastVaultSummary.busted ? "VAULT BUSTED" : "VAULT COMPLETE";
    els.pCardText.textContent = (s.lastVaultSummary.busted
      ? (s.lastVaultSummary.trapName + " wiped unbanked bags!")
      : "Everyone escaped. Ready for the next vault.") +
      (lostRelicText(s) ? (" " + lostRelicText(s) + ".") : "");
  } else if (lc) {
    if (lc.kind === "loot") {
      els.pCardKicker.textContent = "LOOT $" + lc.val + "M";
      els.pCardText.textContent = lc.share === 0
        ? ("Too small to split — all $" + lc.val + "M goes to the floor")
        : ("+$" + lc.share + "M each" + (lc.rem ? (" · $" + lc.rem + "M to floor") : ""));
    } else if (lc.kind === "relic") {
      els.pCardKicker.textContent = "RELIC ON FLOOR";
      els.pCardText.textContent = lc.name + " (+$" + lc.val + "M if you bail alone!)";
    } else if (lc.kind === "trap" && !lc.bust) {
      els.pCardKicker.textContent = "TRAP WARNING";
      els.pCardText.textContent = lc.name + " spotted! A second one busts everyone inside.";
    } else {
      els.pCardKicker.textContent = "BUST!";
      els.pCardText.textContent = "Second " + lc.name + " — unbanked bags lost!";
    }
  } else {
    els.pCardKicker.textContent = "VAULT " + s.vault;
    els.pCardText.textContent = "Watch the TV for the first card...";
  }

  /* Timer */
  show(els.pTimer, s.phase === "choose" && s.deadline > 0);
  updatePhoneTimer();

  /* Choice vs Locked vs Escaped/Busted */
  const ch = room && room.vault && room.vault.ch && room.vault.ch[uid];
  const hasLocked = !!(ch && ch.t === s.turn && (ch.c === "stay" || ch.c === "bail"));
  const inVault = !!(me && me.inVault);

  if (s.phase === "choose" && inVault && !hasLocked) {
    show(els.pChoiceZone, true);
    show(els.pLockedBox, false);
    show(els.pOutBox, false);
    const hasFloor = s.floorLoot > 0;
    const hasRelic = !!(s.floorRelics && s.floorRelics.length);
    const inside = s.order.filter((k) => s.players[k] && s.players[k].inVault).length;
    const minSplit = Math.floor(s.floorLoot / Math.max(1, inside));
    const maxSplit = s.floorLoot;
    let bailText;
    if (hasFloor && inside > 1) {
      bailText = "Bank $" + bag + "M (+$" + minSplit + "M if all bail … +$" + maxSplit + "M if solo)";
      if (hasRelic) bailText += " + relic if solo";
    } else if (hasFloor) {
      bailText = "Bank $" + bag + "M (+$" + maxSplit + "M floor)";
      if (hasRelic) bailText += " + relic";
    } else if (hasRelic) {
      bailText = "Bank $" + bag + "M + relic if solo";
    } else {
      bailText = "Bank $" + bag + "M safely";
    }
    els.bailSub.textContent = bailText;
  } else if (s.phase === "choose" && inVault && hasLocked) {
    show(els.pChoiceZone, false);
    show(els.pLockedBox, true);
    show(els.pOutBox, false);
  } else if (!inVault) {
    show(els.pChoiceZone, false);
    show(els.pLockedBox, false);
    show(els.pOutBox, true);
    const busted = me && me.lastChoice === "bust";
    els.pOutBox.className = "vh-out-box" + (busted ? " is-bust" : "");
    els.pOutTitle.textContent = busted ? "BUSTED — BAG LOST" : "ESCAPED SAFELY";
    els.pOutSub.textContent = busted
      ? ("Safe bank: $" + bank + "M. Send a reaction to the TV:")
      : ("Safe bank: $" + bank + "M. Watch the greedy ones & react:");
    const vaultLive = s.phase !== "vaultEnd" && s.phase !== "bust";
    if (els.pCampStrip && (vaultLive || busted || s.phase === "vaultEnd")) {
      const inside = s.order.filter((k) => s.players[k] && s.players[k].inVault).length;
      const armed = (s.seenTraps || []).length;
      const rel = relicValueOnFloor(s);
      if (!vaultLive) {
        els.pCampStrip.textContent = s.vault >= s.maxVaults ? "All vaults closed — final payout loading" : "Vault closed — next vault loading";
      } else {
        els.pCampStrip.textContent = inside + " still inside · $" + s.floorLoot + "M on floor" +
          (rel ? (" + $" + rel + "M relic") : "") + " · " + armed + (armed === 1 ? " trap" : " traps") + " armed";
      }
      show(els.pCampStrip, true);
    } else {
      show(els.pCampStrip, false);
    }
    const lost = lostRelicText(s);
    if (els.pLostRelic) {
      els.pLostRelic.textContent = lost;
      show(els.pLostRelic, !!lost && (s.phase === "bust" || s.phase === "vaultEnd" || busted));
    }
  } else {
    show(els.pCampStrip, false);
    show(els.pChoiceZone, false);
    show(els.pLockedBox, false);
    show(els.pOutBox, false);
  }

  /* Host Next Vault button on vaultEnd */
  const canNext = isHost() && s.phase === "vaultEnd";
  show(els.playHostBar, canNext);
  if (canNext) {
    els.hostNext.textContent = s.vault >= s.maxVaults ? "Show Final Payout" : ("Crack Vault " + (s.vault + 1));
  }
}

function renderOver() {
  show(els.lobby, false);
  show(els.play, false);
  show(els.over, true);
  const st = (snapState && snapState.standings) || [];
  const rankOf = (p, i) => p.rank || (i + 1);
  const isTied = (p, i) => p.tied || st.some((q, j) => j !== i && q.bank === p.bank);
  const topCount = st.filter((p) => st.length && p.bank === st[0].bank).length;
  if (!st.length) els.overTitle.textContent = "Heist Complete";
  else if (topCount > 1) els.overTitle.textContent = "TIE! " + (E.joinNames ? E.joinNames(st.filter((p) => p.bank === st[0].bank).map((p) => p.name)) : "") + " — $" + st[0].bank + "M each";
  else els.overTitle.textContent = st[0].name + " Wins!";
  const myIdx = st.findIndex((p) => p.uid === uid);
  if (myIdx !== -1) {
    const r = rankOf(st[myIdx], myIdx);
    els.overMine.textContent = (isTied(st[myIdx], myIdx) ? ("You tied for #" + r) : ("You finished #" + r)) + " with $" + st[myIdx].bank + "M banked";
  } else {
    els.overMine.textContent = "";
  }
  els.overList.innerHTML = st.map((p, i) =>
    '<li class="' + (p.uid === uid ? "is-me" : "") + '"><span>#' + rankOf(p, i) + (isTied(p, i) ? " (Tied)" : "") + " " + esc(p.name) + "</span><b>$" + p.bank + "M</b></li>"
  ).join("");
  const overAwards = document.getElementById("over-awards");
  const overAwardsList = document.getElementById("over-awards-list");
  if (overAwards && overAwardsList) {
    const meRow = myIdx !== -1 ? st[myIdx] : null;
    const mine = meRow ? (snapState.awards || []).filter((a) => {
      const w = String(a.winner || "");
      return w === meRow.name || w.split(/, | & /).indexOf(meRow.name) !== -1;
    }) : [];
    overAwardsList.innerHTML = mine.map((a) =>
      '<div class="vh-over-award"><b>' + esc(a.title) + '</b><span>' + esc(a.detail) + "</span></div>"
    ).join("");
    show(overAwards, mine.length > 0);
  }
  show(els.overHostBar, isHost());
}

function updatePhoneTimer() {
  if (!snapState || snapState.phase !== "choose" || !snapState.deadline) return;
  const left = Math.max(0, Math.ceil((snapState.deadline - (Date.now() + serverOffset)) / 1000));
  els.pTimer.textContent = left + "s";
  els.pTimer.classList.toggle("is-low", left <= 5);
  if (els.pUrgency) {
    const choosing = !els.pChoiceZone.hasAttribute("hidden");
    const urgent = choosing && left <= 5;
    els.pUrgency.textContent = left + "s left — tap now or auto-STAY!";
    show(els.pUrgency, urgent);
  }
}

function esc(v) {
  return String(v == null ? "" : v).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
}

function bindEvents() {
  if (els.gateArt && E && E.svg) els.gateArt.innerHTML = E.svg.vaultDoor();

  els.joinForm.addEventListener("submit", (ev) => {
    ev.preventDefault();
    joinRoom(els.joinCode.value, els.joinName.value);
  });
  els.btnStay.addEventListener("click", () => sendChoice("stay"));
  els.btnBail.addEventListener("click", () => sendChoice("bail"));
  els.hostStart.addEventListener("click", () => sendCmd("start"));
  if (els.lobbySettings) els.lobbySettings.addEventListener("click", () => toggleSettings());
  if (els.lobbySettingsClose) els.lobbySettingsClose.addEventListener("click", () => toggleSettings(false));
  if (els.lobbySettingsPanel) {
    els.lobbySettingsPanel.addEventListener("click", (ev) => {
      const btn = ev.target.closest ? ev.target.closest("[data-cfg]") : null;
      if (!btn || !isHost()) return;
      const parts = String(btn.getAttribute("data-cfg") || "").split(":");
      const patch = {};
      if (parts[0] === "v") patch.v = parts[1] === "3" ? 3 : 5;
      if (parts[0] === "t") patch.t = parts[1] === "10" ? 10 : parts[1] === "15" ? 15 : 12;
      if (parts[0] === "relics") patch.relics = parts[1] === "0" ? 0 : 1;
      writeCfg(patch);
    });
  }
  els.hostNext.addEventListener("click", () => sendCmd("next"));
  els.hostAgain.addEventListener("click", () => sendCmd("again"));
  els.leaveBtn.addEventListener("click", async () => {
    await leaveRoom();
    location.href = "../../index.html";
  });
  const homeLink = document.querySelector('.game-bar-start a[href$="index.html"]');
  if (homeLink) {
    homeLink.addEventListener("click", (ev) => {
      if (!code || hopping || leaving) return;
      if (window.GnLife && window.GnLife.back && window.GnLife.back()) {
        ev.preventDefault();
        return;
      }
    });
  }

  document.querySelectorAll(".vh-rx-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const k = btn.getAttribute("data-rx");
      if (k) sendReaction(k);
    });
  });

  tickId = setInterval(updatePhoneTimer, 250);
}

async function boot() {
  bindEvents();
  onValue(ref(db, ".info/serverTimeOffset"), (snap) => {
    const v = snap.val();
    serverOffset = typeof v === "number" ? v : 0;
  });

  const user = await ensureUser().catch(() => null);
  if (!user) {
    setStatus("");
    setError("Could not sign in. Check your connection.");
    return;
  }
  uid = user.uid;

  const urlCode = normalizeCode(param("room") || param("code"));
  let urlName = cleanName(param("name") || displayName() || "");
  if (!urlName && urlCode.length === 4) urlName = savedNameFor(urlCode);
  if (urlName && els.joinName) els.joinName.value = urlName;

  if (urlCode.length === 4) {
    if (els.joinCode) els.joinCode.value = urlCode;
    if (urlName) {
      await joinRoom(urlCode, urlName);
      return;
    }
    setStatus("");
    show(els.gate, true);
    return;
  }

  if (wantsQuickHost()) {
    try {
      setStatus("Opening Vault Heist room...");
      const c = await createHostRoom(uid, "vault", INIT.vault || { vault: { stage: "lobby" } });
      await joinRoom(c, urlName || "Host");
      return;
    } catch (e) {
      setError(e.message || "Could not open room.");
    }
  }

  setStatus("");
  show(els.gate, true);
}

boot();
