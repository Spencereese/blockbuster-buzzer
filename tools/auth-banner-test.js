/* Headless Chrome check for the shared sign-in banner.
   node tools/auth-banner-test.js
   At 390x844 (and 375x667) the "Save your name and scores" banner must not
   overlap a bottom reaction row or end-screen action button, the dismiss
   control must remove it for the session, and the page must stay error-free. */
var http = require("http");
var fs = require("fs");
var path = require("path");
var os = require("os");
var cp = require("child_process");

var fails = 0;
function ok(c, m) {
  if (!c) { fails++; console.log("FAIL " + m); }
  else console.log("ok   " + m);
}

var root = path.resolve(__dirname, "..");
var src = fs.readFileSync(path.join(root, "gn-life.js"), "utf8");
ok(src.indexOf("Save your name and scores") !== -1, "banner copy lives in gn-life.js");
ok(src.indexOf("is-auth") !== -1, "sign-in banner has its own layout class");
ok(src.indexOf("gn-nudge-session") !== -1, "dismiss is remembered for the session");
ok(!/=>/.test(src) && !/\b(let|const)\s/.test(src) && !/`/.test(src) && !/\bclass\s+\w+/.test(src), "gn-life.js stays ES5");

var FIXTURE = [
  "<!doctype html><html><head><meta charset=\"utf-8\">",
  "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">",
  "<title>End screen</title><style>",
  "html,body{height:100%;margin:0;background:#17141f;color:#f7f2ea;font-family:\"Helvetica Neue\",sans-serif}",
  "body{min-height:100%;display:flex;flex-direction:column}",
  ".game-bar{height:48px;flex:none;display:flex;align-items:center;justify-content:center;",
  "background:rgba(18,14,26,.94);border-bottom:1px solid rgba(255,176,140,.58);font-weight:800;letter-spacing:.06em}",
  "main{flex:1;display:flex;flex-direction:column;padding:12px 16px 16px;min-height:0}",
  ".end{flex:1;display:flex;flex-direction:column;min-height:0}",
  "h1{font-size:28px;margin:8px 0 12px}",
  ".score{display:flex;justify-content:space-between;padding:10px 12px;margin:0 0 8px;border-radius:12px;background:#262233}",
  ".end-actions{margin-top:auto}",
  "#play-again{width:100%;min-height:56px;border:0;border-radius:14px;background:#ff8a5b;color:#2a140e;font-weight:800;font-size:17px}",
  ".t-reacts,.rx-bar{display:flex;justify-content:center;gap:8px;margin:12px 0 0}",
  ".t-react,.rx-btn{width:48px;height:48px;border-radius:50%;border:1px solid rgba(255,176,140,.58);background:#1c1829;color:#f7f2ea;font-size:18px}",
  "</style></head><body>",
  "<header class=\"game-bar\">TV Trivia</header>",
  "<main><section class=\"end\">",
  "<h1>Final scores</h1>",
  "<div class=\"score\"><span>Ada</span><b>1200</b></div>",
  "<div class=\"score\"><span>Bea</span><b>900</b></div>",
  "<div class=\"score\"><span>Cam</span><b>700</b></div>",
  "<div class=\"end-actions\">",
  "<button type=\"button\" class=\"btn\" id=\"play-again\">Play again</button>",
  "<div class=\"t-reacts rx-bar\" role=\"group\" aria-label=\"Send a reaction to the TV\">",
  "<button type=\"button\" class=\"t-react rx-btn\" aria-label=\"Cheer\">A</button>",
  "<button type=\"button\" class=\"t-react rx-btn\" aria-label=\"Laugh\">B</button>",
  "<button type=\"button\" class=\"t-react rx-btn\" aria-label=\"Wow\">C</button>",
  "<button type=\"button\" class=\"t-react rx-btn\" aria-label=\"Groan\">D</button>",
  "</div></div></section></main>",
  "<script src=\"/gn-life.js\"></script>",
  "<script>",
  "if (location.search.indexOf(\"fresh=1\") !== -1) {",
  "  try { localStorage.removeItem(\"gn-nudge-signin\"); } catch (e) {}",
  "  try { sessionStorage.removeItem(\"gn-nudge-session\"); } catch (e) {}",
  "}",
  "GnLife.sync({ life: {} }, {",
  "  side: \"phone\", over: true, anon: true, code: \"ABCD\", game: \"trivia\",",
  "  profile: \"/profile.html\",",
  "  now: function () { return Date.now(); },",
  "  write: function () { return Promise.resolve(); }",
  "});",
  "</script></body></html>"
].join("");

function startServer() {
  return new Promise(function (resolve) {
    var server = http.createServer(function (req, res) {
      var url = (req.url || "/").split("?")[0];
      if (url === "/__auth-banner.html") {
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
        res.end(FIXTURE);
        return;
      }
      var rel = decodeURIComponent(url).replace(/^\/+/, "");
      var file = path.resolve(root, rel);
      if (file !== root && file.indexOf(root + path.sep) !== 0) {
        res.writeHead(403); res.end("no"); return;
      }
      fs.readFile(file, function (err, buf) {
        if (err) { res.writeHead(404); res.end("missing"); return; }
        var ext = path.extname(file);
        var type = ext === ".js" ? "text/javascript" : ext === ".css" ? "text/css" : ext === ".html" ? "text/html" : "application/octet-stream";
        res.writeHead(200, { "Content-Type": type, "Cache-Control": "no-store" });
        res.end(buf);
      });
    });
    server.listen(0, "127.0.0.1", function () { resolve(server); });
  });
}

function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

function chromeBin() {
  var list = ["/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/local/bin/google-chrome"];
  for (var i = 0; i < list.length; i++) if (fs.existsSync(list[i])) return list[i];
  return "google-chrome";
}

function launchChrome(port, dataDir) {
  return cp.spawn(chromeBin(), [
    "--headless=new",
    "--no-sandbox",
    "--disable-gpu",
    "--disable-dev-shm-usage",
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-extensions",
    "--hide-scrollbars",
    "--remote-allow-origins=*",
    "--remote-debugging-port=" + port,
    "--user-data-dir=" + dataDir,
    "--window-size=390,844",
    "about:blank"
  ], { stdio: "ignore" });
}

function httpJson(method, url) {
  return new Promise(function (resolve, reject) {
    var u = new URL(url);
    var req = http.request({
      hostname: u.hostname,
      port: u.port,
      path: u.pathname + u.search,
      method: method
    }, function (res) {
      var body = "";
      res.on("data", function (c) { body += c; });
      res.on("end", function () {
        try { resolve(JSON.parse(body)); }
        catch (e) { reject(new Error(method + " " + u.pathname + " -> " + body.slice(0, 240))); }
      });
    });
    req.on("error", reject);
    req.end();
  });
}

function connect(wsUrl) {
  var ws = new WebSocket(wsUrl);
  var next = 1;
  var pending = {};
  var errors = [];
  var listeners = { load: [] };
  return new Promise(function (resolve, reject) {
    ws.addEventListener("open", function () { resolve(api); });
    ws.addEventListener("error", function () { reject(new Error("websocket failed")); });
    ws.addEventListener("message", function (ev) {
      var msg = JSON.parse(ev.data);
      if (msg.id && pending[msg.id]) {
        var p = pending[msg.id];
        delete pending[msg.id];
        if (msg.error) p.reject(new Error(msg.error.message || "cdp error"));
        else p.resolve(msg.result || {});
        return;
      }
      if (msg.method === "Page.loadEventFired") listeners.load.forEach(function (fn) { fn(); });
      if (msg.method === "Runtime.exceptionThrown") {
        var d = msg.params && msg.params.exceptionDetails;
        var text = (d && (d.text || (d.exception && d.exception.description))) || "page exception";
        errors.push(String(text));
      }
      if (msg.method === "Runtime.consoleAPICalled" && msg.params && msg.params.type === "error") {
        var args = msg.params.args || [];
        var line = args.map(function (a) { return a.value != null ? String(a.value) : (a.description || ""); }).join(" ");
        if (!/favicon/i.test(line)) errors.push(line || "console error");
      }
    });
    var api = {
      errors: errors,
      send: function (method, params) {
        var id = next++;
        return new Promise(function (res, rej) {
          pending[id] = { resolve: res, reject: rej };
          ws.send(JSON.stringify({ id: id, method: method, params: params || {} }));
        });
      },
      onLoad: function (fn) { listeners.load.push(fn); },
      close: function () { try { ws.close(); } catch (e) {} }
    };
  });
}

function evalJson(cdp, expression) {
  return cdp.send("Runtime.evaluate", { expression: expression, returnByValue: true }).then(function (res) {
    if (res.exceptionDetails) throw new Error(res.exceptionDetails.text || "eval failed");
    return res.result && res.result.value;
  });
}

function waitFor(fn, ms) {
  var start = Date.now();
  return new Promise(function (resolve, reject) {
    (function tick() {
      Promise.resolve().then(fn).then(function (v) {
        if (v) resolve(v);
        else if (Date.now() - start > ms) reject(new Error("timed out"));
        else setTimeout(tick, 80);
      }, reject);
    })();
  });
}

var MEASURE = [
  "(function () {",
  "  function lum(rgb) {",
  "    var m = /rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)/.exec(rgb || '');",
  "    if (!m) return 0;",
  "    function ch(v) { v = v / 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }",
  "    return 0.2126 * ch(+m[1]) + 0.7152 * ch(+m[2]) + 0.0722 * ch(+m[3]);",
  "  }",
  "  function contrast(fg, bg) {",
  "    var a = lum(fg), b = lum(bg);",
  "    var hi = Math.max(a, b), lo = Math.min(a, b);",
  "    return (hi + 0.05) / (lo + 0.05);",
  "  }",
  "  function bgOf(el) {",
  "    var n = el;",
  "    while (n) {",
  "      var c = getComputedStyle(n).backgroundColor;",
  "      var m = /rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)(?:,\\s*([\\d.]+))?/.exec(c);",
  "      if (m && (m[4] == null || +m[4] > 0.4)) return c;",
  "      n = n.parentElement;",
  "    }",
  "    return 'rgb(0,0,0)';",
  "  }",
  "  function box(el) { var r = el.getBoundingClientRect(); return { top: r.top, left: r.left, right: r.right, bottom: r.bottom, width: r.width, height: r.height }; }",
  "  var el = document.getElementById('gn-nudge');",
  "  if (!el || /is-gone/.test(el.className) || parseFloat(getComputedStyle(el).opacity) < 0.99) return null;",
  "  var sign = el.querySelector('a[data-n=\"go\"]');",
  "  var dismiss = el.querySelector('button.gnl-x');",
  "  var text = el.querySelector('.gnl-tx');",
  "  var controls = [].slice.call(document.querySelectorAll('.t-reacts, .rx-bar, .end-actions, #play-again, .t-forward'));",
  "  return {",
  "    banner: box(el),",
  "    sign: box(sign),",
  "    dismiss: box(dismiss),",
  "    dismissLabel: dismiss.getAttribute('aria-label'),",
  "    text: text.textContent,",
  "    position: getComputedStyle(el).position,",
  "    textContrast: contrast(getComputedStyle(text).color, bgOf(text)),",
  "    signContrast: contrast(getComputedStyle(sign).color, bgOf(sign)),",
  "    dismissContrast: contrast(getComputedStyle(dismiss).color, bgOf(dismiss)),",
  "    controls: controls.map(function (node) { return { id: node.id || node.className, box: box(node) }; }),",
  "    scrollWidth: document.documentElement.scrollWidth,",
  "    clientWidth: document.documentElement.clientWidth,",
  "    innerWidth: window.innerWidth,",
  "    innerHeight: window.innerHeight,",
  "    bannerScroll: el.scrollWidth,",
  "    bannerClient: el.clientWidth",
  "  };",
  "})()"
].join("\n");

function overlaps(a, b) {
  var x = Math.min(a.right, b.right) - Math.max(a.left, b.left);
  var y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  return x > 0 && y > 0;
}

function checkLayout(data, label) {
  ok(!!data, label + " banner is visible");
  if (!data) return;
  ok(data.text.indexOf("Save your name and scores") !== -1, label + " shows Save your name and scores");
  ok(data.position !== "fixed", label + " banner is in normal flow (" + data.position + ")");
  ok(data.banner.bottom < data.innerHeight * 0.5, label + " banner stays in the top half");
  ok(data.banner.left >= -1 && data.banner.right <= data.innerWidth + 1, label + " banner stays inside the viewport");
  ok(data.scrollWidth <= data.clientWidth + 1, label + " page has no horizontal overflow (" + data.scrollWidth + "/" + data.clientWidth + ")");
  ok(data.bannerScroll <= data.bannerClient + 1, label + " banner has no horizontal overflow");
  ok(data.sign.width >= 44 && data.sign.height >= 44, label + " sign-in hit area is " + Math.round(data.sign.width) + "x" + Math.round(data.sign.height));
  ok(data.dismiss.width >= 44 && data.dismiss.height >= 44, label + " dismiss hit area is " + Math.round(data.dismiss.width) + "x" + Math.round(data.dismiss.height));
  ok(data.dismissLabel === "Dismiss", label + " dismiss has an accessible name");
  ok(data.textContrast >= 4.5, label + " text contrast " + data.textContrast.toFixed(2) + ":1");
  ok(data.signContrast >= 4.5, label + " sign-in contrast " + data.signContrast.toFixed(2) + ":1");
  ok(data.dismissContrast >= 4.5, label + " dismiss contrast " + data.dismissContrast.toFixed(2) + ":1");
  var reactions = data.controls.filter(function (c) { return /t-reacts|rx-bar/.test(c.id); });
  var actions = data.controls.filter(function (c) { return /play-again|end-actions|t-forward/.test(c.id); });
  ok(reactions.length > 0 && actions.length > 0, label + " found a reaction row and an action button");
  data.controls.forEach(function (c) {
    var hit = overlaps(data.banner, c.box);
    var gap = c.box.top - data.banner.bottom;
    ok(!hit, label + " banner does not overlap " + c.id);
    ok(gap >= 24, label + " clearance above " + c.id + " is " + Math.round(gap) + "px");
  });
}

async function setViewport(cdp, w, h) {
  await cdp.send("Emulation.setDeviceMetricsOverride", {
    width: w, height: h, deviceScaleFactor: 1, mobile: true
  });
}

async function openFresh(cdp, pageUrl) {
  var loaded = new Promise(function (resolve) { cdp.onLoad(resolve); });
  await cdp.send("Page.navigate", { url: pageUrl });
  await Promise.race([loaded, sleep(8000)]);
  return waitFor(function () { return evalJson(cdp, MEASURE); }, 8000);
}

async function main() {
  var server = await startServer();
  var port = server.address().port;
  var page = "http://127.0.0.1:" + port + "/__auth-banner.html";
  var dbg = 9229;
  var dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "gn-banner-"));
  var chrome = launchChrome(dbg, dataDir);
  var cdp = null;
  try {
    var version = null;
    for (var i = 0; i < 40; i++) {
      try { version = await httpJson("GET", "http://127.0.0.1:" + dbg + "/json/version"); break; }
      catch (e) { await sleep(150); }
    }
    if (!version) throw new Error("Chrome did not open a debugging port");
    var target = await httpJson("PUT", "http://127.0.0.1:" + dbg + "/json/new?" + encodeURIComponent("about:blank"));
    cdp = await connect(target.webSocketDebuggerUrl);
    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");
    await setViewport(cdp, 390, 844);
    var data = await openFresh(cdp, page + "?fresh=1");
    checkLayout(data, "390x844");
    if (data) {
      var shot = await cdp.send("Page.captureScreenshot", { format: "png" });
      var outDir = "/opt/cursor/artifacts";
      fs.mkdirSync(outDir, { recursive: true });
      var out = path.join(outDir, "auth-banner-end-390x844.png");
      fs.writeFileSync(out, Buffer.from(shot.data, "base64"));
      ok(fs.statSync(out).size > 1000, "saved " + out);
    }
    await evalJson(cdp, "document.querySelector('#gn-nudge button.gnl-x').click()");
    await waitFor(async function () {
      var gone = await evalJson(cdp, "!document.getElementById('gn-nudge')");
      return gone ? true : null;
    }, 2000);
    ok(true, "dismiss removes the banner");
    var session = await evalJson(cdp, "sessionStorage.getItem('gn-nudge-session')");
    ok(session === "1", "dismiss sticks for the session");
    var still = await evalJson(cdp, "!!document.getElementById('gn-nudge')");
    ok(!still, "banner stays gone after dismiss");
    var reloaded = new Promise(function (resolve) { cdp.onLoad(resolve); });
    await cdp.send("Page.navigate", { url: page });
    await Promise.race([reloaded, sleep(8000)]);
    await sleep(3200);
    var back = await evalJson(cdp, "!!document.getElementById('gn-nudge')");
    ok(!back, "banner stays dismissed after a same-session reload");
    await setViewport(cdp, 375, 667);
    var narrow = await openFresh(cdp, page + "?fresh=1&w=375");
    checkLayout(narrow, "375x667");
    ok(cdp.errors.length === 0, "no console or page errors" + (cdp.errors.length ? " (" + cdp.errors.join(" | ") + ")" : ""));
  } finally {
    if (cdp) cdp.close();
    try { chrome.kill("SIGKILL"); } catch (e) {}
    server.close();
    try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch (e) {}
  }
  console.log(fails ? fails + " failed" : "all ok");
  process.exit(fails ? 1 : 0);
}

main().catch(function (err) {
  console.log("FAIL " + (err && err.stack ? err.stack : err));
  process.exit(1);
});
