/* Monty on the TV screens. Headless Chrome at 1280x720.
   node tools/monty-tv-test.js
   Player phone pages must not load the voice host. */
var fs = require("fs");
var path = require("path");
var http = require("http");
var os = require("os");
var child = require("child_process");

var fails = 0;
function ok(cond, msg) {
  if (!cond) { fails++; console.log("FAIL " + msg); }
  else console.log("ok   " + msg);
}

var root = path.join(__dirname, "..");
function read(rel) { return fs.readFileSync(path.join(root, rel), "utf8"); }

var PHONES = ["companions/trivia/index.html", "companions/wheel/index.html", "companions/close/index.html", "companions/trivia/app.js", "companions/wheel/app.js", "companions/close/app.js"];
PHONES.forEach(function (rel) {
  ok(read(rel).indexOf("gn-voice.js") === -1 && read(rel).indexOf("GNHost") === -1, rel + " does not load Monty");
});
ok(read("companions/wheel/tv.html").indexOf("../../gn-voice.js") !== -1, "wheel TV loads ../../gn-voice.js");
ok(read("companions/close/tv.html").indexOf("../../gn-voice.js") !== -1, "close TV loads ../../gn-voice.js");
ok(read("companions/trivia/tv.js").indexOf("/gn-voice.js") !== -1 && read("companions/trivia/tv.js").indexOf("/../../gn-voice.js") === -1, "trivia TV loads gn-voice.js inside the site");
ok(read("companions/wheel/tv.html").indexOf('id="tv-host"') !== -1, "wheel header has the Host pill");
ok(read("companions/close/tv.html").indexOf('id="tv-host"') !== -1, "close header has the Host pill");
["companions/trivia/tv.js", "companions/wheel/tv.js", "companions/close/tv.js", "gn-voice.js"].forEach(function (rel) {
  var src = read(rel);
  ok(src.indexOf("GNHost.cue") !== -1 || src.indexOf("cue: cue") !== -1, rel + " is wired to the host cue");
  var check = child.spawnSync(process.execPath, ["--check", rel], { cwd: root, encoding: "utf8" });
  ok(check.status === 0, rel + " parses");
});

var MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".png": "image/png",
  ".mp3": "audio/mpeg",
  ".svg": "image/svg+xml",
  ".webmanifest": "application/manifest+json"
};

function startServer() {
  var server = http.createServer(function (req, res) {
    var rel = decodeURIComponent(new URL(req.url, "http://127.0.0.1").pathname);
    if (rel.endsWith("/")) rel += "index.html";
    var file = path.resolve(root, "." + rel);
    if (file !== root && file.indexOf(root + path.sep) !== 0) { res.writeHead(403); res.end(); return; }
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); res.end("not found"); return; }
    res.setHeader("Content-Type", MIME[path.extname(file).toLowerCase()] || "application/octet-stream");
    res.setHeader("Cache-Control", "no-store");
    fs.createReadStream(file).pipe(res);
  });
  return new Promise(function (resolve, reject) {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", function () { resolve(server); });
  });
}

function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

function findBrowser() {
  if (process.env.CHROME_PATH && fs.existsSync(process.env.CHROME_PATH)) return process.env.CHROME_PATH;
  var candidates = ["/opt/google/chrome/chrome", "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser"];
  for (var i = 0; i < candidates.length; i++) if (fs.existsSync(candidates[i])) return candidates[i];
  return "";
}

var GAMES = [
  { id: "trivia", label: "TV Trivia", path: "/tv.html?room=PLAY&preview=host", mid: "/tv.html?room=PLAY&preview=mid", skip: "click", file: "trivia-intro.mp3", shot: "monty-intro-trivia.png" },
  { id: "wheel", label: "Wheel of Misfortune", path: "/companions/wheel/tv.html?preview=host", mid: "/companions/wheel/tv.html?preview=mid", skip: "Space", file: "wheel-intro.mp3", shot: "monty-intro-wheel.png" },
  { id: "close", label: "Close Enough", path: "/companions/close/tv.html?preview=host", mid: "/companions/close/tv.html?preview=mid", skip: "Escape", file: "close-intro.mp3", shot: "monty-intro-close.png" }
];

async function main() {
  var browser = findBrowser();
  if (!browser) {
    ok(false, "Chrome is installed");
    console.log(fails + " failed");
    process.exit(1);
  }
  var server = await startServer();
  var origin = "http://127.0.0.1:" + server.address().port;
  var udd = fs.mkdtempSync(path.join(os.tmpdir(), "monty-tv-"));
  var shotDir = "/opt/cursor/artifacts";
  fs.mkdirSync(shotDir, { recursive: true });
  var chrome = child.spawn(browser, [
    "--headless=new",
    "--disable-gpu",
    "--no-sandbox",
    "--disable-dev-shm-usage",
    "--disable-extensions",
    "--no-first-run",
    "--hide-scrollbars",
    "--autoplay-policy=no-user-gesture-required",
    "--window-size=1280,720",
    "--remote-debugging-port=0",
    "--user-data-dir=" + udd,
    "about:blank"
  ], { detached: true, stdio: "ignore" });
  function stopChrome() {
    try { process.kill(-chrome.pid, "SIGKILL"); } catch (e) {
      try { chrome.kill("SIGKILL"); } catch (e2) {}
    }
  }

  var shots = [];
  try {
    var dbg = 0;
    for (var i = 0; i < 50; i++) {
      await sleep(100);
      var marker = path.join(udd, "DevToolsActivePort");
      if (fs.existsSync(marker)) {
        dbg = Number(fs.readFileSync(marker, "utf8").split("\n")[0]);
        break;
      }
    }
    ok(dbg > 0, "Chrome opened a DevTools port");
    if (!dbg) throw new Error("no devtools port");
    var version = await fetch("http://127.0.0.1:" + dbg + "/json/version").then(function (res) { return res.json(); });
    var ws = new WebSocket(version.webSocketDebuggerUrl);
    await new Promise(function (resolve, reject) {
      ws.addEventListener("open", resolve);
      ws.addEventListener("error", reject);
    });
    var nextId = 0;
    var pending = new Map();
    var bucket = { errors: [], missing: [] };
    var heard = {};
    ws.addEventListener("message", function (ev) {
      var msg = JSON.parse(ev.data);
      if (msg.id && pending.has(msg.id)) {
        var waiter = pending.get(msg.id);
        pending.delete(msg.id);
        clearTimeout(waiter.timer);
        if (msg.error) waiter.reject(new Error(msg.error.message || "CDP error"));
        else waiter.resolve(msg.result || {});
        return;
      }
      if (msg.method === "Runtime.exceptionThrown") {
        var details = (msg.params && msg.params.exceptionDetails) || {};
        var desc = (details.exception && details.exception.description) || details.text || "uncaught exception";
        bucket.errors.push(String(desc).split("\n")[0]);
      }
      if (msg.method === "Runtime.consoleAPICalled" && msg.params && msg.params.type === "error") {
        var args = msg.params.args || [];
        var text = args.map(function (a) { return a.value || a.description || ""; }).join(" ");
        if (text) bucket.errors.push(text.split("\n")[0]);
      }
      if (msg.method === "Network.responseReceived") {
        var response = msg.params && msg.params.response;
        if (!response) return;
        var url = response.url || "";
        if (response.status >= 400 && url.indexOf(origin) === 0 && !/\/favicon\.ico(?:$|\?)/.test(url)) {
          bucket.missing.push(response.status + " " + url.slice(origin.length));
        }
        if (response.status === 200 && url.indexOf("/assets/host/monty-radio/") !== -1) {
          heard[url.split("/").pop().split("?")[0]] = true;
        }
      }
    });
    function send(method, params, sessionId) {
      var id = ++nextId;
      return new Promise(function (resolve, reject) {
        var timer = setTimeout(function () {
          pending.delete(id);
          reject(new Error(method + " timed out"));
        }, 20000);
        pending.set(id, { resolve: resolve, reject: reject, timer: timer });
        var message = { id: id, method: method, params: params || {} };
        if (sessionId) message.sessionId = sessionId;
        ws.send(JSON.stringify(message));
      });
    }
    var created = await send("Target.createTarget", { url: "about:blank" });
    var attached = await send("Target.attachToTarget", { targetId: created.targetId, flatten: true });
    var sessionId = attached.sessionId;
    await send("Page.enable", {}, sessionId);
    await send("Runtime.enable", {}, sessionId);
    await send("Network.enable", {}, sessionId);
    await send("Emulation.setDeviceMetricsOverride", {
      width: 1280, height: 720, deviceScaleFactor: 1, mobile: false
    }, sessionId);
    await send("Page.addScriptToEvaluateOnNewDocument", {
      source: "try{localStorage.setItem('gn_host_voice_id','goofy-barker');localStorage.removeItem('gn_host_voice_migrated');localStorage.setItem('gn_host_voice','1');localStorage.setItem('gn-tv-mute','0');localStorage.removeItem('bb-hub-settings');}catch(e){}"
    }, sessionId);

    function evaluate(expression) {
      return send("Runtime.evaluate", { expression: expression, returnByValue: true, awaitPromise: true }, sessionId).then(function (result) {
        if (result.exceptionDetails) {
          var details = result.exceptionDetails;
          var desc = (details.exception && details.exception.description) || details.text || "eval failed";
          throw new Error(String(desc).split("\n")[0]);
        }
        return result.result ? result.result.value : undefined;
      });
    }
    async function waitFor(expression, ms, label) {
      var start = Date.now();
      var last = null;
      while (Date.now() - start < ms) {
        last = await evaluate(expression);
        if (last) return last;
        await sleep(40);
      }
      throw new Error("timeout " + label + ": " + JSON.stringify(last));
    }
    async function go(urlPath) {
      bucket.errors = [];
      bucket.missing = [];
      await send("Page.navigate", { url: origin + urlPath }, sessionId);
      await waitFor("document.readyState === 'complete' && !!(window.GNHost && document.getElementById('tv-host') && window.__montyPreview)", 15000, "load " + urlPath);
      await sleep(150);
    }
    async function key(name, code, vk) {
      await send("Input.dispatchKeyEvent", {
        type: "keyDown", key: name, code: code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, text: name === " " ? " " : ""
      }, sessionId);
      await send("Input.dispatchKeyEvent", {
        type: "keyUp", key: name, code: code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk
      }, sessionId);
    }
    async function skipWith(how) {
      if (how === "click") await evaluate("document.querySelector('.gnv-skip').click()");
      else if (how === "Enter") await key("Enter", "Enter", 13);
      else if (how === "Space") await key(" ", "Space", 32);
      else await key("Escape", "Escape", 27);
    }
    function arm() {
      return evaluate("(function(){window.__montyLog={intro:0,done:0,sting:[],at:0};var intro=GNHost.intro,sting=GNHost.sting;GNHost.intro=function(id,opts){window.__montyLog.intro++;opts=opts||{};var user=opts.onDone;opts.onDone=function(){window.__montyLog.done++;window.__montyLog.at=Date.now();if(user)user();};return intro.call(GNHost,id,opts);};GNHost.sting=function(id,opts){window.__montyLog.sting.push(id);return sting.call(GNHost,id,opts);};return true;})()");
    }
    function snap(name) {
      return send("Page.captureScreenshot", {
        format: "png",
        clip: { x: 0, y: 0, width: 1280, height: 720, scale: 1 },
        captureBeyondViewport: false
      }, sessionId).then(function (shot) {
        var file = path.join(shotDir, name);
        fs.writeFileSync(file, Buffer.from(shot.data, "base64"));
        shots.push(file);
        return file;
      });
    }

    for (var g = 0; g < GAMES.length; g++) {
      var game = GAMES[g];
      await go(game.path);
      var ready = await evaluate("(function(){var host=document.getElementById('tv-host'),full=document.getElementById('tv-full'),mute=document.getElementById('tv-mute');var hs=getComputedStyle(host),fs=getComputedStyle(full);function lin(c){c=c/255;return c<=0.04045?c/12.92:Math.pow((c+0.055)/1.055,2.4)}function parse(rgb){var m=String(rgb||'').match(/rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)/);return m?[+m[1],+m[2],+m[3]]:null}function lum(rgb){var p=parse(rgb);if(!p)return 0;return 0.2126*lin(p[0])+0.7152*lin(p[1])+0.0722*lin(p[2])}function contrast(a,b){var hi=Math.max(lum(a),lum(b)),lo=Math.min(lum(a),lum(b));return (hi+0.05)/(lo+0.05)}return {voice:GNHost.getVoice(),enabled:GNHost.isEnabled(),pressed:host.getAttribute('aria-pressed'),text:host.textContent,beside:mute&&mute.nextElementSibling===host,font:hs.fontFamily===fs.fontFamily,size:hs.fontSize===fs.fontSize,radius:hs.borderRadius===fs.borderRadius,transform:hs.textTransform===fs.textTransform,bg:hs.backgroundColor,fg:hs.color,fullBg:fs.backgroundColor,fullFg:fs.color,ratio:contrast(hs.color,hs.backgroundColor)};})()");
      ok(ready && ready.voice === "monty-radio", game.label + " upgrades a stored goofy-barker default to monty-radio (" + (ready && ready.voice) + ")");
      ok(ready && ready.enabled === true && ready.pressed === "true" && /host on/i.test(ready.text || ""), game.label + " Host pill starts on");
      ok(ready && ready.beside, game.label + " Host pill sits beside Sound");
      ok(ready && ready.font && ready.size && ready.radius && ready.transform && ready.bg === ready.fullBg && ready.fg === ready.fullFg, game.label + " Host pill matches the Sound pill style");
      ok(ready && ready.ratio >= 4.5, game.label + " Host contrast " + (ready ? ready.ratio.toFixed(2) : "?") + ":1");

      await evaluate("document.getElementById('tv-host').click()");
      var off = await evaluate("(function(){return {on:GNHost.isEnabled(),text:document.getElementById('tv-host').textContent,pressed:document.getElementById('tv-host').getAttribute('aria-pressed'),stored:localStorage.getItem('gn_host_voice')};})()");
      ok(off && off.on === false && off.stored === "0" && off.pressed === "false" && /host off/i.test(off.text || ""), game.label + " Host toggle turns Monty off");
      await evaluate("document.getElementById('tv-host').click()");
      var on = await evaluate("(function(){return GNHost.isEnabled() && localStorage.getItem('gn_host_voice')==='1';})()");
      ok(on === true, game.label + " Host toggle turns Monty back on");
      var stick = await evaluate("(function(){GNHost.setVoice('radio-demon');var demon=GNHost.getVoice()==='radio-demon';GNHost.setVoice('goofy-barker');var ham=GNHost.getVoice()==='goofy-barker'&&localStorage.getItem('gn_host_voice_id')==='goofy-barker';GNHost.setVoice('monty-radio');var back=GNHost.getVoice()==='monty-radio';return !!(demon&&ham&&back);})()");
      ok(stick === true, game.label + " voice switcher keeps an explicit pick, then returns to Monty");

      await arm();
      await evaluate("window.__montyPreview.lobby(); window.__montyPreview.round1();");
      var intro = await waitFor("(function(){var el=document.querySelector('.gnv.is-live');var line=document.querySelector('.gnv-line');var audio=document.querySelector('.gnv-audio');if(!el||el.hidden||el.getAttribute('data-mode')!=='intro')return null;if(!document.querySelector('.gnv-svg'))return null;if(!line||!line.textContent)return null;return {line:line.textContent,src:(audio&&(audio.getAttribute('data-src')||audio.src))||'',skip:!!document.querySelector('.gnv-skip:not([hidden])'),intro:window.__montyLog.intro};})()", 4000, game.id + " intro");
      ok(intro.intro === 1, game.label + " plays the intro once when Round 1 starts");
      ok(intro.skip === true, game.label + " intro has a Skip button");
      ok(intro.src.indexOf("monty-radio/" + game.file) !== -1, game.label + " intro clip is " + game.file + " in the ElevenLabs voice");
      await sleep(280);
      var shot = await snap(game.shot);
      ok(fs.statSync(shot).size > 8000, game.label + " intro screenshot saved");

      var t0 = Date.now();
      await skipWith(game.skip);
      var skipped = await waitFor("(function(){var el=document.querySelector('.gnv');var gone=!el||el.hidden||el.className.indexOf('is-out')!==-1||el.className.indexOf('is-live')===-1;if(window.__montyLog.done<1||!gone)return null;return {done:window.__montyLog.done,path:location.pathname+location.search};})()", 1200, game.id + " skip");
      ok(Date.now() - t0 < 800, game.label + " Skip (" + game.skip + ") finished in " + (Date.now() - t0) + "ms");
      ok(skipped && skipped.path.indexOf("preview=host") !== -1, game.label + " Skip stays on the TV (" + (skipped && skipped.path) + ")");

      await evaluate("window.__montyPreview.round1()");
      await sleep(200);
      var replay = await evaluate("window.__montyLog.intro");
      ok(replay === 1, game.label + " does not replay the intro while the round is already up");

      await evaluate("window.__montyPreview.finalRound()");
      var fin = await waitFor("(function(){var el=document.querySelector('.gnv.is-sting');if(!el||el.hidden)return null;var line=document.querySelector('.gnv-line');if(!line||line.textContent.indexOf('Final')===-1)return null;return window.__montyLog.sting.filter(function(id){return id==='final-round';}).length;})()", 2500, game.id + " final");
      ok(fin === 1, game.label + " final-round sting fires once");
      await evaluate("window.__montyPreview.finalRound()");
      await sleep(200);
      var fin2 = await evaluate("window.__montyLog.sting.filter(function(id){return id==='final-round';}).length");
      ok(fin2 === 1, game.label + " final-round sting does not repeat");

      await evaluate("window.__montyPreview.timesUp()");
      var up = await waitFor("(function(){var n=window.__montyLog.sting.filter(function(id){return id==='times-up';}).length;var el=document.querySelector('.gnv.is-sting');var line=document.querySelector('.gnv-line');if(n<1||!el||el.hidden||!line||line.textContent.indexOf('time')===-1)return null;return n;})()", 2500, game.id + " times-up");
      ok(up === 1, game.label + " times-up sting fires when the clock hits zero");
      await evaluate("window.__montyPreview.timesUp()");
      await sleep(250);
      var up2 = await evaluate("window.__montyLog.sting.filter(function(id){return id==='times-up';}).length");
      ok(up2 === 1, game.label + " times-up sting does not spam");

      await evaluate("window.GnSound.setMuted(true); window.__montyPreview.lobby(); window.__montyPreview.round1();");
      var quiet = await waitFor("(function(){var el=document.querySelector('.gnv.is-live');var line=document.querySelector('.gnv-line');var audio=document.querySelector('.gnv-audio');if(!el||el.hidden||!line||!line.textContent)return null;if(window.__montyLog.intro<2)return null;var silent=!audio||audio.paused||!audio.getAttribute('data-src');return {silent:silent,line:line.textContent,enabled:GNHost.isEnabled(),muted:GnSound.muted()};})()", 3000, game.id + " muted intro");
      ok(quiet && quiet.muted === true && quiet.enabled === true && quiet.silent === true && quiet.line.length > 3, game.label + " Sound off keeps Monty's captions and mutes the clip");
      var beforeDone = await evaluate("window.__montyLog.done");
      await skipWith(game.skip === "click" ? "Enter" : "click");
      var afterQuiet = await waitFor("window.__montyLog.done>" + beforeDone, 1200, game.id + " muted skip");
      ok(afterQuiet === true, game.label + " silent intro still skips");

      var pageErr = bucket.errors.filter(function (err) { return !/favicon/i.test(err); });
      ok(pageErr.length === 0, game.label + " has no console or page errors" + (pageErr.length ? " (" + pageErr.slice(0, 3).join(" | ") + ")" : ""));
      ok(bucket.missing.length === 0, game.label + " has no missing TV assets" + (bucket.missing.length ? " (" + bucket.missing.slice(0, 3).join(" | ") + ")" : ""));

      await go(game.mid);
      await sleep(700);
      var mid = await evaluate("(function(){var el=document.querySelector('.gnv.is-live');return {live:!!(el&&!el.hidden),path:location.pathname+location.search};})()");
      ok(mid && mid.live === false, game.label + " does not replay the intro on a mid-game load");
      await evaluate("window.__montyPreview.round1()");
      await sleep(400);
      var mid2 = await evaluate("(function(){var el=document.querySelector('.gnv.is-live');return !!(el&&!el.hidden);})()");
      ok(mid2 === false, game.label + " still stays quiet when the same round renders again");
      var midErr = bucket.errors.filter(function (err) { return !/favicon/i.test(err); });
      ok(midErr.length === 0, game.label + " mid-game load has no console or page errors" + (midErr.length ? " (" + midErr.slice(0, 3).join(" | ") + ")" : ""));
    }

    ["trivia-intro.mp3", "wheel-intro.mp3", "close-intro.mp3", "final-round.mp3", "times-up.mp3"].forEach(function (file) {
      ok(heard[file] === true, "assets/host/monty-radio/" + file + " loaded with HTTP 200");
    });
    try { ws.close(); } catch (e) {}
  } finally {
    stopChrome();
    await new Promise(function (resolve) { server.close(resolve); });
    fs.rmSync(udd, { recursive: true, force: true });
  }
  shots.forEach(function (file) { console.log("shot " + file); });
  console.log(fails ? fails + " failed" : "all ok");
  process.exit(fails ? 1 : 0);
}

main().catch(function (err) {
  console.log("FAIL " + (err && err.stack ? err.stack : err));
  process.exit(1);
});
