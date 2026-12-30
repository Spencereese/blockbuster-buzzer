
// Trace night writes from an idle TV lobby. usage: node tools/playlist-night-trace.js [baseUrl] [seconds]
const { chromium } = require("/workspace/gn-tools/node_modules/playwright");
const base = process.argv[2] || "http://127.0.0.1:8765/";
const secs = Number(process.argv[3] || 12);
(async () => {
  const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  const tv = await (await b.newContext({ viewport: { width: 1920, height: 1080 }, serviceWorkers: "block" })).newPage();
  const writes = [];
  tv.on("websocket", ws => {
    ws.on("framesent", f => {
      const s = String(f.payload);
      if (/"a":"(m|p)"/.test(s) && /\/night"/.test(s)) writes.push({ t: Date.now(), s: s.slice(0, 220) });
    });
  });
  await tv.goto(base + "tv-picker.html?emu=1");
  await tv.waitForTimeout(4000);
  const code = new URL(tv.url()).searchParams.get("room");
  const start = Date.now();
  writes.length = 0;
  await tv.waitForTimeout(secs * 1000);
  console.log("room", code, "night writes in", secs, "s idle:", writes.length);
  writes.slice(0, 4).forEach(w => console.log("  +" + (w.t - start) + "ms", w.s));
  await b.close();
})();
