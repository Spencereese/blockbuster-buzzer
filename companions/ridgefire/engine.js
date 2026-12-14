/* Ridgefire: game simulation. The TV runs it (authoritative). ES5 only.
   World units: the view is 960 x 540. y grows downward.
   Players: run, jump, aim in 8 directions, fire. Hold down on the ground to
   lay flat, or to enter a pipe. Hold up at a door. Shared lives. A hit knocks
   a player down; a teammate standing close revives them. If everyone is down,
   one shared life is spent and everyone gets back up on solid ground.

   Stomps, bumpable blocks, pipes and hidden doors into short secret rooms. */
(function (root) {
  "use strict";

  var VIEW_W = 960, VIEW_H = 540;
  var GRAVITY = 1900;
  var RUN = 250;
  var JUMP_V = -760;
  var MAX_FALL = 1100;
  var PW = 30, PH = 54;
  var PRONE_H = 18;              /* lay flat: about a third of standing height */
  var CROUCH_H = PRONE_H;
  var SAFE_PAD = 40;
  var FIRE_GAP = { rifle: 0.17, spread: 0.3, laser: 0.11 };
  var BULLET_SPEED = 780;
  /* How a run scales with the players present when it starts.
     boss: walker HP. lives: shared pool. cap: at least lives + 3.
     turret and drone are the tough enemies. Grunts stay as they are. */
  var SCALE = [
    { n: 1, boss: 60, lives: 4, cap: 7, turret: 5, drone: 3 },
    { n: 2, boss: 100, lives: 5, cap: 8, turret: 6, drone: 4 },
    { n: 3, boss: 135, lives: 6, cap: 9, turret: 7, drone: 4 },
    { n: 4, boss: 165, lives: 7, cap: 10, turret: 8, drone: 5 }
  ];
  var START_LIVES = SCALE[0].lives;
  var MAX_LIVES = SCALE[3].cap;
  var CALL_GAP = 3.2;
  var CALL_HOLD = 1.8;
  var ZOOM_MAX = 1.22;
  /* Act gates are the later checkpoints. The walker is the third act. */
  var ACTS = [
    { n: 1, name: "First Ridge", at: 10840 },
    { n: 2, name: "Gun Line", at: 23000 },
    { n: 3, name: "The Walker", at: -1 }
  ];
  var REVIVE_RANGE = 64;
  var REVIVE_TIME = 1.6;
  var COLORS = ["#ff6a3d", "#36c5f0", "#9be15d", "#ffd23f"];
  var CAST = [
    { id: "ash", name: "Ash", color: "#ff6a3d", helm: 0, perk: "shield", perkName: "Starts shielded" },
    { id: "bolt", name: "Bolt", color: "#36c5f0", helm: 1, perk: "fast", perkName: "Faster shots" },
    { id: "nova", name: "Nova", color: "#9be15d", helm: 2, perk: "revive", perkName: "Quick rescue" },
    { id: "pike", name: "Pike", color: "#ffd23f", helm: 3, perk: "jump", perkName: "Higher jump" }
  ];
  var SAVE_WINDOW = 5;
  var DOWN_TOTAL = 7;
  var BUBBLE_SPEED = 130;
  var OFF_SCREEN = 3;
  var BLOCK = 32;

  /* ---------- zones ---------- */
  /* grounds: [x, width, top]. plats: [x, y, w].
     spawns: [x, kind, groundTop]. picks: [x, y, kind].
     blocks: [x, y, kind, item?]. kind brick | prize | metal.
     pipes: { x, y, dir: "down"|"up", to, tx, ty }.
     doors: { x, y, to, tx, ty }. */
  var MAIN = {
    name: "main",
    theme: "ridge",
    end: 28680,
    bossX: 27620,
    checkpoints: [0, 4780, 10840, 16400, 23000],
    grounds: [
      [0, 1880, 440],
      [2020, 1560, 440],
      [3720, 1100, 400],
      [4960, 1680, 440],
      [6800, 900, 400],
      [7860, 2100, 440],
      [10120, 1400, 400],
      [11680, 1600, 440],
      [13440, 1000, 400],
      [14600, 1800, 440],
      [16600, 1200, 400],
      [17960, 2000, 440],
      [20120, 1400, 400],
      [21680, 1800, 440],
      [23640, 1200, 400],
      [25000, 3680, 440]
    ],
    plats: [
      [1900, 400, 100], [3600, 360, 100], [4840, 360, 100], [6670, 360, 100],
      [7730, 360, 100], [9990, 360, 100], [11550, 360, 100], [13310, 360, 100],
      [14470, 360, 100], [16450, 360, 100], [17830, 360, 100], [19990, 360, 100],
      [21550, 360, 100], [23510, 360, 100], [24870, 360, 100],
      [520, 330, 180],
      [900, 250, 160],
      [1280, 330, 200],
      [2180, 330, 200],
      [2520, 240, 180],
      [2860, 160, 140],
      [3900, 290, 180],
      [4240, 200, 160],
      [5200, 330, 220],
      [5620, 240, 180],
      [6040, 330, 160],
      [7000, 290, 180],
      [7340, 200, 150],
      [8200, 330, 200],
      [8640, 240, 180],
      [9080, 160, 140],
      [9480, 330, 180],
      [10400, 290, 200],
      [10840, 200, 160],
      [12000, 330, 220],
      [12440, 240, 180],
      [12880, 160, 150],
      [13700, 290, 180],
      [14080, 200, 150],
      [15000, 330, 200],
      [15440, 240, 180],
      [15880, 160, 140],
      [16920, 290, 180],
      [17280, 200, 200],
      [17640, 160, 180],
      [18400, 330, 200],
      [18840, 240, 180],
      [18520, 320, 180],
      [20400, 290, 200],
      [20840, 200, 160],
      [22000, 330, 220],
      [22440, 240, 180],
      [22880, 160, 150],
      [23880, 290, 180],
      [24240, 200, 160],
      [25400, 330, 200],
      [25840, 240, 180],
      [27800, 320, 190],
      [28040, 210, 170],
      /* steps under climbs a full jump cannot clear in one go */
      [900, 340, 160],
      [4240, 310, 160],
      [5620, 350, 180],
      [8640, 350, 180],
      [9080, 340, 140], [9120, 230, 120],
      [10840, 310, 160],
      [12440, 350, 180],
      [12880, 340, 140], [12920, 230, 120],
      [14080, 310, 150],
      [15440, 350, 180],
      [15840, 340, 140], [15880, 240, 120],
      [17280, 310, 200],
      [17520, 200, 160],
      [20840, 310, 160],
      [22440, 350, 180],
      [22840, 340, 140], [22880, 240, 120],
      [25840, 350, 180],
      [2848, 250, 150],
      [24240, 310, 160]
    ],
    spawns: [
      [780, "grunt", 440], [1180, "runner", 440],
      [2280, "grunt", 440], [2560, "turret", 240], [2920, "drone", 140],
      [3860, "runner", 400], [4180, "grunt", 400], [4300, "turret", 200],
      [5300, "grunt", 440], [5480, "drone", 200], [5680, "turret", 240], [6100, "runner", 440],
      [7060, "runner", 400], [7380, "turret", 200], [7480, "grunt", 400],
      [8300, "grunt", 440], [8500, "drone", 200], [8720, "turret", 240], [9160, "drone", 140], [9520, "runner", 440],
      [10500, "grunt", 400], [10720, "turret", 290], [10900, "drone", 160], [11140, "runner", 400],
      [12100, "grunt", 440], [12320, "drone", 200], [12500, "turret", 240], [12920, "runner", 160],
      [13740, "runner", 400], [14120, "turret", 200], [14240, "grunt", 400],
      [15120, "grunt", 440], [15340, "drone", 200], [15520, "turret", 240], [15920, "drone", 140], [16140, "runner", 440],
      [17000, "grunt", 400], [17340, "turret", 200], [17700, "drone", 100],
      [18500, "grunt", 440], [18740, "drone", 200], [18920, "turret", 240], [19200, "runner", 440],
      [20480, "grunt", 400], [20720, "turret", 290], [20920, "drone", 160], [21200, "runner", 400],
      [22100, "grunt", 440], [22320, "drone", 200], [22520, "turret", 240], [22900, "runner", 160],
      [23920, "runner", 400], [24300, "turret", 200], [24420, "grunt", 400],
      [25500, "grunt", 440], [25740, "drone", 200], [25920, "turret", 240], [26200, "runner", 440], [26800, "grunt", 440]
    ],
    picks: [
      [1480, 380, "spread"],
      [2920, 120, "laser"],
      [6080, 280, "spread"],
      [7380, 168, "cage"],
      [9100, 120, "laser"],
      [12920, 120, "spread"],
      [18880, 190, "laser"],
      [22880, 120, "spread"],
      [25880, 190, "laser"],
      [24280, 168, "cage"]
    ],
    blocks: [
      /* intro prize: bump for a shield, teaches blocks */
      [980, 248, "prize", "shield"],
      [1012, 248, "brick"],
      [1044, 248, "brick"],
      /* stair of bricks toward a high plat */
      [2740, 408, "brick"], [2772, 408, "brick"], [2804, 408, "brick"],
      [2772, 376, "brick"], [2804, 376, "brick"],
      [2804, 344, "prize", "spread"],
      /* mid-path prizes */
      [5660, 208, "prize", "shield"],
      [8620, 208, "brick"], [8652, 208, "brick"], [8684, 208, "brick"],
      /* breakable wall hiding the vault door */
      [10140, 368, "brick"], [10140, 336, "brick"], [10140, 304, "brick"], [10140, 272, "brick"],
      [10172, 368, "brick"], [10172, 336, "brick"], [10172, 304, "metal"], [10172, 272, "brick"],
      [10204, 368, "brick"], [10204, 336, "brick"], [10204, 304, "brick"], [10204, 272, "brick"],
      /* late climb prizes */
      [15840, 128, "prize", "shield"],
      [17640, 88, "brick"],
      [22780, 128, "prize", "shield"],
      [25780, 208, "brick"], [25812, 208, "brick"]
    ],
    pipes: [
      /* first secret: plainly on the ridge so you try ducking in */
      { x: 1680, y: 376, dir: "down", to: "s1", tx: 80, ty: 386 },
      /* high hidden pipe into the life well */
      { x: 17680, y: 56, dir: "down", to: "s3", tx: 80, ty: 386 }
    ],
    doors: [
      /* behind the brick wall */
      { x: 10236, y: 320, to: "s2", tx: 80, ty: 386 }
    ],
    props: [520, 2380, 5100, 8400, 12200, 15100, 18480, 22200, 25600]
  };

  var S1 = {
    name: "s1",
    theme: "vault",
    end: 1400,
    bossX: null,
    checkpoints: [0],
    grounds: [[0, 1400, 440]],
    plats: [[360, 300, 180], [700, 220, 200], [1020, 300, 160]],
    spawns: [
      [400, "turret", 300], [760, "turret", 220], [1080, "grunt", 440], [520, "runner", 440]
    ],
    picks: [[1180, 250, "shield"]],
    blocks: [
      [300, 408, "brick"], [332, 408, "brick"], [900, 408, "prize", "spread"]
    ],
    pipes: [],
    doors: [
      { x: 48, y: 360, to: "main", tx: 1580, ty: 280 },
      { x: 1290, y: 360, to: "main", tx: 1840, ty: 280 }
    ],
    props: []
  };

  var S2 = {
    name: "s2",
    theme: "vault",
    end: 1680,
    bossX: null,
    checkpoints: [0],
    grounds: [[0, 720, 440], [880, 800, 440]],
    plats: [[200, 310, 160], [480, 230, 180], [940, 300, 200], [1280, 210, 180]],
    spawns: [
      [240, "runner", 440], [520, "drone", 200], [700, "grunt", 440],
      [1000, "turret", 300], [1320, "drone", 180], [1480, "runner", 440]
    ],
    picks: [[1400, 170, "spread"]],
    blocks: [
      [116, 408, "brick"], [640, 408, "metal"], [1240, 178, "prize", "laser"]
    ],
    pipes: [],
    doors: [
      { x: 48, y: 360, to: "main", tx: 10240, ty: 240 },
      { x: 1560, y: 360, to: "main", tx: 10360, ty: 240 }
    ],
    props: []
  };

  var S3 = {
    name: "s3",
    theme: "vault",
    end: 1800,
    bossX: null,
    checkpoints: [0],
    grounds: [[0, 520, 440], [680, 420, 400], [1260, 540, 440]],
    plats: [[260, 300, 140], [720, 280, 160], [980, 200, 160], [1340, 300, 180]],
    spawns: [
      [300, "turret", 300], [760, "turret", 280], [860, "drone", 240],
      [1020, "drone", 160], [1400, "grunt", 440], [1520, "runner", 440]
    ],
    picks: [[1480, 250, "cage"]],
    blocks: [
      [200, 408, "brick"], [232, 408, "prize", "shield"], [1100, 368, "brick"]
    ],
    pipes: [],
    doors: [
      { x: 48, y: 360, to: "main", tx: 17600, ty: 80 },
      { x: 1688, y: 360, to: "main", tx: 17700, ty: 80 }
    ],
    props: []
  };

  var ZONES = { main: MAIN, s1: S1, s2: S2, s3: S3 };

  function cloneBlocks(list) {
    var out = [], i, b;
    for (i = 0; i < list.length; i++) {
      b = list[i];
      out.push({ x: b[0], y: b[1], w: BLOCK, h: BLOCK, kind: b[2], item: b[3] || "", used: false, gone: false });
    }
    return out;
  }
  function clonePicks(list) {
    var out = [], i, p;
    for (i = 0; i < list.length; i++) {
      p = list[i];
      out.push({ x: p[0], y: p[1], kind: p[2], taken: false, bob: Math.random() * 6 });
    }
    return out;
  }

  function attachZone(S, z, reset) {
    S.zone = z.name;
    S.theme = z.theme;
    S.grounds = z.grounds;
    S.plats = z.plats;
    S.pipes = z.pipes;
    S.doors = z.doors;
    S.props = z.props;
    S.levelEnd = z.end;
    S.bossX = z.bossX;
    S.checkpoints = z.checkpoints;
    S.camMax = z.bossX != null ? z.bossX : Math.max(0, z.end - VIEW_W);
    if (reset || !S.zoneBag[z.name]) {
      S.zoneBag[z.name] = {
        spawned: {},
        picks: clonePicks(z.picks),
        blocks: cloneBlocks(z.blocks),
        enemies: []
      };
    }
    var bag = S.zoneBag[z.name];
    S.spawned = bag.spawned;
    S.picks = bag.picks;
    S.blocks = bag.blocks;
    S.enemies = bag.enemies;
    S.spawns = z.spawns;
  }

  function enterZone(S, name, px, py) {
    var z = ZONES[name];
    if (!z) return false;
    S.bullets = [];
    S.ebullets = [];
    S.boss = null;
    S.bossLock = false;
    attachZone(S, z, false);
    S.cam = 0;
    if (z.bossX == null) S.cam = 0;
    var i, p, base = nearestSafeX(S, px || 80);
    for (i = 0; i < S.players.length; i++) {
      p = S.players[i];
      var sx = nearestSafeX(S, base + i * 36);
      var gt = groundTopAt(sx + PW / 2, S);
      var feet = gt == null ? 440 : gt;
      p.x = sx;
      /* Keep a pop-out above the pipe when that landing is solid. */
      p.y = Math.min(typeof py === "number" ? py : feet - PH, feet - PH);
      p.vx = 0; p.vy = 0;
      p.pipeT = 0;
      p.onGround = false;
      p.safeX = sx;
    }
    S.cam = Math.max(0, Math.min(S.camMax, (base || 0) - 200));
    ev(S, "zone", px || 0, py || 0, name);
    return true;
  }

  function groundTopAtIn(grounds, x) {
    var i, g;
    for (i = 0; i < grounds.length; i++) {
      g = grounds[i];
      if (x >= g[0] && x <= g[0] + g[1]) return g[2];
    }
    return null;
  }
  function groundTopAt(x, S) {
    return groundTopAtIn((S && S.grounds) ? S.grounds : MAIN.grounds, x);
  }

  function groundSegAt(S, x) {
    var grounds = (S && S.grounds) ? S.grounds : MAIN.grounds;
    var i, g;
    for (i = 0; i < grounds.length; i++) {
      g = grounds[i];
      if (x >= g[0] && x <= g[0] + g[1]) return g;
    }
    return null;
  }

  /* Feet on one solid span, inset from both lips. */
  function standIsSafe(S, x) {
    if (!(x >= 0)) return false;
    var mid = groundSegAt(S, x + PW / 2);
    if (!mid) return false;
    return (x - SAFE_PAD) >= mid[0] && (x + PW + SAFE_PAD) <= mid[0] + mid[1];
  }

  function nearestSafeX(S, prefer) {
    var limit = (S && S.levelEnd) ? S.levelEnd : MAIN.end;
    var x = typeof prefer === "number" ? prefer : 80;
    if (standIsSafe(S, x)) return x;
    var step = 4, d;
    for (d = step; x - d >= 0; d += step) if (standIsSafe(S, x - d)) return x - d;
    for (d = step; x + d < limit - PW; d += step) if (standIsSafe(S, x + d)) return x + d;
    return 80;
  }

  function placeSafe(S, p, prefer) {
    var x = nearestSafeX(S, prefer);
    var g = groundTopAt(x + PW / 2, S);
    p.x = x;
    p.y = (g == null ? 440 : g) - PH;
    p.vx = 0;
    p.vy = 0;
    p.onGround = true;
    p.crouch = false;
    p.safeX = x;
  }

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  var AIM = [[1, 0], [0.7071, -0.7071], [0, -1], [-0.7071, -0.7071], [-1, 0], [-0.7071, 0.7071], [0, 1], [0.7071, 0.7071]];

  function aimFrom(sx, sy, face) {
    if (!sx && !sy) return face < 0 ? 4 : 0;
    if (sx > 0 && !sy) return 0;
    if (sx > 0 && sy < 0) return 1;
    if (!sx && sy < 0) return 2;
    if (sx < 0 && sy < 0) return 3;
    if (sx < 0 && !sy) return 4;
    if (sx < 0 && sy > 0) return 5;
    if (!sx && sy > 0) return 6;
    return 7;
  }

  function newPlayer(uid, slot) {
    return {
      uid: uid, slot: slot, x: 120 + slot * 50, y: 440 - PH, vx: 0, vy: 0,
      face: 1, aim: 0, onGround: true, crouch: false,
      down: false, gone: false, revive: 0, inv: 2.0,
      weapon: "rifle", lv: 1, cool: 0, run: 0, flash: 0,
      lastJd: 0, score: 0, active: true, shield: 0, pipeT: 0,
      safeX: 120 + slot * 50, who: "", name: "",
      downT: 0, lifeSpent: false, bub: false, out: false, offT: 0,
      stat: { kills: 0, revives: 0, downs: 0, left: 0, secrets: 0, boss: 0, picks: 0, frees: 0 },
      perked: false
    };
  }

  function create(seed) {
    var S = {
      t: 0, cam: 0, stage: "play",
      lives: START_LIVES,
      players: [],
      bullets: [],
      ebullets: [],
      enemies: [],
      picks: [],
      blocks: [],
      spawned: {},
      parts: [],
      boss: null, bossLock: false,
      scaled: null, maxLives: SCALE[0].cap, zoom: 1,
      banner: null, saidAt: -10,
      actSeen: 0, actCard: null, actSkip: false, pendingWin: false,
      checkpoint: 0,
      wipeT: 0,
      events: [],
      result: "",
      rng: seed || 12345,
      zone: "main",
      theme: "ridge",
      zoneBag: {},
      transit: 0
    };
    attachZone(S, MAIN, true);
    return S;
  }
  function rand(S) { S.rng = (S.rng * 1103515245 + 12345) & 0x7fffffff; return S.rng / 0x7fffffff; }

  function ev(S, k, x, y, extra) { S.events.push({ k: k, x: x, y: y, e: extra }); }

  function addPlayer(S, uid) {
    var i;
    for (i = 0; i < S.players.length; i++) if (S.players[i].uid === uid) { S.players[i].active = true; return S.players[i]; }
    if (S.players.length >= 4) return null;
    var used = {}, slot = 0;
    for (i = 0; i < S.players.length; i++) used[S.players[i].slot] = 1;
    while (used[slot]) slot++;
    var p = newPlayer(uid, slot);
    p.x = S.cam + 120 + slot * 40;
    if (!standIsSafe(S, p.x)) placeSafe(S, p, p.x);
    else {
      var top = groundTopAt(p.x + PW / 2, S);
      p.y = (top == null ? 440 : top) - PH;
      p.safeX = p.x;
    }
    S.players.push(p);
    return p;
  }
  function removePlayer(S, uid) {
    for (var i = 0; i < S.players.length; i++) if (S.players[i].uid === uid) { S.players.splice(i, 1); return; }
  }

  function liveBlocks(S) {
    var out = [], i, b;
    for (i = 0; i < S.blocks.length; i++) { b = S.blocks[i]; if (!b.gone) out.push(b); }
    return out;
  }

  function landOn(S, p, prevBottom, nx, ny) {
    var i, pl, b, top;
    if (p.vy >= 0) {
      for (i = 0; i < S.plats.length; i++) {
        pl = S.plats[i];
        if (nx + PW > pl[0] + 4 && nx < pl[0] + pl[2] - 4 && prevBottom <= pl[1] + 2 && ny + PH >= pl[1]) return pl[1];
      }
      var g = groundTopAt(nx + PW / 2, S);
      if (g != null && prevBottom <= g + 2 && ny + PH >= g) return g;
      var g2 = groundTopAt(nx + 4, S);
      if (g2 != null && prevBottom <= g2 + 2 && ny + PH >= g2) return g2;
      for (i = 0; i < S.blocks.length; i++) {
        b = S.blocks[i];
        if (b.gone) continue;
        if (nx + PW > b.x + 2 && nx < b.x + b.w - 2 && prevBottom <= b.y + 2 && ny + PH >= b.y) return b.y;
      }
      if (S.pipes) {
        for (i = 0; i < S.pipes.length; i++) {
          var box = pipeBox(S.pipes[i]);
          if (nx + PW > box.x + 4 && nx < box.x + box.w - 4 && prevBottom <= box.y + 2 && ny + PH >= box.y) return box.y;
        }
      }
    }
    return null;
  }

  function bumpBlock(S, b, p) {
    if (b.kind === "metal") { ev(S, "clink", b.x, b.y); return; }
    if (b.kind === "prize") {
      if (b.used) return;
      b.used = true;
      b.kind = "metal";
      if (b.item) spawnPick(S, b.x + 16, b.y - 28, b.item);
      ev(S, "prize", b.x, b.y, b.item);
      burst(S, b.x + 16, b.y, "#ffe58a", 8, 180);
      return;
    }
    if (b.kind === "brick") {
      b.gone = true;
      ev(S, "brick", b.x, b.y);
      burst(S, b.x + 16, b.y + 16, "#c07a48", 10, 220);
    }
  }

  function spawnPick(S, x, y, kind) {
    S.picks.push({ x: x, y: y, kind: kind, taken: false, bob: 0 });
  }

  function resolveX(S, p, prevX) {
    var i, b, box;
    for (i = 0; i < S.blocks.length; i++) {
      b = S.blocks[i];
      if (b.gone) continue;
      if (overlap(p.x + 2, p.y + 4, PW - 4, PH - 6, b.x, b.y, b.w, b.h)) {
        if (prevX + PW <= b.x + 2) p.x = b.x - PW;
        else if (prevX >= b.x + b.w - 2) p.x = b.x + b.w;
        p.vx = 0;
      }
    }
    if (!S.pipes) return;
    for (i = 0; i < S.pipes.length; i++) {
      box = pipeBox(S.pipes[i]);
      /* Standing on the lip is not a side hit. */
      if (p.y + PH <= box.y + 2) continue;
      if (overlap(p.x + 2, p.y + 6, PW - 4, PH - 10, box.x, box.y, box.w, box.h)) {
        if (prevX + PW <= box.x + 2) p.x = box.x - PW;
        else if (prevX >= box.x + box.w - 2) p.x = box.x + box.w;
        p.vx = 0;
      }
    }
  }

  function headBump(S, p, prevTop) {
    var i, b, top = p.y;
    if (p.vy >= 0) return;
    for (i = 0; i < S.blocks.length; i++) {
      b = S.blocks[i];
      if (b.gone) continue;
      if (p.x + PW > b.x + 2 && p.x < b.x + b.w - 2 && prevTop >= b.y + b.h - 2 && top <= b.y + b.h) {
        p.y = b.y + b.h;
        p.vy = 80;
        bumpBlock(S, b, p);
        return;
      }
    }
  }

  function pipeBox(pp) { return { x: pp.x, y: pp.y, w: 56, h: 64 }; }

  function tryEnter(S, p, inp, dt) {
    var i, pp, d, box;
    if (S.transit > 0) return false;
    /* pipes */
    for (i = 0; i < S.pipes.length; i++) {
      pp = S.pipes[i];
      box = pipeBox(pp);
      var onMouth = pp.dir === "down" && p.onGround && Math.abs(p.y + PH - box.y) < 4 && p.x + PW > box.x + 4 && p.x < box.x + box.w - 4;
      if (!onMouth && !overlap(p.x + 4, p.y + 8, PW - 8, PH - 8, box.x, box.y, box.w, box.h)) continue;
      if (pp.dir === "down" && p.onGround && inp.y > 0) {
        p.pipeT += dt;
        p.vx = 0;
        p.crouch = false;
        if (p.pipeT > 0.22) startTransit(S, pp.to, pp.tx, pp.ty, p);
        return true;
      }
      if (pp.dir === "up" && inp.y < 0) {
        p.pipeT += dt;
        p.vx = 0;
        if (p.pipeT > 0.18) startTransit(S, pp.to, pp.tx, pp.ty, p);
        return true;
      }
    }
    /* doors: hold up */
    for (i = 0; i < S.doors.length; i++) {
      d = S.doors[i];
      if (overlap(p.x + 2, p.y + 2, PW - 4, PH - 2, d.x, d.y, 52, 80) && inp.y < 0) {
        p.pipeT += dt;
        p.vx = 0;
        if (p.pipeT > 0.18) startTransit(S, d.to, d.tx, d.ty, p);
        return true;
      }
    }
    p.pipeT = 0;
    return false;
  }

  function startTransit(S, name, x, y, p) {
    S.transit = 0.45;
    S.transitTo = { name: name, x: x, y: y };
    ev(S, "pipe", x, y, name);
    if (p && name && name !== "main" && name !== S.zone) {
      statOf(p).secrets++;
      say(S, label(S, p) + " found a secret!", 3);
    }
  }

  function makeEnemy(S, kind, x, y) {
    var row = (S && S.scaled) || scaleRow(1);
    var e = { kind: kind, x: x, y: y, vx: 0, vy: 0, hp: 2, t: 0, cool: 1 + Math.random(), flash: 0, dead: false, face: -1 };
    if (kind === "grunt") { e.w = 34; e.h = 52; e.hp = 2; e.y = y - e.h; }
    if (kind === "runner") { e.w = 36; e.h = 40; e.hp = 1; e.y = y - e.h; }
    if (kind === "turret") { e.w = 48; e.h = 40; e.hp = row.turret; e.y = y - e.h; }
    if (kind === "drone") { e.w = 46; e.h = 30; e.hp = row.drone; e.baseY = y; }
    return e;
  }

  function nearestPlayer(S, x) {
    var best = null, bd = 1e9, i, p, d;
    for (i = 0; i < S.players.length; i++) {
      p = S.players[i];
      if (p.down || p.gone || !p.active) continue;
      d = Math.abs(p.x - x);
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }

  function shootAt(S, x, y, tx, ty, speed, kind) {
    var dx = tx - x, dy = ty - y, l = Math.sqrt(dx * dx + dy * dy) || 1;
    S.ebullets.push({ x: x, y: y, vx: dx / l * speed, vy: dy / l * speed, kind: kind || "orb", life: 4 });
  }

  function burst(S, x, y, color, n, power) {
    for (var i = 0; i < n; i++) {
      var a = rand(S) * Math.PI * 2, s = (0.3 + rand(S)) * (power || 220);
      S.parts.push({ x: x, y: y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 60, life: 0.35 + rand(S) * 0.35, max: 0.7, c: color, r: 3 + rand(S) * 5 });
    }
  }

  function hitPlayer(S, p) {
    if (p.inv > 0 || p.down || p.gone || p.bub || p.out) return;
    if (S.testTough) return;
    if (p.shield > 0) {
      p.shield -= 1;
      p.inv = 1.1;
      ev(S, "shield", p.x, p.y, p.slot);
      burst(S, p.x + PW / 2, p.y + PH / 2, "#7ee7ff", 12, 280);
      return;
    }
    p.down = true;
    p.revive = 0;
    p.downT = 0;
    p.lifeSpent = false;
    p.vy = -300;
    p.vx = -p.face * 80;
    statOf(p).downs++;
    dropLevel(p);
    ev(S, "down", p.x, p.y, p.slot);
    burst(S, p.x + PW / 2, p.y + PH / 2, COLORS[p.slot], 10, 260);
  }

  function overlap(ax, ay, aw, ah, bx, by, bw, bh) {
    return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
  }
  function nearBody(down, up) {
    var pad = up && up.who === "nova" ? 18 : 0;
    return overlap(down.x - pad, down.y - pad, PW + pad * 2, PH + pad * 2, up.x, up.y, PW, PH);
  }

  function applyPick(S, p, kind) {
    if (kind === "life") {
      var cap = S.maxLives || MAX_LIVES;
      if (S.lives < cap) S.lives++;
      ev(S, "life", p.x, p.y);
      var ri;
      for (ri = 0; ri < S.players.length; ri++) {
        if (S.players[ri].out) {
          S.players[ri].out = false;
          S.players[ri].active = true;
          beginBubble(S, S.players[ri]);
          break;
        }
      }
      return;
    }
    if (kind === "shield") {
      p.shield = 2;
      statOf(p).picks++;
      ev(S, "gotshield", p.x, p.y);
      say(S, "Shield up!", 2);
      return;
    }
    if (kind !== "spread" && kind !== "laser" && kind !== "rifle") return;
    statOf(p);
    statOf(p).picks++;
    if (p.weapon === kind) {
      if (p.lv < 3) {
        p.lv++;
        say(S, label(S, p) + " hit level " + p.lv + "!", 2);
      }
    } else {
      p.weapon = kind;
      p.lv = 1;
    }
  }

  function leadPlayer(S) {
    var best = null, i, p;
    for (i = 0; i < S.players.length; i++) {
      p = S.players[i];
      if (!p.active || p.down || p.out || p.bub) continue;
      if (!best || p.x > best.x) best = p;
    }
    return best;
  }

  function countUp(S) {
    var n = 0, i, p;
    for (i = 0; i < S.players.length; i++) {
      p = S.players[i];
      if (p.active && !p.down && !p.out && !p.bub) n++;
    }
    return n;
  }

  function beginBubble(S, p, why) {
    p.bub = true;
    p.down = false;
    p.out = false;
    p.vx = 0;
    p.vy = 0;
    p.inv = 99;
    p.x = (p.x < S.cam + VIEW_W * 0.5) ? S.cam - 40 : S.cam + VIEW_W + 40;
    p.y = 160;
    if (why === "left") {
      statOf(p).left++;
      var lead = leadPlayer(S);
      say(S, label(S, lead) + " left " + label(S, p) + " behind!", 3);
    }
  }

  function stepBubble(S, p, dt) {
    var leader = leadPlayer(S) || p;
    var dest = nearestSafeX(S, Math.max(8, leader.x - 48));
    var gt = groundTopAt(dest + PW / 2, S);
    var destY = (gt == null ? 440 : gt) - PH - 36;
    var dx = dest - p.x, dy = destY - p.y;
    var dist = Math.sqrt(dx * dx + dy * dy) || 1;
    var step = BUBBLE_SPEED * dt;
    p.inv = 99;
    if (dist <= step + 10) {
      placeSafe(S, p, dest);
      p.bub = false;
      p.down = false;
      p.downT = 0;
      p.inv = 1;
      ev(S, "revive", p.x, p.y, p.slot);
      return;
    }
    p.x += dx / dist * step;
    p.y += dy / dist * step;
  }

  function scaleRow(n) {
    if (n < 1) n = 1;
    if (n > SCALE.length) n = SCALE.length;
    return SCALE[n - 1];
  }
  function lockScale(S) {
    if (S.scaled) return S.scaled;
    var n = 0, i;
    for (i = 0; i < S.players.length; i++) if (S.players[i].active) n++;
    var row = scaleRow(n);
    S.scaled = row;
    S.lives = row.lives;
    S.maxLives = row.cap;
    return row;
  }
  function statOf(p) {
    if (!p.stat) p.stat = { kills: 0, revives: 0, downs: 0, left: 0, secrets: 0, boss: 0, picks: 0, frees: 0 };
    if (!p.lv) p.lv = 1;
    return p.stat;
  }
  function activeCount(S) {
    var n = 0, i;
    for (i = 0; i < S.players.length; i++) if (S.players[i].active) n++;
    return n;
  }
  function label(S, p) {
    if (!p) return "They";
    if (activeCount(S) < 2) return "You";
    if (p.name) return String(p.name).slice(0, 12);
    return "Scout";
  }
  function say(S, text, pri) {
    if (!text) return;
    pri = pri || 1;
    if (S.banner && S.banner.until > S.t) {
      if (pri <= S.banner.pri) return;
      if (S.t - S.banner.at < 0.9) return;
    } else if (S.saidAt != null && S.t - S.saidAt < CALL_GAP) return;
    S.banner = { text: text, until: S.t + CALL_HOLD, at: S.t, pri: pri };
    S.saidAt = S.t;
    ev(S, "call", 0, 0, text);
  }
  function noteLives(S) {
    if (S.lives === 1) say(S, "Last life!", 5);
  }
  function dropLevel(p) {
    statOf(p);
    if (p.lv > 1) { p.lv--; return; }
    if (p.weapon !== "rifle") { p.weapon = "rifle"; p.lv = 1; }
  }
  function gapFor(p) {
    var lv = p.lv || 1, g = 0.17;
    if (p.weapon === "rifle") g = lv >= 3 ? 0.08 : lv === 2 ? 0.12 : 0.17;
    else if (p.weapon === "spread") g = lv >= 3 ? 0.24 : lv === 2 ? 0.27 : 0.3;
    else if (p.weapon === "laser") g = lv >= 3 ? 0.09 : 0.11;
    if (p.who === "bolt") g *= 0.85;
    return g;
  }
  function jumpV(p) {
    if (p && p.who === "pike") return JUMP_V * 1.12;
    return JUMP_V;
  }
  function applyPerk(p) {
    if (!p || p.perked || !p.who) return;
    p.perked = true;
    if (p.who === "ash" && !(p.shield > 0)) p.shield = 1;
  }
  function viewWidth(S) { return VIEW_W * (S.zoom || 1); }
  function freeBuddy(S, p) {
    var cap = S.maxLives || MAX_LIVES;
    if (S.lives < cap) S.lives++;
    statOf(p).frees++;
    say(S, label(S, p) + " freed a buddy!", 4);
    ev(S, "life", p.x, p.y);
  }
  function awardRows(S) {
    var rows = [], i, p;
    for (i = 0; i < S.players.length; i++) {
      p = S.players[i];
      if (!p.active && !p.out) continue;
      rows.push({ name: p.name || "Scout", slot: p.slot, who: p.who || "", stat: p.stat, score: p.score || 0 });
    }
    return rows;
  }
  function openAct(S, act) {
    var rows = awardRows(S);
    var pack = awardsFor(rows);
    S.actCard = { n: act.n, name: act.name, t: 3, awards: pack.awards.slice(0, 2), rows: rows };
    ev(S, "act", 0, 0, act.name);
  }
  function maybeAct(S) {
    if (S.zone !== "main" || S.actCard || !S.checkpoints) return;
    var i;
    for (i = 0; i < ACTS.length; i++) {
      if (ACTS[i].at < 0) continue;
      if ((S.actSeen || 0) < ACTS[i].n && S.cam >= ACTS[i].at - 20) {
        S.actSeen = ACTS[i].n;
        openAct(S, ACTS[i]);
        return;
      }
    }
  }
  function skipAct(S) { if (S) S.actSkip = true; }
  function updateZoom(S, dt) {
    var minX = 1e9, maxX = -1e9, n = 0, i, p, span, want, z;
    for (i = 0; i < S.players.length; i++) {
      p = S.players[i];
      if (!p.active || p.down || p.out || p.bub) continue;
      if (p.x < minX) minX = p.x;
      if (p.x + PW > maxX) maxX = p.x + PW;
      n++;
    }
    want = 1;
    if (n >= 2) {
      span = maxX - minX;
      if (span > VIEW_W * 0.58) want = span / (VIEW_W * 0.58);
      if (want > ZOOM_MAX) want = ZOOM_MAX;
      if (want < 1) want = 1;
    }
    z = S.zoom || 1;
    z += (want - z) * Math.min(1, dt * 2.4);
    if (Math.abs(z - want) < 0.004) z = want;
    S.zoom = z;
  }
  /* Jackbox-style end cards. Solo gets one personal line. A group gets
     up to four, preferring a different soldier for each. */
  function awardsFor(rows) {
    rows = rows || [];
    function st(r, key) { return (r.stat && r.stat[key]) || 0; }
    function top(key, minV) {
      var best = null, i, v, tie;
      for (i = 0; i < rows.length; i++) {
        v = st(rows[i], key);
        if (v < minV) continue;
        if (!best || v > best.v) best = { row: rows[i], v: v, tie: false };
        else if (v === best.v) best.tie = true;
      }
      return best;
    }
    if (rows.length <= 1) {
      var one = rows[0];
      var s = one ? one.stat : null;
      var bits = [];
      if (s && s.kills) bits.push(s.kills + " dropped");
      if (s && s.secrets) bits.push(s.secrets + (s.secrets === 1 ? " secret" : " secrets"));
      if (s && s.boss) bits.push(s.boss + " on the walker");
      if (s && s.revives) bits.push(s.revives + (s.revives === 1 ? " rescue" : " rescues"));
      if (s && s.frees) bits.push(s.frees + (s.frees === 1 ? " buddy" : " buddies"));
      var summary = bits.length ? bits.join(". ") + "." : "You held the ridge.";
      var title = "Ridge Walker";
      if (s && s.secrets > 0 && s.secrets >= (s.kills || 0)) title = "Treasure Hunter";
      else if (s && s.boss > 0) title = "Boss Breaker";
      else if (s && s.kills > 0) title = "Sharpshooter";
      return {
        solo: true,
        summary: summary,
        awards: one ? [{ id: "solo", title: title, name: one.name, slot: one.slot, who: one.who || "", blurb: summary }] : []
      };
    }
    var specs = [
      { id: "rescuer", title: "Rescuer", key: "revives", min: 1 },
      { id: "liberator", title: "Liberator", key: "frees", min: 1 },
      { id: "breaker", title: "Boss Breaker", key: "boss", min: 1 },
      { id: "hunter", title: "Treasure Hunter", key: "secrets", min: 1 },
      { id: "left", title: "Most Left Behind", key: "left", min: 1 }
    ];
    var used = {}, out = [], i, spec, win, j, alt, v;
    function push(id, title, row) {
      out.push({ id: id, title: title, name: row.name, slot: row.slot, who: row.who || "", blurb: "" });
      used[row.slot] = 1;
    }
    for (i = 0; i < specs.length && out.length < 4; i++) {
      spec = specs[i];
      win = top(spec.key, spec.min);
      if (!win || win.tie) continue;
      if (used[win.row.slot]) {
        alt = null;
        for (j = 0; j < rows.length; j++) {
          if (used[rows[j].slot]) continue;
          v = st(rows[j], spec.key);
          if (v < spec.min) continue;
          if (!alt || v > alt.v) alt = { row: rows[j], v: v };
        }
        if (alt) win = alt;
      }
      push(spec.id, spec.title, win.row);
    }
    var wolf = null, wk = -1, wr = 99, kills, rev;
    for (i = 0; i < rows.length; i++) {
      kills = st(rows[i], "kills");
      rev = st(rows[i], "revives");
      if (kills < 1) continue;
      if (!wolf || rev < wr || (rev === wr && kills > wk)) { wolf = rows[i]; wr = rev; wk = kills; }
    }
    if (wolf && out.length < 4 && wr === 0) {
      push("lone", "Lone Wolf", wolf);
    }
    return { solo: false, summary: "", awards: out };
  }

  function makeBoss(S) {
    var bx = S.bossX || MAIN.bossX;
    var hp = (S.scaled || scaleRow(1)).boss;
    return { x: bx + 700, y: 440 - 250, w: 230, h: 250, hp: hp, max: hp, t: 0, cool: 1.6, phase: 1, flash: 0, dead: false, step: 0, beam: 0, beamY: 0, intro: 2.2, slam: 0 };
  }

  /* ---------- step ---------- */
  function step(S, inputs, dt) {
    if (S.stage !== "play") return;
    if (dt > 0.05) dt = 0.05;
    S.t += dt;
    if (!S.scaled && S.players.length) lockScale(S);
    if (S.actCard) {
      if (S.actSkip || S.actCard.t <= 0) {
        S.actCard = null;
        S.actSkip = false;
        if (S.pendingWin && S.stage === "play") {
          S.pendingWin = false;
          S.stage = "over";
          S.result = "win";
          ev(S, "win", 0, 0);
        }
      } else S.actCard.t -= dt;
      if (S.actCard) return;
    }
    var i, j, p, e, b;

    if (S.transit > 0) {
      S.transit -= dt;
      if (S.transit <= 0 && S.transitTo) {
        var tr = S.transitTo; S.transitTo = null;
        enterZone(S, tr.name, tr.x, tr.y);
      }
      return;
    }

    var standing = 0, anyActive = 0;
    for (i = 0; i < S.players.length; i++) {
      p = S.players[i];
      if (!p.active) continue;
      anyActive++;
      var inp = inputs[p.uid] || { x: 0, y: 0, j: 0, jd: 0 };
      applyPerk(p);
      if (p.inv > 0 && p.inv < 90) p.inv -= dt;
      if (p.flash > 0) p.flash -= dt;
      if (p.cool > 0) p.cool -= dt;

      if (p.bub) {
        stepBubble(S, p, dt);
        continue;
      }
      if (p.out) continue;

      if (p.down) {
        p.vy += GRAVITY * dt;
        var pb = p.y + PH;
        p.y += p.vy * dt;
        p.x += p.vx * dt;
        p.vx *= 0.9;
        var lt = landOn(S, p, pb, p.x, p.y, dt);
        if (lt != null) { p.y = lt - PH; p.vy = 0; }
        if (p.y > VIEW_H + 80) {
          placeSafe(S, p, p.safeX != null ? p.safeX : p.x);
          p.down = true;
        }
        /* Shared pool. A touch inside the window spends nothing. Solo uses the team wipe. */
        if (countUp(S) > 0) {
          var touched = false;
          for (j = 0; j < S.players.length; j++) {
            var q = S.players[j];
            if (q === p || q.down || q.out || q.bub || !q.active) continue;
            if (nearBody(p, q)) touched = true;
          }
          if (touched && p.downT < SAVE_WINDOW) {
            var saver = null;
            for (j = 0; j < S.players.length; j++) {
              var qq = S.players[j];
              if (qq === p || qq.down || qq.out || qq.bub || !qq.active) continue;
              if (nearBody(p, qq)) saver = qq;
            }
            p.down = false; p.downT = 0; p.lifeSpent = false; p.revive = 0; p.inv = 2;
            if (saver) {
              statOf(saver).revives++;
              saver.score += 200;
              say(S, label(S, saver) + " to the rescue!", 4);
            }
            ev(S, "revive", p.x, p.y, p.slot);
            standing++;
            continue;
          }
          p.downT = (p.downT || 0) + dt;
          if (p.downT >= SAVE_WINDOW && !p.lifeSpent) {
            p.lifeSpent = true;
            if (S.lives > 0) S.lives--;
            noteLives(S);
            if (S.lives <= 0) {
              S.lives = 0;
              p.out = true;
              p.down = false;
              continue;
            }
          }
          if (p.downT >= DOWN_TOTAL && !p.out) beginBubble(S, p);
        }
        continue;
      }
      standing++;

      var sx = inp.x | 0, sy = inp.y | 0;
      /* A pipe mouth or a door wins over lying flat. */
      if (tryEnter(S, p, inp, dt)) {
        if (sx) p.face = sx;
        p.crouch = false;
        p.vx = 0;
        continue;
      }
      p.crouch = sy > 0 && p.onGround;
      if (sx) p.face = sx;
      if (p.crouch) {
        p.aim = p.face < 0 ? 4 : 0;
        p.vx = 0;
      } else {
        p.aim = aimFrom(sx, sy, p.face);
        p.vx = sx * RUN;
      }
      if (sx && p.onGround && !p.crouch) p.run += dt * 12; else if (!sx) p.run = 0;

      var jd = inp.jd || 0;
      if (jd !== p.lastJd) {
        if (jd > p.lastJd && p.onGround) {
          p.vy = jumpV(p);
          p.onGround = false;
          ev(S, "jump", p.x, p.y + PH, p.slot);
        }
        p.lastJd = jd;
      }
      if (!inp.j && p.vy < -260) p.vy = -260;

      p.vy += GRAVITY * dt;
      if (p.vy > MAX_FALL) p.vy = MAX_FALL;
      var prevBottom = p.y + PH;
      var prevTop = p.y;
      var prevX = p.x;
      p.x += p.vx * dt;
      var leftWall = 6, rightWall = (S.bossLock && S.bossX != null) ? S.bossX + VIEW_W - PW - 6 : S.levelEnd - PW;
      if (S.bossLock && S.boss && !S.boss.dead) rightWall = Math.min(rightWall, S.boss.x - PW + 4);
      var unclamped = p.x;
      p.x = clamp(p.x, leftWall, rightWall);
      if (p.x > unclamped && !standIsSafe(S, p.x) && (standIsSafe(S, unclamped) || p.inv > 0)) p.x = unclamped;
      resolveX(S, p, prevX);
      p.y += p.vy * dt;
      headBump(S, p, prevTop);
      var top = landOn(S, p, prevBottom, p.x, p.y, dt);
      if (top != null) { p.y = top - PH; p.vy = 0; p.onGround = true; }
      else if (p.vy !== 0) p.onGround = false;
      else {
        var g = groundTopAt(p.x + PW / 2, S);
        var onPlat = false;
        for (j = 0; j < S.plats.length; j++) {
          var pl = S.plats[j];
          if (p.x + PW > pl[0] + 4 && p.x < pl[0] + pl[2] - 4 && Math.abs(p.y + PH - pl[1]) < 2) onPlat = true;
        }
        for (j = 0; !onPlat && j < S.blocks.length; j++) {
          var bb = S.blocks[j];
          if (!bb.gone && p.x + PW > bb.x + 2 && p.x < bb.x + bb.w - 2 && Math.abs(p.y + PH - bb.y) < 2) onPlat = true;
        }
        if (S.pipes) {
          for (j = 0; !onPlat && j < S.pipes.length; j++) {
            var pbox = pipeBox(S.pipes[j]);
            if (p.x + PW > pbox.x + 4 && p.x < pbox.x + pbox.w - 4 && Math.abs(p.y + PH - pbox.y) < 2) onPlat = true;
          }
        }
        if (!onPlat && (g == null || Math.abs(p.y + PH - g) > 2)) p.onGround = false;
      }
      if (p.onGround && standIsSafe(S, p.x)) p.safeX = p.x;
      if (p.y > VIEW_H + 60) {
        var back = p.safeX != null ? p.safeX : ((S.checkpoints && S.checkpoints[S.checkpoint]) || 0);
        if (p.inv > 0) {
          placeSafe(S, p, back);
          p.down = false;
          continue;
        }
        placeSafe(S, p, back);
        p.down = true;
        p.revive = 0;
        ev(S, "down", p.x, p.y, p.slot);
        continue;
      }

      if (inp.f && p.cool <= 0 && !p.bub) {
        fire(S, p);
        p.cool = gapFor(p);
      }
      /* Left behind the leader: a slow bubble after a few seconds off screen. */
      var leadNow = leadPlayer(S);
      if (leadNow && leadNow !== p && countUp(S) > 1) {
        var off = (p.x + PW < S.cam - 8) || (p.x > S.cam + viewWidth(S) + 8);
        if (off) p.offT = (p.offT || 0) + dt;
        else p.offT = 0;
        if (p.offT >= OFF_SCREEN) beginBubble(S, p, "left");
      } else p.offT = 0;
    }

    var bubbling = false;
    for (i = 0; i < S.players.length; i++) if (S.players[i].bub) bubbling = true;
    if (anyActive && standing === 0 && !bubbling) {
      S.wipeT += dt;
      if (S.wipeT > 1.6) {
        S.wipeT = 0;
        S.lives--;
        noteLives(S);
        if (S.lives <= 0) {
          S.lives = 0;
          S.stage = "over"; S.result = "lose";
          ev(S, "lose", 0, 0);
        } else {
          var fromSecret = S.zone !== "main";
          if (fromSecret) {
            for (i = 0; i < S.players.length; i++) S.players[i].safeX = null;
            enterZone(S, "main", 120, 200);
            for (i = 0; i < S.players.length; i++) S.players[i].safeX = null;
          }
          if (S.checkpoint >= S.checkpoints.length) S.checkpoint = Math.max(0, S.checkpoints.length - 1);
          var cx = S.checkpoints[S.checkpoint] || 0;
          var anchor = nearestSafeX(S, S.bossLock && S.bossX != null ? S.bossX + 120 : cx);
          var taken = [];
          var minX = 1e9;
          for (i = 0; i < S.players.length; i++) {
            p = S.players[i];
            if (!p.active || p.out) continue;
            p.bub = false;
            var prefer = (!fromSecret && p.safeX != null && standIsSafe(S, p.safeX)) ? p.safeX : anchor;
            var sxn = nearestSafeX(S, prefer);
            var nudge = 0, k;
            while (nudge < 6) {
              var clash = false;
              for (k = 0; k < taken.length; k++) if (Math.abs(taken[k] - sxn) < 28) clash = true;
              if (!clash) break;
              var alt = nearestSafeX(S, sxn + 40);
              if (!standIsSafe(S, alt) || alt <= sxn) break;
              sxn = alt;
              nudge++;
            }
            taken.push(sxn);
            placeSafe(S, p, sxn);
            p.down = false;
            p.revive = 0;
            p.inv = 2;
            p.crouch = false;
            p.weapon = "rifle";
            p.lv = 1;
            p.shield = 0;
            if (p.x < minX) minX = p.x;
          }
          if (!S.bossLock && minX < 1e9) {
            var backCam = Math.max(0, minX - 220);
            if (S.cam > backCam) S.cam = backCam;
          }
          ev(S, "respawn", 0, 0);
        }
      }
    } else S.wipeT = 0;

    /* camera follows the leader, and scrolls back when everyone goes back */
    if (!S.bossLock) {
      var leadP = leadPlayer(S);
      if (!leadP) {
        for (i = 0; i < S.players.length; i++) {
          p = S.players[i];
          if (p.active && !p.out && (!leadP || p.x > leadP.x)) leadP = p;
        }
      }
      updateZoom(S, dt);
      if (leadP) {
        var vis = viewWidth(S);
        var bias = S.zoom > 1.04 ? 0.5 : 0.42;
        var want = leadP.x - vis * bias;
        var maxStep = 640 * dt;
        if (want > S.cam) S.cam = Math.min(want, S.cam + maxStep);
        else S.cam = Math.max(want, S.cam - maxStep);
      }
      S.cam = clamp(S.cam, 0, S.camMax);
      maybeAct(S);
      if (S.zone === "main" && S.bossX != null && S.cam >= S.bossX - 1) {
        S.bossLock = true;
        S.cam = S.bossX;
        S.boss = makeBoss(S);
        ev(S, "boss", 0, 0);
      }
      for (i = 0; i < S.checkpoints.length; i++) if (S.cam >= S.checkpoints[i] && i > S.checkpoint) S.checkpoint = i;
    }

    /* spawn enemies as the camera reaches them */
    for (i = 0; i < S.spawns.length; i++) {
      if (S.spawned[i]) continue;
      var sp = S.spawns[i];
      if (sp[0] < S.cam + viewWidth(S) + 80 && sp[0] > S.cam - 100) {
        S.spawned[i] = 1;
        S.enemies.push(makeEnemy(S, sp[1], sp[0], sp[2]));
      }
    }

    /* enemies */
    for (i = S.enemies.length - 1; i >= 0; i--) {
      e = S.enemies[i];
      e.t += dt;
      if (e.flash > 0) e.flash -= dt;
      var tgt = nearestPlayer(S, e.x);
      if (e.kind === "grunt" || e.kind === "runner") {
        var spd = e.kind === "runner" ? 170 : 70;
        if (tgt) e.face = tgt.x < e.x ? -1 : 1;
        var nx = e.x + e.face * spd * dt;
        var pipeBlock = false, pi, pbox2;
        if (S.pipes) {
          for (pi = 0; pi < S.pipes.length; pi++) {
            pbox2 = pipeBox(S.pipes[pi]);
            if (overlap(nx, e.y, e.w, e.h, pbox2.x, pbox2.y, pbox2.w, pbox2.h)) pipeBlock = true;
          }
        }
        if (!pipeBlock && groundTopAt(nx + e.w / 2, S) != null) e.x = nx;
        else if (pipeBlock) e.face *= -1;
        var gy = groundTopAt(e.x + e.w / 2, S);
        if (gy != null) e.y = gy - e.h;
        e.cool -= dt;
        if (e.kind === "grunt" && tgt && e.cool <= 0 && Math.abs(tgt.x - e.x) < 700) {
          e.cool = 2.2 + rand(S) * 1.2;
          shootAt(S, e.x + e.w / 2 + e.face * 20, e.y + 18, tgt.x + PW / 2, tgt.y + 22, 330);
        }
      } else if (e.kind === "turret") {
        e.cool -= dt;
        if (tgt && e.cool <= 0) {
          e.cool = 2.4 + rand(S);
          shootAt(S, e.x + e.w / 2, e.y + 10, tgt.x + PW / 2, tgt.y + 20, 300);
        }
      } else if (e.kind === "drone") {
        e.x -= 60 * dt;
        e.y = e.baseY + Math.sin(e.t * 2.2) * 26;
        e.cool -= dt;
        if (tgt && e.cool <= 0 && Math.abs(tgt.x - e.x) < 500) {
          e.cool = 2.6 + rand(S);
          S.ebullets.push({ x: e.x + e.w / 2, y: e.y + e.h, vx: 0, vy: 260, kind: "bomb", life: 4 });
        }
      }
      if (e.x < S.cam - 200) { S.enemies.splice(i, 1); continue; }
      for (j = 0; j < S.players.length; j++) {
        p = S.players[j];
        if (!p.active || p.down) continue;
        var hbE = p.crouch ? { x: p.x + 4, y: p.y + (PH - PRONE_H), w: PW - 8, h: PRONE_H - 4 } : { x: p.x + 4, y: p.y + 4, w: PW - 8, h: PH - 6 };
        if (!overlap(hbE.x, hbE.y, hbE.w, hbE.h, e.x, e.y, e.w, e.h)) continue;
        /* Mario stomp: falling onto their head */
        if (p.vy > 80 && p.y + PH < e.y + e.h * 0.55) {
          e.hp -= 2; e.flash = 0.1;
          p.vy = -520;
          ev(S, "stomp", e.x, e.y);
          say(S, label(S, p) + " stomped it!", 2);
          burst(S, e.x + e.w / 2, e.y, "#fff1b0", 8, 200);
          if (e.hp <= 0) {
            burst(S, e.x + e.w / 2, e.y + e.h / 2, "#ffb347", 14, 300);
            ev(S, "boom", e.x, e.y);
            statOf(p).kills++;
            p.score += 150;
            S.enemies.splice(i, 1);
          }
        } else hitPlayer(S, p);
      }
    }

    if (S.boss && !S.boss.dead) stepBoss(S, dt);

    /* player bullets */
    for (i = S.bullets.length - 1; i >= 0; i--) {
      b = S.bullets[i];
      b.x += b.vx * dt; b.y += b.vy * dt;
      b.life -= dt;
      var gone = b.life <= 0 || b.x < S.cam - 80 || b.x > S.cam + viewWidth(S) + 80 || b.y < -40 || b.y > VIEW_H + 80;
      if (!gone) {
        var gt2 = groundTopAt(b.x, S);
        if (gt2 != null && b.y > gt2 && b.vy > 0) gone = true;
      }
      for (j = 0; !gone && j < S.blocks.length; j++) {
        var blk = S.blocks[j];
        if (blk.gone) continue;
        if (overlap(b.x - 4, b.y - 4, 8, 8, blk.x, blk.y, blk.w, blk.h)) {
          if (blk.kind === "brick") bumpBlock(S, blk, S.players[b.owner] || S.players[0]);
          else if (blk.kind === "prize") bumpBlock(S, blk, S.players[b.owner] || S.players[0]);
          if (!b.pierce) gone = true;
        }
      }
      for (j = 0; !gone && j < S.enemies.length; j++) {
        e = S.enemies[j];
        if (b.hit && b.hit[j]) continue;
        if (overlap(b.x - 4, b.y - 4, 8, 8, e.x, e.y, e.w, e.h)) {
          e.hp -= b.dmg; e.flash = 0.08;
          burst(S, b.x, b.y, "#fff1b0", 3, 120);
          if (e.hp <= 0) {
            burst(S, e.x + e.w / 2, e.y + e.h / 2, "#ffb347", 14, 300);
            ev(S, "boom", e.x, e.y);
            if (S.players[b.owner]) {
              statOf(S.players[b.owner]).kills++;
              S.players[b.owner].score += 100;
            }
            S.enemies.splice(j, 1);
          }
          if (!b.pierce) gone = true;
        }
      }
      if (!gone) {
        for (j = 0; j < S.picks.length; j++) {
          var cg = S.picks[j];
          if (cg.taken || cg.kind !== "cage") continue;
          if (overlap(b.x - 6, b.y - 6, 12, 12, cg.x - 16, cg.y - 20, 32, 40)) {
            cg.taken = true;
            if (S.players[b.owner]) freeBuddy(S, S.players[b.owner]);
            if (!b.pierce) gone = true;
          }
        }
      }
      var bo = S.boss;
      if (!gone && bo && !bo.dead && bo.intro <= 0) {
        var cx2 = bo.x + bo.w * 0.5, cy2 = bo.y + 40;
        if (overlap(b.x - 4, b.y - 4, 8, 8, cx2 - 62, cy2 - 80, 124, 160)) {
          if (!(bo.hurtT > 0)) {
            var hit = b.dmg * (bo.weak > 0 ? 2 : 1);
            bo.hp -= hit;
            bo.hurtT = bo.weak > 0 ? 0.1 : 0.2;
            if (S.players[b.owner]) statOf(S.players[b.owner]).boss += hit;
          }
          bo.flash = 0.08;
          burst(S, b.x, b.y, bo.weak > 0 ? "#ffe27a" : "#9ff3ff", 3, 120);
          if (bo.hp <= 0) {
            bo.dead = true;
            for (var k = 0; k < 6; k++) burst(S, bo.x + rand(S) * bo.w, bo.y + rand(S) * bo.h, k % 2 ? "#ffb347" : "#fff1b0", 16, 380);
            ev(S, "bossdead", 0, 0);
            S.winT = 3.2;
          }
          if (!b.pierce) gone = true;
        } else if (overlap(b.x - 4, b.y - 4, 8, 8, bo.x, bo.y + 120, bo.w, bo.h - 120)) {
          burst(S, b.x, b.y, "#8899bb", 2, 80);
          if (!b.pierce) gone = true;
        }
      }
      if (gone) S.bullets.splice(i, 1);
    }
    if (S.boss && S.boss.dead) {
      S.winT -= dt;
      if (rand(S) < dt * 8) burst(S, S.boss.x + rand(S) * S.boss.w, S.boss.y + rand(S) * S.boss.h, "#ffb347", 8, 300);
      if (S.winT <= 0 && S.stage === "play" && !S.pendingWin && !S.actCard) {
        S.pendingWin = true;
        S.actSeen = 3;
        openAct(S, ACTS[2]);
      }
    }

    /* enemy bullets */
    for (i = S.ebullets.length - 1; i >= 0; i--) {
      b = S.ebullets[i];
      b.x += b.vx * dt; b.y += b.vy * dt;
      b.life -= dt;
      var eg = groundTopAt(b.x, S);
      var kill = b.life <= 0 || b.x < S.cam - 40 || b.x > S.cam + VIEW_W + 40 || b.y > VIEW_H + 20 || (eg != null && b.y > eg && b.vy > 0);
      for (j = 0; !kill && j < S.players.length; j++) {
        p = S.players[j];
        if (!p.active || p.down) continue;
        var ph = p.crouch ? CROUCH_H : PH;
        var py = p.y + (PH - ph);
        if (overlap(b.x - 6, b.y - 6, 12, 12, p.x + 5, py + 4, PW - 10, ph - 6)) { hitPlayer(S, p); kill = true; }
      }
      if (kill) S.ebullets.splice(i, 1);
    }

    /* pickups */
    for (i = 0; i < S.picks.length; i++) {
      var pk = S.picks[i];
      if (pk.taken) continue;
      pk.bob += dt * 3;
      for (j = 0; j < S.players.length; j++) {
        p = S.players[j];
        if (!p.active || p.down) continue;
        if (overlap(p.x, p.y, PW, PH, pk.x - 18, pk.y - 18, 36, 36)) {
          pk.taken = true;
          if (pk.kind === "cage") freeBuddy(S, p);
          else applyPick(S, p, pk.kind);
          ev(S, "pick", pk.x, pk.y, pk.kind);
          burst(S, pk.x, pk.y, "#ffe58a", 8, 200);
        }
      }
    }

    /* particles */
    for (i = S.parts.length - 1; i >= 0; i--) {
      var pt = S.parts[i];
      pt.life -= dt;
      pt.x += pt.vx * dt; pt.y += pt.vy * dt;
      pt.vy += 500 * dt;
      if (pt.life <= 0) S.parts.splice(i, 1);
    }
  }

  function fire(S, p) {
    var a = AIM[p.aim];
    var ph = p.crouch ? PRONE_H : PH;
    var ox = p.x + PW / 2 + a[0] * 30;
    var oy = p.y + (PH - ph) + 20 + a[1] * 26;
    if (p.crouch) {
      a = p.face < 0 ? AIM[4] : AIM[0];
      ox = p.x + PW / 2 + a[0] * 34;
      oy = p.y + PH - 8;
    }
    var idx = S.players.indexOf(p);
    function shot(dx, dy, dmg, pierce, kind) {
      S.bullets.push({ x: ox, y: oy, vx: dx * BULLET_SPEED, vy: dy * BULLET_SPEED, dmg: dmg, pierce: pierce, life: 1.4, owner: idx, kind: kind || "b" });
    }
    var lv = p.lv || 1;
    if (p.weapon === "spread") {
      var base = Math.atan2(a[1], a[0]);
      var n = lv >= 3 ? 4 : lv === 2 ? 3 : 2;
      var stepA = lv >= 3 ? 0.14 : lv === 2 ? 0.16 : 0.2;
      for (var s = -n; s <= n; s++) shot(Math.cos(base + s * stepA), Math.sin(base + s * stepA), 1, false, "s");
    } else if (p.weapon === "laser") {
      shot(a[0], a[1], lv >= 3 ? 3 : lv === 2 ? 2 : 1, true, "l");
    } else shot(a[0], a[1], 1, false, "b");
    ev(S, "shot", ox, oy, p.weapon);
  }

  function stepBoss(S, dt) {
    var bo = S.boss;
    var arena = S.bossX || MAIN.bossX;
    bo.t += dt;
    if (bo.flash > 0) bo.flash -= dt;
    if (bo.hurtT > 0) bo.hurtT -= dt;
    if (bo.intro > 0) {
      bo.intro -= dt;
      bo.x = arena + VIEW_W - 40 - bo.w + (bo.intro / 2.2) * 200;
      return;
    }
    var nextPhase = bo.hp < bo.max * 0.45 ? 2 : 1;
    if (nextPhase === 2 && bo.phase !== 2) say(S, "Phase two!", 4);
    bo.phase = nextPhase;
    if (bo.weak > 0) bo.weak -= dt;
    bo.step += dt;
    var target = arena + 640 + Math.sin(bo.step * 0.55) * 80;
    bo.x += (target - bo.x) * Math.min(1, dt * 1.6);
    bo.cool -= dt;
    if (bo.slam > 0) bo.slam -= dt;
    var tgt = nearestPlayer(S, bo.x);
    if (bo.beam > 0) bo.beam -= dt;
    if (tgt && bo.cool <= 0) {
      var roll = rand(S);
      if (bo.phase === 2 && roll < 0.28) {
        /* ground slam: shockwave along the floor, jump it */
        bo.slam = 0.8;
        bo.weak = 2;
        ev(S, "slam", bo.x, bo.y);
        S.ebullets.push({ x: bo.x, y: 440 - 18, vx: -320, vy: 0, kind: "wave", life: 3 });
        if (bo.phase === 2) S.ebullets.push({ x: bo.x, y: 440 - 18, vx: -420, vy: 0, kind: "wave", life: 3 });
        bo.cool = 3.4;
      } else if (bo.phase === 2 && roll < 0.55) {
        bo.beam = 1.4;
        var bg = groundTopAt(tgt.x + PW / 2, S);
        bo.beamY = (bg == null ? 440 : bg) - 46;
        bo.cool = 3.6;
        ev(S, "beam", 0, 0);
      } else if (roll < 0.7) {
        for (var s = 0; s <= (bo.phase === 2 ? 2 : 0); s++) {
          var ang = Math.atan2(tgt.y + 20 - (bo.y + 150), tgt.x - bo.x) - s * 0.32;
          S.ebullets.push({ x: bo.x + 30, y: bo.y + 150, vx: Math.cos(ang) * 260, vy: Math.sin(ang) * 260, kind: "orb", life: 4 });
        }
        bo.cool = bo.phase === 2 ? 2.1 : 2.7;
      } else {
        S.ebullets.push({ x: bo.x + 60, y: bo.y + 60, vx: -280, vy: -440, kind: "shell", life: 5, grav: 520 });
        if (bo.phase === 2) S.ebullets.push({ x: bo.x + 80, y: bo.y + 70, vx: -200, vy: -500, kind: "shell", life: 5, grav: 520 });
        bo.cool = 2.8;
        if (bo.phase === 1) bo.weak = 2;
      }
    }
    var i, b;
    for (i = 0; i < S.ebullets.length; i++) { b = S.ebullets[i]; if (b.grav) b.vy += b.grav * dt; }
    if (bo.beam > 0 && bo.beam < 1.0) {
      for (i = 0; i < S.players.length; i++) {
        var p = S.players[i];
        if (!p.active || p.down || p.bub || p.out) continue;
        var ph2 = p.crouch ? CROUCH_H : PH;
        var top2 = p.y + PH - ph2;
        if (p.x < bo.x + 40 && top2 < bo.beamY + 6 && p.y + PH > bo.beamY - 6) hitPlayer(S, p);
      }
    }
    for (i = 0; i < S.players.length; i++) {
      var q = S.players[i];
      if (!q.active || q.bub || q.out) continue;
      if (overlap(q.x, q.y, PW, PH, bo.x + 20, bo.y + 80, bo.w - 20, bo.h - 80)) hitPlayer(S, q);
    }
  }

  root.RidgeEngine = {
    VIEW_W: VIEW_W, VIEW_H: VIEW_H, COLORS: COLORS, PH: PH, PW: PW, CROUCH_H: CROUCH_H,
    LEVEL_END: MAIN.end, BOSS_X: MAIN.bossX, GROUNDS: MAIN.grounds, PLATS: MAIN.plats,
    START_LIVES: START_LIVES, MAX_LIVES: MAX_LIVES, SCALE: SCALE, ACTS: ACTS,
    create: create, step: step, addPlayer: addPlayer, removePlayer: removePlayer,
    enterZone: enterZone, groundTopAt: groundTopAt, aimFrom: aimFrom, AIM: AIM,
    ZONES: ZONES, CAST: CAST,
    lockScale: lockScale, awardsFor: awardsFor, applyPick: applyPick, dropLevel: dropLevel,
    gapFor: gapFor, jumpV: jumpV, skipAct: skipAct, freeBuddy: freeBuddy
  };
})(window);
