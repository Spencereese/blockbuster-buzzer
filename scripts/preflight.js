#!/usr/bin/env node
/* Preflight for a Game Night Hub release.
   node scripts/preflight.js
   node scripts/preflight.js --smoke
   node scripts/preflight.js --self-test

   The fast run shells the existing release scripts and then checks the
   static mistakes that take a deploy down: a precache gap, a release
   marker that drifted, a registry or path typo, a join route that was
   not listed, or a file that does not parse. --smoke adds a headless
   Chrome pass when Chrome is installed. No packages are required. */
"use strict";

const fs = require("fs");
const path = require("path");
const vm = require("vm");
const http = require("http");
const os = require("os");
const { spawn, spawnSync } = require("child_process");

const ROOT = path.resolve(__dirname, "..");
const RUNTIME_EXT = new Set([
  ".html", ".js", ".css", ".png", ".jpg", ".jpeg", ".gif", ".svg", ".webp",
  ".woff", ".woff2", ".mp3", ".mp4", ".webm", ".webmanifest"
]);
/* Present on main, and deliberately not part of cache.addAll. */
const PRECACHE_EXEMPT = new Set([
  "sw.js", /* the browser fetches the worker by its script URL */
  "companions/sneak/index.html", /* redirect stub back to the hub */
  "companions/ridgefire/spike.js",
  "companions/ridgefire/spike-phone.html",
  "companions/ridgefire/spike-tv.html" /* lag probes, not shipped pages */
]);
/* Lobby is a join shell. It is in HUB.GAMES but not a registry card. */
const REGISTRY_PAGE_ALLOW = new Set(["lobby"]);
/* The buzzer room is the fallback screen. HUB.hop refuses games it does
   not list, so "room" stays out of HUB.GAMES on purpose. */
const JOIN_FORM_ALLOW = new Set(["room"]);
const ASSET_SKIP_TOP = new Set(["ios", "tools", "scripts", "node_modules"]);
const SYNTAX_SKIP_TOP = new Set(["ios", "node_modules"]);
const ROUTING_ARRAY_FILES = [
  "cast-mode.js",
  "companions/lobby/app.js",
  "companions/quickhost.js",
  "companions/room/app.js",
  "companions/take5tv/app.js",
  "companions/wheel/app.js"
];
const CONTRAST_PAIRS = [
  ["ink", "bg", "ink on bg"],
  ["ink", "surface", "ink on surface"],
  ["title", "bg", "title on bg"],
  ["accentInk", "accent", "accentInk on accent"],
  ["overInk", "overBg", "overlay text"]
];
const RELEASE_SCRIPTS = [
  "tools/menu-kit-test.js",
  "tools/check-packs.js",
  "tools/close-fmt-test.js",
  "tools/close-hilo-test.js",
  "tools/check-syntax.js",
  "tools/ridgefire-reach-test.js",
  "tools/ridgefire-awards-test.js",
  "tools/wave1-party-proof-test.js",
  "tools/lobby-players-test.js",
  "tools/apple-return-test.js",
  "tools/back-to-menu-test.js"
];
const SMOKE_PAGES = [
  "index.html",
  "tv-picker.html",
  "companions/trivia/index.html",
  "companions/wheel/index.html",
  "companions/close/index.html",
  "companions/charades/index.html",
  "companions/doodle/index.html",
  "companions/wtj/index.html",
  "companions/blockbuster/index.html",
  "companions/take5tv/index.html",
  "companions/words/index.html",
  "companions/halls/index.html",
  "companions/dungeons/index.html"
];
const SMOKE_VIEWS = [
  { name: "mobile", width: 390, height: 844, mobile: true },
  { name: "tv", width: 1280, height: 720, mobile: false }
];
const CACHE_RE = /^blockbuster-hub-v([1-9]\d*)$/;
const VERSION_RE = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

function walk(root, skipTop, visit) {
  function rec(rel) {
    const dir = rel ? path.join(root, rel) : root;
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return; }
    entries.forEach(function (ent) {
      if (ent.name.charAt(0) === "." || ent.name === "node_modules") return;
      const next = rel ? rel + "/" + ent.name : ent.name;
      if (ent.isDirectory()) {
        if (!rel && skipTop.has(ent.name)) return;
        rec(next);
      } else {
        visit(next);
      }
    });
  }
  rec("");
}

function read(root, rel) {
  return fs.readFileSync(path.join(root, rel), "utf8");
}

function exists(root, rel) {
  try {
    return fs.statSync(path.join(root, rel)).isFile();
  } catch (e) {
    return false;
  }
}

function companionDirs(root) {
  const dir = path.join(root, "companions");
  if (!existsDir(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true })
    .filter(function (ent) { return ent.isDirectory() && exists(root, "companions/" + ent.name + "/index.html"); })
    .map(function (ent) { return ent.name; });
}

function existsDir(dir) {
  try { return fs.statSync(dir).isDirectory(); } catch (e) { return false; }
}

function stripComments(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
}

function parseAssets(sw) {
  const m = /(?:var|let|const)\s+ASSETS\s*=\s*\[([\s\S]*?)\];/.exec(sw);
  if (!m) return { error: "sw.js has no ASSETS array. cache.addAll cannot install the service worker.", items: [] };
  const body = stripComments(m[1]);
  const items = [];
  const re = /"([^"]*)"/g;
  let hit;
  while ((hit = re.exec(body))) items.push(hit[1]);
  return { items: items };
}

function normAsset(raw) {
  return String(raw || "").replace(/^\.\//, "");
}

function checkAssets(root) {
  const problems = [];
  let sw;
  try { sw = read(root, "sw.js"); } catch (e) {
    return ["sw.js is missing, so the app cannot install a service worker."];
  }
  const parsed = parseAssets(sw);
  if (parsed.error) problems.push(parsed.error);
  const listed = [];
  const seen = new Map();
  parsed.items.forEach(function (raw) {
    if (!raw || raw.indexOf("..") !== -1 || raw.charAt(0) === "/" || raw.indexOf("\\") !== -1) {
      problems.push("sw.js ASSETS entry " + JSON.stringify(raw) + " is not a relative ./ path inside the repo. cache.addAll would fail or cache the wrong file.");
      return;
    }
    const rel = normAsset(raw);
    if (seen.has(rel)) problems.push("sw.js ASSETS lists \"./" + rel + "\" more than once.");
    seen.set(rel, true);
    listed.push(rel);
    if (!exists(root, rel)) {
      problems.push("sw.js ASSETS lists \"./" + rel + "\", but that file does not exist. cache.addAll will reject and the service worker will not install.");
    }
  });
  const onDisk = [];
  walk(root, ASSET_SKIP_TOP, function (rel) {
    if (!RUNTIME_EXT.has(path.posix.extname(rel).toLowerCase())) return;
    if (PRECACHE_EXEMPT.has(rel)) return;
    onDisk.push(rel);
    if (!seen.has(rel)) {
      problems.push(rel + " is not in sw.js ASSETS. Add \"./" + rel + "\" or installed phones will not cache it.");
    }
  });
  return problems;
}

function parseCaches(src) {
  const found = [];
  const re = /(?:^|\n)[ \t]*(?:var|let|const)[ \t]+CACHE[ \t]*=[ \t]*"([^"]*)"[ \t]*;/g;
  let m;
  while ((m = re.exec(src))) found.push(m[1]);
  return found;
}

function parseVersions(src) {
  const found = [];
  const re = /(?:^|\n)[ \t]*version[ \t]*:[ \t]*"([^"]*)"/g;
  let m;
  while ((m = re.exec(src))) found.push(m[1]);
  return found;
}

function releaseDrift(prev, next) {
  if (!prev || !next || !prev.version || !next.version || !prev.cache || !next.cache) return "";
  const versionChanged = prev.version !== next.version;
  const cacheChanged = prev.cache !== next.cache;
  if (versionChanged === cacheChanged) return "";
  return "HUB.version and CACHE diverged from the base: version " + prev.version + " -> " + next.version +
    ", CACHE " + prev.cache + " -> " + next.cache + ". Bump both on every release.";
}

function gitShow(root, rev, file) {
  const r = spawnSync("git", ["show", rev + ":" + file], {
    cwd: root,
    encoding: "utf8",
    maxBuffer: 8 * 1024 * 1024,
    env: Object.assign({}, process.env, { GIT_TERMINAL_PROMPT: "0" })
  });
  if (r.status !== 0) return null;
  return r.stdout;
}

function gitBase(root) {
  const revs = ["origin/main", "main"];
  for (let i = 0; i < revs.length; i++) {
    const r = spawnSync("git", ["rev-parse", "--verify", "--quiet", revs[i]], {
      cwd: root,
      encoding: "utf8",
      env: Object.assign({}, process.env, { GIT_TERMINAL_PROMPT: "0" })
    });
    if (r.status === 0) return revs[i];
  }
  return "";
}

function checkRelease(root) {
  const problems = [];
  let sw = "";
  let registry = "";
  try { sw = read(root, "sw.js"); } catch (e) { problems.push("sw.js is missing, so CACHE cannot be checked."); }
  try { registry = read(root, "registry.js"); } catch (e) { problems.push("registry.js is missing, so HUB.version cannot be checked."); }
  const caches = sw ? parseCaches(sw) : [];
  const versions = registry ? parseVersions(registry) : [];
  if (sw && caches.length !== 1) problems.push("sw.js should set CACHE once. Found " + caches.length + " assignment" + (caches.length === 1 ? "" : "s") + ".");
  if (registry && versions.length !== 1) problems.push("registry.js should set HUB.version once. Found " + versions.length + " assignment" + (versions.length === 1 ? "" : "s") + ".");
  const cache = caches[0] || "";
  const version = versions[0] || "";
  if (cache && !CACHE_RE.test(cache)) problems.push("sw.js CACHE " + JSON.stringify(cache) + " must look like blockbuster-hub-v123.");
  if (version && !VERSION_RE.test(version)) problems.push("registry.js HUB.version " + JSON.stringify(version) + " must be major.minor.patch (the cache name is separate: blockbuster-hub-vN).");
  if (cache && version && CACHE_RE.test(cache) && VERSION_RE.test(version)) {
    const base = gitBase(root);
    if (base) {
      const oldSw = gitShow(root, base, "sw.js");
      const oldReg = gitShow(root, base, "registry.js");
      if (oldSw != null && oldReg != null) {
        const drift = releaseDrift(
          { version: (parseVersions(oldReg)[0] || ""), cache: (parseCaches(oldSw)[0] || "") },
          { version: version, cache: cache }
        );
        if (drift) problems.push(drift + " (compared with " + base + ")");
      }
    }
  }
  return problems;
}

function hexLum(input) {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(input || "").trim());
  if (!m) return null;
  let h = m[1];
  if (h.length === 3) h = h.split("").map(function (c) { return c + c; }).join("");
  const channels = [0, 2, 4].map(function (i) {
    const v = parseInt(h.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function contrast(a, b) {
  const L1 = hexLum(a);
  const L2 = hexLum(b);
  if (L1 == null || L2 == null) return null;
  const hi = Math.max(L1, L2);
  const lo = Math.min(L1, L2);
  return (hi + 0.05) / (lo + 0.05);
}

function isPaint(value) {
  return /^(?:rgba?|hsla?|color-mix|linear-gradient|radial-gradient|var)\(/i.test(String(value || "").trim());
}

function loadHub(file) {
  const sandbox = { window: {}, document: {} };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(file, "utf8"), sandbox, { filename: path.basename(file) });
  return sandbox.window.HUB || null;
}

function hrefPath(href) {
  return String(href || "").split("#")[0].split("?")[0];
}

function bodyCompanion(html) {
  const m = /<body\b[^>]*\bdata-companion\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(html);
  return m ? (m[1] || m[2] || "") : "";
}

function checkRegistry(root) {
  const problems = [];
  const file = path.join(root, "registry.js");
  if (!exists(root, "registry.js")) return ["registry.js is missing."];
  let hub;
  try { hub = loadHub(file); } catch (e) {
    return ["registry.js failed to load: " + String(e.message || e).split("\n")[0]];
  }
  if (!hub || !Array.isArray(hub.companions)) return ["registry.js did not set window.HUB.companions."];
  const literal = parseVersions(read(root, "registry.js"))[0];
  if (literal && hub.version !== literal) {
    problems.push("registry.js version literal " + JSON.stringify(literal) + " does not match window.HUB.version " + JSON.stringify(hub.version) + ".");
  }
  const counts = {};
  hub.companions.forEach(function (game) {
    if (!game || typeof game.id !== "string" || !game.id) {
      problems.push("registry.js has a companion without a string id.");
      return;
    }
    counts[game.id] = (counts[game.id] || 0) + 1;
    const where = "registry.js \"" + game.id + "\"";
    ["title", "blurb", "href", "mark"].forEach(function (key) {
      if (typeof game[key] !== "string" || !game[key].trim()) problems.push(where + " is missing " + key + ".");
    });
    if (!game.theme || typeof game.theme !== "object") {
      problems.push(where + " is missing theme.");
    } else {
      const theme = game.theme;
      if (theme.scheme !== "dark" && theme.scheme !== "light") problems.push(where + " theme.scheme must be \"dark\" or \"light\".");
      if (hexLum(theme.themeColor) == null) problems.push(where + " theme.themeColor must be a hex color.");
      CONTRAST_PAIRS.forEach(function (pair) {
        const fg = theme[pair[0]];
        const bg = theme[pair[1]];
        if (fg == null || fg === "" || bg == null || bg === "") return;
        if (isPaint(fg) || isPaint(bg)) return;
        const ratio = contrast(fg, bg);
        if (ratio == null) {
          problems.push(where + " theme " + pair[2] + " uses " + JSON.stringify(fg) + " on " + JSON.stringify(bg) + ", which is not a hex color, so contrast cannot be checked.");
          return;
        }
        if (ratio < 4.5) {
          problems.push(where + " " + pair[2] + " is " + ratio.toFixed(2) + ":1 (" + fg + " on " + bg + "); it needs 4.5:1.");
        }
      });
    }
    if (game.rules != null) {
      const rules = game.rules;
      const urlOk = rules && typeof rules.url === "string" && rules.url.trim();
      const summaryOk = rules && Array.isArray(rules.summary) && rules.summary.length && rules.summary.every(function (line) { return typeof line === "string" && line.trim(); });
      if (!urlOk && !summaryOk) problems.push(where + " rules needs a url or a summary.");
    }
    if (typeof game.href === "string" && game.href.trim()) {
      const target = hrefPath(game.href);
      if (!target || !exists(root, target)) problems.push(where + " href " + JSON.stringify(game.href) + " does not exist.");
    }
    if (!/^[a-z][a-z0-9]*$/.test(game.id)) problems.push(where + " id must be a lowercase companion folder name.");
    const page = "companions/" + game.id + "/index.html";
    if (!exists(root, page)) {
      problems.push(where + " has no " + page + ".");
    } else if (bodyCompanion(read(root, page)) !== game.id) {
      const got = bodyCompanion(read(root, page));
      problems.push(page + " " + (got ? "data-companion=" + JSON.stringify(got) : "is missing data-companion=\"" + game.id + "\"") + ". theme.js looks the attribute up in the registry.");
    }
  });
  Object.keys(counts).forEach(function (id) {
    if (counts[id] > 1) problems.push("registry.js lists \"" + id + "\" " + counts[id] + " times.");
  });
  companionDirs(root).forEach(function (id) {
    if (counts[id] || REGISTRY_PAGE_ALLOW.has(id)) return;
    const page = "companions/" + id + "/index.html";
    const attr = bodyCompanion(read(root, page));
    if (!attr) return;
    if (attr !== id) {
      problems.push(page + " data-companion=" + JSON.stringify(attr) + " does not match the folder \"" + id + "\".");
      return;
    }
    problems.push(page + " has data-companion=\"" + id + "\" but \"" + id + "\" is not in registry.js companions.");
  });
  return problems;
}

function classifyUrl(fromRel, url) {
  const raw = String(url || "").trim();
  if (!raw || raw.charAt(0) === "#" || raw.indexOf("data:") === 0 || raw.indexOf("blob:") === 0) return null;
  if (/^[a-z][a-z0-9+.-]*:/i.test(raw) || raw.indexOf("//") === 0) return null;
  if (raw.charAt(0) === "/") return { absolute: raw };
  const clean = raw.split("#")[0].split("?")[0];
  if (!clean) return null;
  const rel = path.posix.normalize(path.posix.join(path.posix.dirname(fromRel), clean));
  if (rel === ".." || rel.indexOf("../") === 0) return { escape: raw };
  return { rel: rel };
}

function tagAttrs(chunk) {
  const out = {};
  const re = /([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;
  let m;
  while ((m = re.exec(chunk))) out[m[1].toLowerCase()] = m[2] || m[3] || m[4] || "";
  return out;
}

function cssUrls(css) {
  const urls = [];
  const re = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*))\s*\)/g;
  let m;
  while ((m = re.exec(css))) urls.push((m[1] || m[2] || m[3] || "").trim());
  return urls;
}

function htmlRefs(html) {
  const refs = [];
  const tags = /<(script|link|img|source|video|audio|image)\b([^>]*)>/gi;
  let m;
  while ((m = tags.exec(html))) {
    const tag = m[1].toLowerCase();
    const attrs = tagAttrs(m[2]);
    if (tag === "script" && attrs.src) refs.push({ kind: "script src", url: attrs.src });
    if (tag === "link" && attrs.href) refs.push({ kind: "link href", url: attrs.href });
    if (tag !== "script" && tag !== "link") {
      if (attrs.src) refs.push({ kind: "image", url: attrs.src });
      if (attrs.poster) refs.push({ kind: "image", url: attrs.poster });
      if (attrs.href && tag === "image") refs.push({ kind: "image", url: attrs.href });
      if (attrs.srcset) {
        attrs.srcset.split(",").forEach(function (part) {
          const url = part.trim().split(/\s+/)[0];
          if (url) refs.push({ kind: "image", url: url });
        });
      }
    }
  }
  const styleRe = /<style\b[^>]*>([\s\S]*?)<\/style>/gi;
  while ((m = styleRe.exec(html))) cssUrls(m[1]).forEach(function (url) { refs.push({ kind: "css url", url: url }); });
  const inline = /\bstyle\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
  while ((m = inline.exec(html))) cssUrls(m[1] || m[2] || "").forEach(function (url) { refs.push({ kind: "css url", url: url }); });
  return refs;
}

function checkPaths(root) {
  const problems = [];
  const files = [];
  walk(root, ASSET_SKIP_TOP, function (rel) {
    const ext = path.posix.extname(rel).toLowerCase();
    if (ext === ".html" || ext === ".css") {
      if (rel === "index.html" || rel.indexOf("/") === -1 || rel.indexOf("companions/") === 0) files.push(rel);
    }
  });
  /* Root HTML/CSS and companions/ only. tools/ and ios/ are not the shipped site. */
  files.forEach(function (rel) {
    if (rel.indexOf("companions/") !== 0 && rel.indexOf("/") !== -1) return;
    const text = read(root, rel);
    const refs = rel.endsWith(".css")
      ? cssUrls(text).map(function (url) { return { kind: "css url", url: url }; })
      : htmlRefs(text);
    refs.forEach(function (ref) {
      const target = classifyUrl(rel, ref.url);
      if (!target) return;
      if (target.absolute) {
        problems.push(rel + " " + ref.kind + " " + JSON.stringify(ref.url) + " is root-absolute. Use a relative path so the site works under /blockbuster-buzzer/.");
        return;
      }
      if (target.escape) {
        problems.push(rel + " " + ref.kind + " " + JSON.stringify(ref.url) + " escapes the repo.");
        return;
      }
      if (!exists(root, target.rel)) {
        problems.push(rel + " " + ref.kind + " " + JSON.stringify(ref.url) + " does not exist (resolved " + target.rel + ").");
      }
    });
  });
  return problems;
}

function stringArrays(src) {
  const out = [];
  const re = /\[([^\[\]]*)\]/g;
  let m;
  while ((m = re.exec(src))) {
    const body = m[1];
    if (body.indexOf("\"") === -1) continue;
    const stripped = body.replace(/"[^"]*"/g, "").replace(/[\s,]/g, "");
    if (stripped) continue;
    const parts = [];
    const piece = /"([^"]*)"/g;
    let hit;
    while ((hit = piece.exec(body))) parts.push(hit[1]);
    if (parts.length >= 2) out.push(parts);
  }
  return out;
}

function isRoutingArray(parts, dirSet) {
  if (parts.length < 2) return false;
  const hits = parts.filter(function (id) { return dirSet.has(id); }).length;
  return hits >= 2 && hits + 1 >= parts.length;
}

function addWhere(map, id, where) {
  if (!map.has(id)) map.set(id, []);
  const list = map.get(id);
  if (list.indexOf(where) === -1) list.push(where);
}

function checkJoin(root) {
  const problems = [];
  if (!exists(root, "registry.js")) return ["registry.js is missing, so HUB.GAMES cannot be checked."];
  let hub;
  try { hub = loadHub(path.join(root, "registry.js")); } catch (e) {
    return ["registry.js failed to load, so HUB.GAMES cannot be checked: " + String(e.message || e).split("\n")[0]];
  }
  const games = hub && Array.isArray(hub.GAMES) ? hub.GAMES : null;
  if (!games) return ["registry.js did not set window.HUB.GAMES."];
  const gameSet = new Set();
  const dup = new Set();
  games.forEach(function (id) {
    if (gameSet.has(id)) dup.add(id);
    gameSet.add(id);
  });
  dup.forEach(function (id) { problems.push("HUB.GAMES lists \"" + id + "\" more than once."); });
  games.forEach(function (id) {
    if (typeof id !== "string" || !exists(root, "companions/" + id + "/index.html")) {
      problems.push("HUB.GAMES lists " + JSON.stringify(id) + " but companions/" + id + "/index.html does not exist.");
    }
  });
  const dirs = companionDirs(root);
  const dirSet = new Set(dirs);
  const wanted = new Map();
  ROUTING_ARRAY_FILES.forEach(function (rel) {
    if (!exists(root, rel)) return;
    stringArrays(read(root, rel)).forEach(function (parts) {
      if (!isRoutingArray(parts, dirSet)) return;
      parts.forEach(function (id) { addWhere(wanted, id, rel); });
    });
  });
  if (exists(root, "companions/quickhost.js")) {
    const src = read(root, "companions/quickhost.js");
    const start = src.search(/\bINIT\s*=\s*\{/);
    if (start !== -1) {
      const lines = src.slice(start).split("\n");
      for (let i = 1; i < lines.length; i++) {
        if (/^\}/.test(lines[i])) break;
        const key = /^ {2}([a-z][a-z0-9]*):\s*\{/.exec(lines[i]);
        if (key) addWhere(wanted, key[1], "companions/quickhost.js INIT");
      }
    }
  }
  if (exists(root, "companions/room/app.js")) {
    const re = /(?:^|[^.\w])game === "([a-z0-9]+)"/g;
    const src = read(root, "companions/room/app.js");
    let m;
    while ((m = re.exec(src))) addWhere(wanted, m[1], "companions/room/app.js redirect");
  }
  walk(root, ASSET_SKIP_TOP, function (rel) {
    if (!/^companions\/[^/]+\/[^/]+\.js$/.test(rel)) return;
    if (rel.endsWith("/engine.js")) return;
    const src = read(root, rel);
    const obj = /\bROOT_GAMES\s*=\s*\{([^}]*)\}/g;
    let m;
    while ((m = obj.exec(src))) {
      const keys = /([a-z][a-z0-9]*)\s*:/g;
      let key;
      while ((key = keys.exec(m[1]))) addWhere(wanted, key[1], rel + " ROOT_GAMES");
    }
  });
  dirs.forEach(function (id) {
    const page = "companions/" + id + "/index.html";
    if (JOIN_FORM_ALLOW.has(id)) return;
    if (/id=(?:"join-form"|'join-form')/.test(read(root, page))) addWhere(wanted, id, page + " join form");
    walk(root, ASSET_SKIP_TOP, function (rel) {
      if (rel.indexOf("companions/" + id + "/") !== 0 || !rel.endsWith(".js")) return;
      if (read(root, rel).indexOf("HUB.hop") !== -1) addWhere(wanted, id, rel + " HUB.hop");
    });
  });
  wanted.forEach(function (wheres, id) {
    if (gameSet.has(id)) return;
    problems.push(wheres[0] + " lists \"" + id + "\" for join routing, but \"" + id + "\" is not in HUB.GAMES. A room code for that game will not route.");
  });
  return problems;
}

function mapPool(items, limit, fn) {
  const ret = new Array(items.length);
  let cursor = 0;
  function worker() {
    if (cursor >= items.length) return Promise.resolve();
    const idx = cursor++;
    return Promise.resolve(fn(items[idx], idx)).then(function (value) {
      ret[idx] = value;
      return worker();
    });
  }
  const n = Math.min(limit, items.length) || 0;
  const jobs = [];
  for (let i = 0; i < n; i++) jobs.push(worker());
  return Promise.all(jobs).then(function () { return ret; });
}

function checkSyntax(root) {
  const js = [];
  const json = [];
  walk(root, SYNTAX_SKIP_TOP, function (rel) {
    const ext = path.posix.extname(rel).toLowerCase();
    if (ext === ".js" || ext === ".mjs") js.push(rel);
    else if (ext === ".json") json.push(rel);
  });
  const problems = [];
  json.forEach(function (rel) {
    try { JSON.parse(read(root, rel)); } catch (e) {
      problems.push(rel + " is not valid JSON: " + String(e.message || e).split("\n")[0]);
    }
  });
  return mapPool(js, 12, function (rel) {
    return new Promise(function (resolve) {
      const child = spawn(process.execPath, ["--check", rel], { cwd: root });
      let err = "";
      child.stderr.on("data", function (buf) { err += buf; });
      child.on("close", function (code) {
        if (code === 0) resolve("");
        else resolve(rel + " failed node --check: " + (err.trim().split("\n")[0] || "syntax error"));
      });
      child.on("error", function (e) { resolve(rel + " failed node --check: " + e.message); });
    });
  }).then(function (rows) {
    rows.forEach(function (row) { if (row) problems.push(row); });
    problems.counts = { js: js.length, json: json.length };
    return problems;
  });
}

function runReleaseScripts(root) {
  const problems = [];
  RELEASE_SCRIPTS.forEach(function (rel) {
    if (!exists(root, rel)) {
      problems.push(rel + " is missing. The release check cannot run.");
      console.log("FAIL " + rel + " is missing.");
      return;
    }
    const result = spawnSync(process.execPath, [rel], {
      cwd: root,
      encoding: "utf8",
      timeout: 120000,
      maxBuffer: 8 * 1024 * 1024
    });
    if (result.error) {
      problems.push(rel + " did not finish: " + result.error.message);
      console.log("FAIL " + rel + " did not finish: " + result.error.message);
      return;
    }
    if (result.status === 0) {
      console.log("ok   " + rel);
      return;
    }
    problems.push(rel + " exited " + result.status);
    console.log("FAIL " + rel + " exited " + result.status);
    const text = ((result.stdout || "") + (result.stderr || "")).trim();
    text.split("\n").slice(-40).forEach(function (line) { console.log("  " + line); });
  });
  return problems;
}

function report(label, problems) {
  if (!problems.length) {
    console.log("ok   " + label);
    return 0;
  }
  problems.forEach(function (item) { console.log("FAIL " + item); });
  return problems.length;
}

function baseTheme() {
  return {
    scheme: "dark",
    themeColor: "#000000",
    bg: "#000000",
    surface: "#111111",
    ink: "#ffffff",
    title: "#ffffff",
    accent: "#ffffff",
    accentInk: "#000000",
    overBg: "#000000",
    overInk: "#ffffff"
  };
}

function writeFixture(dir) {
  fs.mkdirSync(path.join(dir, "companions", "ping"), { recursive: true });
  fs.mkdirSync(path.join(dir, "companions", "room"), { recursive: true });
  fs.mkdirSync(path.join(dir, "companions", "lobby"), { recursive: true });
  fs.mkdirSync(path.join(dir, "companions", "ridgefire"), { recursive: true });
  fs.mkdirSync(path.join(dir, "companions", "sneak"), { recursive: true });
  const theme = JSON.stringify(baseTheme());
  function entry(id) {
    return "{ id: " + JSON.stringify(id) + ", title: " + JSON.stringify(id) +
      ", blurb: \"A test.\", href: \"companions/" + id + "/index.html\", mark: \"P\", theme: " + theme + " }";
  }
  fs.writeFileSync(path.join(dir, "registry.js"),
    "window.HUB = {\n  version: \"1.2.3\",\n  companions: [" + entry("ping") + ", " + entry("room") + "]\n};\n" +
    "window.HUB.GAMES = [\"ping\"];\n");
  fs.writeFileSync(path.join(dir, "sw.js"),
    "var CACHE = \"blockbuster-hub-v1\";\nvar ASSETS = [\n" +
    "  \"./index.html\",\n  \"./ok.css\",\n  \"./ok.js\",\n  \"./ok.png\",\n  \"./registry.js\",\n" +
    "  \"./companions/ping/index.html\",\n  \"./companions/ping/app.js\",\n" +
    "  \"./companions/room/index.html\",\n  \"./companions/lobby/index.html\"\n];\n");
  fs.writeFileSync(path.join(dir, "index.html"),
    "<!doctype html><link rel=\"stylesheet\" href=\"ok.css\"><script src=\"ok.js\"></script><img src=\"ok.png\" alt=\"\">");
  fs.writeFileSync(path.join(dir, "ok.css"), "body{background:url(\"ok.png\")}");
  fs.writeFileSync(path.join(dir, "ok.js"), "var ok = 1;\n");
  fs.writeFileSync(path.join(dir, "ok.png"), "not-a-real-png");
  fs.writeFileSync(path.join(dir, "ok.json"), "{\"ok\":true}\n");
  fs.writeFileSync(path.join(dir, "companions", "ping", "index.html"),
    "<body data-companion=\"ping\"><form id=\"join-form\"></form><script src=\"app.js\"></script></body>");
  fs.writeFileSync(path.join(dir, "companions", "ping", "app.js"), "var GAME = \"ping\";\n");
  fs.writeFileSync(path.join(dir, "companions", "room", "index.html"),
    "<body data-companion=\"room\"><form id=\"join-form\"></form></body>");
  fs.writeFileSync(path.join(dir, "companions", "lobby", "index.html"),
    "<body data-companion=\"lobby\"></body>");
  fs.writeFileSync(path.join(dir, "companions", "ridgefire", "spike.js"), "var spike = 1;\n");
  fs.writeFileSync(path.join(dir, "companions", "sneak", "index.html"),
    "<!doctype html><meta http-equiv=\"refresh\" content=\"0; url=../../index.html\">");
}

function copyFixture(src) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "preflight-case-"));
  fs.cpSync(src, dir, { recursive: true });
  return dir;
}

function has(list, needle) {
  return list.some(function (item) { return String(item).indexOf(needle) !== -1; });
}

async function selfTest() {
  const problems = [];
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "preflight-good-"));
  const junk = [root];
  function expectFail(label, list, needle) {
    if (!has(list, needle)) problems.push(label + " did not fail (wanted \"" + needle + "\"). got: " + list.join(" | "));
  }
  function expectPass(label, list) {
    if (list.length) problems.push(label + " raised a false positive: " + list.join(" | "));
  }
  try {
    writeFixture(root);
    expectPass("assets", checkAssets(root));
    expectPass("release", checkRelease(root));
    expectPass("registry", checkRegistry(root));
    expectPass("paths", checkPaths(root));
    expectPass("join", checkJoin(root));
    expectPass("syntax", await checkSyntax(root));
    if (releaseDrift(
      { version: "2.92.0", cache: "blockbuster-hub-v123" },
      { version: "2.93.0", cache: "blockbuster-hub-v123" }
    ).indexOf("diverged") === -1) problems.push("release drift did not fail when only HUB.version changed.");
    if (releaseDrift(
      { version: "2.92.0", cache: "blockbuster-hub-v123" },
      { version: "2.93.0", cache: "blockbuster-hub-v124" }
    )) problems.push("release drift failed when version and CACHE both changed.");

    let dir = copyFixture(root); junk.push(dir);
    fs.writeFileSync(path.join(dir, "companions", "ping", "extra.js"), "var extra = 1;\n");
    expectFail("forgotten asset", checkAssets(dir), "extra.js");

    dir = copyFixture(root); junk.push(dir);
    fs.appendFileSync(path.join(dir, "sw.js"), "\n");
    let sw = read(dir, "sw.js").replace("\"./ok.js\"", "\"./ok.js\",\n  \"./nope.js\"");
    fs.writeFileSync(path.join(dir, "sw.js"), sw);
    expectFail("dangling asset", checkAssets(dir), "nope.js");

    dir = copyFixture(root); junk.push(dir);
    sw = read(dir, "sw.js").replace("\"./ok.js\",\n", "\"./ok.js\",\n  \"./ok.js\",\n");
    fs.writeFileSync(path.join(dir, "sw.js"), sw);
    expectFail("duplicate asset", checkAssets(dir), "more than once");

    dir = copyFixture(root); junk.push(dir);
    fs.writeFileSync(path.join(dir, "registry.js"), read(dir, "registry.js").replace("version: \"1.2.3\"", "version: \"1.2\""));
    expectFail("bad version", checkRelease(dir), "major.minor.patch");

    dir = copyFixture(root); junk.push(dir);
    fs.writeFileSync(path.join(dir, "sw.js"), read(dir, "sw.js").replace("blockbuster-hub-v1", "hub-v1"));
    expectFail("bad cache", checkRelease(dir), "blockbuster-hub-v123");

    dir = copyFixture(root); junk.push(dir);
    fs.writeFileSync(path.join(dir, "registry.js"), read(dir, "registry.js").replace("title: \"ping\"", "title: \"\""));
    expectFail("missing title", checkRegistry(dir), "missing title");

    dir = copyFixture(root); junk.push(dir);
    fs.writeFileSync(path.join(dir, "registry.js"), read(dir, "registry.js").replace("companions/ping/index.html", "companions/ping/missing.html"));
    expectFail("missing href", checkRegistry(dir), "does not exist");

    dir = copyFixture(root); junk.push(dir);
    fs.writeFileSync(path.join(dir, "registry.js"), read(dir, "registry.js").replace("\"bg\":\"#000000\"", "\"bg\":\"#ffffff\""));
    expectFail("contrast", checkRegistry(dir), "4.5:1");

    dir = copyFixture(root); junk.push(dir);
    fs.writeFileSync(path.join(dir, "companions", "ping", "index.html"),
      "<body data-companion=\"pong\"><form id=\"join-form\"></form><script src=\"app.js\"></script></body>");
    expectFail("data-companion", checkRegistry(dir), "data-companion");

    dir = copyFixture(root); junk.push(dir);
    fs.writeFileSync(path.join(dir, "registry.js"), read(dir, "registry.js").replace(
      "companions: [",
      "companions: [{ id: \"ping\", title: \"Ping\", blurb: \"A test.\", href: \"companions/ping/index.html\", mark: \"P\", theme: " + JSON.stringify(baseTheme()) + " }, "
    ));
    expectFail("duplicate id", checkRegistry(dir), "2 times");

    dir = copyFixture(root); junk.push(dir);
    fs.writeFileSync(path.join(dir, "index.html"), read(dir, "index.html") + "<script src=\"missing.js\"></script>");
    expectFail("broken script", checkPaths(dir), "missing.js");

    dir = copyFixture(root); junk.push(dir);
    fs.writeFileSync(path.join(dir, "index.html"), read(dir, "index.html") + "<script src=\"/ok.js\"></script>");
    expectFail("absolute path", checkPaths(dir), "root-absolute");

    dir = copyFixture(root); junk.push(dir);
    fs.writeFileSync(path.join(dir, "ok.css"), "body{background:url(\"nope.png\")}");
    expectFail("css url", checkPaths(dir), "nope.png");

    dir = copyFixture(root); junk.push(dir);
    fs.mkdirSync(path.join(dir, "companions", "pong"));
    fs.writeFileSync(path.join(dir, "companions", "pong", "index.html"),
      "<body data-companion=\"pong\"><form id=\"join-form\"></form></body>");
    expectFail("join form", checkJoin(dir), "pong");

    dir = copyFixture(root); junk.push(dir);
    fs.mkdirSync(path.join(dir, "companions", "pong"));
    fs.writeFileSync(path.join(dir, "companions", "pong", "index.html"), "<body data-companion=\"pong\"></body>");
    fs.writeFileSync(path.join(dir, "companions", "quickhost.js"), "var TV_GAMES = [\"ping\", \"pong\"];\n");
    expectFail("routing list", checkJoin(dir), "quickhost.js");

    dir = copyFixture(root); junk.push(dir);
    fs.writeFileSync(path.join(dir, "companions", "ping", "bad.js"), "function {\n");
    expectFail("syntax", await checkSyntax(dir), "node --check");

    dir = copyFixture(root); junk.push(dir);
    fs.writeFileSync(path.join(dir, "bad.json"), "{");
    expectFail("json", await checkSyntax(dir), "not valid JSON");
  } finally {
    junk.forEach(function (dir) { fs.rmSync(dir, { recursive: true, force: true }); });
  }
  return problems;
}

function findBrowser() {
  if (process.env.CHROME_PATH && fs.existsSync(process.env.CHROME_PATH)) return process.env.CHROME_PATH;
  const candidates = [
    "/opt/google/chrome/chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/google-chrome"
  ];
  for (let i = 0; i < candidates.length; i++) {
    if (fs.existsSync(candidates[i])) return candidates[i];
  }
  try {
    const pw = require("playwright");
    const exe = pw.chromium && pw.chromium.executablePath && pw.chromium.executablePath();
    if (exe && fs.existsSync(exe)) return exe;
  } catch (e) {}
  return "";
}

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".mp3": "audio/mpeg",
  ".mp4": "video/mp4",
  ".webm": "video/webm"
};

function startServer(root) {
  const resolved = path.resolve(root);
  const server = http.createServer(function (req, res) {
    let rel = decodeURIComponent(new URL(req.url, "http://127.0.0.1").pathname);
    if (rel.endsWith("/")) rel += "index.html";
    const file = path.resolve(resolved, "." + rel);
    if (file !== resolved && file.indexOf(resolved + path.sep) !== 0) {
      res.writeHead(403);
      res.end();
      return;
    }
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) {
      res.writeHead(404);
      res.end("not found");
      return;
    }
    res.setHeader("Content-Type", MIME[path.extname(file).toLowerCase()] || "application/octet-stream");
    res.setHeader("Cache-Control", "no-store");
    fs.createReadStream(file).pipe(res);
  });
  return new Promise(function (resolve, reject) {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", function () {
      resolve({ server: server, port: server.address().port });
    });
  });
}

function sleep(ms) {
  return new Promise(function (resolve) { setTimeout(resolve, ms); });
}

function contactSheet(dir, shots, dest) {
  const ffmpeg = spawnSync("ffmpeg", ["-version"], { encoding: "utf8" });
  if (ffmpeg.status !== 0) return "ffmpeg is not installed, so the contact sheet was skipped. Individual screenshots are in " + dir + ".";
  const font = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf";
  const haveFont = fs.existsSync(font);
  const w = 320;
  const h = 180;
  const cols = 4;
  const args = ["-y", "-hide_banner", "-loglevel", "error"];
  shots.forEach(function (shot) { args.push("-i", shot.file); });
  const filters = shots.map(function (shot, i) {
    const label = shot.label.replace(/[:'\\]/g, " ");
    const text = haveFont
      ? ",drawtext=fontfile=" + font + ":text='" + label + "':fontsize=14:fontcolor=white:x=8:y=h-22:box=1:boxcolor=0x00000099"
      : "";
    return "[" + i + ":v]scale=" + w + ":" + h + ":force_original_aspect_ratio=decrease,pad=" + w + ":" + h +
      ":(ow-iw)/2:(oh-ih)/2:color=0x14121c,setsar=1" + text + "[s" + i + "]";
  });
  const layout = shots.map(function (_, i) {
    return ((i % cols) * w) + "_" + (Math.floor(i / cols) * h);
  }).join("|");
  const inputs = shots.map(function (_, i) { return "[s" + i + "]"; }).join("");
  filters.push(inputs + "xstack=inputs=" + shots.length + ":layout=" + layout + "[out]");
  args.push("-filter_complex", filters.join(";"), "-map", "[out]", "-frames:v", "1", dest);
  const made = spawnSync("ffmpeg", args, { encoding: "utf8" });
  if (made.status !== 0) return "ffmpeg could not build the contact sheet: " + (made.stderr || "").trim().split("\n").slice(-3).join(" ");
  return "";
}

async function runSmoke(root, outDir) {
  const problems = [];
  const browser = findBrowser();
  if (!browser) {
    return ["--smoke needs Chrome or Chromium on PATH, or CHROME_PATH. The fast preflight does not need a browser."];
  }
  fs.mkdirSync(outDir, { recursive: true });
  const started = await startServer(root);
  const udd = fs.mkdtempSync(path.join(os.tmpdir(), "preflight-chrome-"));
  const chrome = spawn(browser, [
    "--headless=new",
    "--disable-gpu",
    "--no-sandbox",
    "--disable-dev-shm-usage",
    "--disable-extensions",
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-background-networking",
    "--hide-scrollbars",
    "--remote-debugging-port=0",
    "--user-data-dir=" + udd,
    "about:blank"
  ], { detached: true, stdio: "ignore" });
  function stopChrome() {
    try { process.kill(-chrome.pid, "SIGKILL"); } catch (e) {
      try { chrome.kill("SIGKILL"); } catch (e2) {}
    }
  }
  const shots = [];
  try {
    let dbg = 0;
    for (let i = 0; i < 50; i++) {
      await sleep(100);
      const marker = path.join(udd, "DevToolsActivePort");
      if (fs.existsSync(marker)) {
        dbg = Number(fs.readFileSync(marker, "utf8").split("\n")[0]);
        break;
      }
    }
    if (!dbg) return ["Chrome did not open a DevTools port, so --smoke could not run."];
    const version = await fetch("http://127.0.0.1:" + dbg + "/json/version").then(function (res) { return res.json(); });
    const ws = new WebSocket(version.webSocketDebuggerUrl);
    await new Promise(function (resolve, reject) {
      ws.addEventListener("open", resolve);
      ws.addEventListener("error", reject);
    });
    let nextId = 0;
    const pending = new Map();
    const bucket = { errors: [], missing: [], loaded: false };
    const origin = "http://127.0.0.1:" + started.port;
    ws.addEventListener("message", function (ev) {
      const msg = JSON.parse(ev.data);
      if (msg.id && pending.has(msg.id)) {
        const waiter = pending.get(msg.id);
        pending.delete(msg.id);
        clearTimeout(waiter.timer);
        if (msg.error) waiter.reject(new Error(msg.error.message || "CDP error"));
        else waiter.resolve(msg.result || {});
        return;
      }
      if (msg.method === "Runtime.exceptionThrown") {
        const details = (msg.params && msg.params.exceptionDetails) || {};
        const desc = (details.exception && details.exception.description) || details.text || "uncaught exception";
        bucket.errors.push(String(desc).split("\n")[0]);
      }
      if (msg.method === "Network.responseReceived") {
        const response = msg.params && msg.params.response;
        if (!response) return;
        const url = response.url || "";
        if (response.status >= 400 && url.indexOf(origin) === 0 && !/\/favicon\.ico(?:$|\?)/.test(url)) {
          bucket.missing.push(response.status + " " + url.slice(origin.length));
        }
      }
      if (msg.method === "Page.loadEventFired") bucket.loaded = true;
    });
    function send(method, params, sessionId) {
      const id = ++nextId;
      return new Promise(function (resolve, reject) {
        const timer = setTimeout(function () {
          pending.delete(id);
          reject(new Error(method + " timed out"));
        }, 20000);
        pending.set(id, { resolve: resolve, reject: reject, timer: timer });
        const message = { id: id, method: method, params: params || {} };
        if (sessionId) message.sessionId = sessionId;
        ws.send(JSON.stringify(message));
      });
    }
    const created = await send("Target.createTarget", { url: "about:blank" });
    const attached = await send("Target.attachToTarget", { targetId: created.targetId, flatten: true });
    const sessionId = attached.sessionId;
    await send("Page.enable", {}, sessionId);
    await send("Runtime.enable", {}, sessionId);
    await send("Network.enable", {}, sessionId);
    let n = 0;
    for (let v = 0; v < SMOKE_VIEWS.length; v++) {
      const view = SMOKE_VIEWS[v];
      await send("Emulation.setDeviceMetricsOverride", {
        width: view.width,
        height: view.height,
        deviceScaleFactor: 1,
        mobile: view.mobile
      }, sessionId);
      for (let p = 0; p < SMOKE_PAGES.length; p++) {
        const page = SMOKE_PAGES[p];
        bucket.errors = [];
        bucket.missing = [];
        bucket.loaded = false;
        await send("Page.navigate", { url: origin + "/" + page }, sessionId);
        const startedAt = Date.now();
        while (!bucket.loaded && Date.now() - startedAt < 20000) await sleep(50);
        await sleep(800);
        const errs = Array.from(new Set(bucket.errors));
        const missing = Array.from(new Set(bucket.missing));
        if (!bucket.loaded) problems.push("smoke " + page + " (" + view.name + ") did not fire load within 20s.");
        errs.forEach(function (err) {
          problems.push("smoke " + page + " (" + view.name + ") uncaught error: " + err.slice(0, 300));
        });
        missing.forEach(function (item) {
          problems.push("smoke " + page + " (" + view.name + ") local asset " + item);
        });
        n += 1;
        const name = String(n).padStart(2, "0") + "-" + page.replace(/[/.]/g, "-") + "-" + view.name + ".png";
        const file = path.join(outDir, name);
        const shot = await send("Page.captureScreenshot", { format: "png" }, sessionId);
        fs.writeFileSync(file, Buffer.from(shot.data, "base64"));
        shots.push({
          file: file,
          label: page.replace(/^companions\//, "").replace(/\/index\.html$/, "").replace(/\.html$/, "") + " " + view.name
        });
        if (bucket.loaded && !errs.length && !missing.length) console.log("ok   smoke " + page + " " + view.name);
      }
    }
    try { ws.close(); } catch (e) {}
  } finally {
    stopChrome();
    await new Promise(function (resolve) { started.server.close(resolve); });
    fs.rmSync(udd, { recursive: true, force: true });
  }
  if (shots.length) {
    const sheet = path.join(outDir, "contact.png");
    const note = contactSheet(outDir, shots, sheet);
    fs.writeFileSync(path.join(outDir, "index.txt"), shots.map(function (shot) {
      return path.basename(shot.file) + "  " + shot.label;
    }).join("\n") + "\n");
    if (note) console.log("note " + note);
    else console.log("ok   smoke contact sheet " + sheet);
  }
  return problems;
}

function parseArgs(argv) {
  const out = { smoke: false, selfOnly: false, help: false, smokeOut: "" };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--smoke") out.smoke = true;
    else if (arg === "--self-test") out.selfOnly = true;
    else if (arg === "--help" || arg === "-h") out.help = true;
    else if (arg === "--smoke-out") out.smokeOut = argv[++i] || "";
    else if (arg.indexOf("--smoke-out=") === 0) out.smokeOut = arg.slice("--smoke-out=".length);
    else return { error: "Unknown argument " + arg + ". Try --help." };
  }
  return out;
}

function help() {
  console.log("Usage: node scripts/preflight.js [--smoke] [--smoke-out dir] [--self-test]");
  console.log("Fast static checks plus the existing release scripts. --smoke adds headless Chrome.");
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.error) {
    console.log("FAIL " + args.error);
    return 1;
  }
  if (args.help) {
    help();
    return 0;
  }
  const started = Date.now();
  let failed = 0;
  console.log("preflight");
  const self = await selfTest();
  failed += report("self-test (broken fixtures failed as expected)", self);
  if (args.selfOnly) {
    console.log(failed ? failed + " failed" : "all ok");
    return failed ? 1 : 0;
  }
  failed += runReleaseScripts(ROOT).length;
  failed += report("sw.js ASSETS matches runtime files", checkAssets(ROOT));
  const release = checkRelease(ROOT);
  failed += report(release.length ? "HUB.version and CACHE" : "HUB.version " + (parseVersions(read(ROOT, "registry.js"))[0] || "?") + " and CACHE " + (parseCaches(read(ROOT, "sw.js"))[0] || "?"), release);
  failed += report("registry companions", checkRegistry(ROOT));
  failed += report("HTML and CSS paths", checkPaths(ROOT));
  failed += report("HUB.GAMES join routing", checkJoin(ROOT));
  const couch = spawnSync(process.execPath, [path.join("scripts", "couch-night", "run.js"), "--smoke"], {
    cwd: ROOT,
    encoding: "utf8",
    timeout: 180000,
    maxBuffer: 8 * 1024 * 1024
  });
  if (couch.error) {
    failed += 1;
    console.log("FAIL couch-night smoke did not finish: " + couch.error.message);
  } else if (couch.status !== 0) {
    failed += 1;
    console.log("FAIL couch-night smoke exited " + couch.status);
    ((couch.stdout || "") + (couch.stderr || "")).trim().split("\n").slice(-30).forEach(function (line) {
      console.log("  " + line);
    });
  } else {
    console.log("ok   couch-night hub wiring smoke");
  }
  const syntax = await checkSyntax(ROOT);
  const syntaxLabel = "syntax (" + (syntax.counts ? syntax.counts.js : "?") + " js, " + (syntax.counts ? syntax.counts.json : "?") + " json)";
  failed += report(syntaxLabel, syntax);
  if (args.smoke) {
    const outDir = args.smokeOut
      ? path.resolve(args.smokeOut)
      : fs.mkdtempSync(path.join(os.tmpdir(), "blockbuster-preflight-"));
    const smoke = await runSmoke(ROOT, outDir);
    if (smoke.length) {
      smoke.forEach(function (item) { console.log("FAIL " + item); });
      failed += smoke.length;
    } else {
      console.log("ok   smoke " + outDir);
    }
  }
  const seconds = ((Date.now() - started) / 1000).toFixed(1);
  console.log(failed ? failed + " failed (" + seconds + "s)" : "all ok (" + seconds + "s)");
  return failed ? 1 : 0;
}

if (require.main === module) {
  main().then(function (code) { process.exit(code); }).catch(function (err) {
    console.error(err && err.stack ? err.stack : err);
    process.exit(1);
  });
}

module.exports = {
  checkAssets: checkAssets,
  checkRelease: checkRelease,
  checkRegistry: checkRegistry,
  checkPaths: checkPaths,
  checkJoin: checkJoin,
  checkSyntax: checkSyntax,
  releaseDrift: releaseDrift,
  selfTest: selfTest
};
