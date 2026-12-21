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

function sendReaction(key) {
  if (!code || !uid) return;
  rxSeq += 1;
  set(ref(db, "rooms/" + code + "/vault/rx/" + uid), {
    k: key,
    n: rxSeq
  }).catch(() => {});
}

async function joinRoom(targetCode, rawName) {
  const c = normalizeCode(targetCode);
  const name = cleanName(rawName || displayName() || "") || "Player";
  if (c.length !== 4) { setError("Enter a 4-letter room code."); return false; }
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
    localStorage.setItem("gn-last-room", JSON.stringify({ code: c, game: "vault", name: name, at: Date.now() }));
  } catch (e) {}

  watchRoom(c);
  return true;
}

function watchRoom(targetCode) {
  if (unsub) { unsub(); unsub = null; }
  code = targetCode;
  setStatus("");
  show(els.gate, false);

  unsub = onValue(ref(db, "rooms/" + code), (snap) => {
    room = snap.val();
    if (!room) {
      setError("Room " + code + " closed.");
      show(els.lobby, false);
      show(els.play, false);
      show(els.over, false);
      show(els.gate, true);
      return;
    }
    if (room.game && room.game !== "vault" && window.HUB && window.HUB.hop) {
      const hopUrl = window.HUB.hop(room.game, location.href, code, displayName() || "", EMULATOR);
      if (hopUrl) { location.replace(hopUrl); return; }
    }
    if (window.GnHouse && room.house) window.GnHouse.adopt(room.house);

    const v = room.vault || { stage: "lobby" };
    snapState = null;
    if (v.s) {
      try { snapState = JSON.parse(v.s); } catch (e) { snapState = null; }
    }

    if (!v.stage || v.stage === "lobby") {
      renderLobby();
    } else if (v.stage === "over" && snapState) {
      renderOver();
    } else if (snapState) {
      renderPlay();
    }
  });
}

function renderLobby() {
  show(els.lobby, true);
  show(els.play, false);
  show(els.over, false);
  els.lobbyCode.textContent = "ROOM " + code;

  const players = (room && room.players) || {};
  const names = Object.keys(players).sort().map((k) => players[k] && players[k].name).filter(Boolean);
  els.lobbyRoster.innerHTML = names.map((n) => "<li>" + esc(n) + "</li>").join("");

  const host = isHost();
  show(els.lobbyHostBar, host);
  if (host) {
    els.hostStart.disabled = names.length < 2;
    els.lobbyNote.textContent = names.length >= 2
      ? "Crew is ready! Tap Start Heist below or press OK on the TV."
      : "Need at least 2 players to start Vault 1.";
  } else {
    els.lobbyNote.textContent = "Waiting for the host or TV to start Vault 1.";
  }
}

function renderPlay() {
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
    els.pCardText.textContent = s.lastVaultSummary.busted
      ? (s.lastVaultSummary.trapName + " wiped unbanked bags!")
      : "Everyone escaped. Ready for the next vault.";
  } else if (lc) {
    if (lc.kind === "loot") {
      els.pCardKicker.textContent = "LOOT $" + lc.val + "M";
      els.pCardText.textContent = "+$" + lc.share + "M each" + (lc.rem ? (" · $" + lc.rem + "M to floor") : "");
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
    const est = bag + s.floorLoot;
    els.bailSub.textContent = "Bank $" + bag + "M" + (s.floorLoot ? (" + floor (up to $" + est + "M)") : "");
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
  } else {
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
  els.overTitle.textContent = st.length ? (st[0].name + " Wins!") : "Heist Complete";
  const myIdx = st.findIndex((p) => p.uid === uid);
  if (myIdx !== -1) {
    els.overMine.textContent = "You finished #" + (myIdx + 1) + " with $" + st[myIdx].bank + "M banked";
  } else {
    els.overMine.textContent = "";
  }
  els.overList.innerHTML = st.map((p, i) =>
    '<li class="' + (p.uid === uid ? "is-me" : "") + '"><span>#' + (i + 1) + " " + esc(p.name) + "</span><b>$" + p.bank + "M</b></li>"
  ).join("");
  show(els.overHostBar, isHost());
}

function updatePhoneTimer() {
  if (!snapState || snapState.phase !== "choose" || !snapState.deadline) return;
  const left = Math.max(0, Math.ceil((snapState.deadline - (Date.now() + serverOffset)) / 1000));
  els.pTimer.textContent = left + "s";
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
  els.hostNext.addEventListener("click", () => sendCmd("next"));
  els.hostAgain.addEventListener("click", () => sendCmd("again"));
  els.leaveBtn.addEventListener("click", async () => {
    if (code && uid) {
      await remove(ref(db, "rooms/" + code + "/players/" + uid)).catch(() => {});
    }
    try { localStorage.removeItem("gn-last-room"); } catch (e) {}
    location.href = "../../index.html";
  });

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
  const urlName = cleanName(param("name") || displayName() || "");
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
