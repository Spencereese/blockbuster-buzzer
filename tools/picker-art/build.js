/* Renders tools/picker-art/art.html into picker-art/<id>-card.jpg (640x360,
   with the title) and picker-art/<id>-back.jpg (1280x720, no title). */
const path = require("path");
const fs = require("fs");
const pw = require(process.env.PW || "playwright");
const ROOT = path.resolve(__dirname, "../..");
const OUT = path.join(ROOT, "picker-art");
const IDS = ["trivia", "halls", "blockbuster", "take5tv", "words", "wheel", "close", "survey", "charades", "doodle", "punchline", "priorities", "mole", "wtj", "ridgefire", "quiz", "pursuit", "likely", "fibhunt", "buzzer", "spontuneous", "lobby", "roadtrip", "vault", "dialin", "blitz", "wagers"];
const ONLY = process.argv.slice(2);
const LIST = ONLY.length ? IDS.filter(function (id) { return ONLY.indexOf(id) !== -1; }) : IDS;
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const b = await pw.chromium.launch({
    executablePath: process.env.CHROME_PATH || undefined,
    args: ["--no-sandbox", "--disable-dev-shm-usage"]
  });
  for (const [mode, w, h, q] of [["card", 640, 360, 84], ["back", 1280, 720, 80]]) {
    const p = await (await b.newContext({ viewport: { width: w, height: h } })).newPage();
    for (const id of LIST) {
      await p.goto("file://" + path.join(__dirname, "art.html") + "?g=" + id + "&mode=" + mode);
      await p.evaluate(() => document.fonts.ready);
      await p.waitForTimeout(150);
      await p.screenshot({ path: path.join(OUT, id + "-" + mode + ".jpg"), type: "jpeg", quality: q });
    }
  }
  await b.close();
  console.log("built", fs.readdirSync(OUT).join(" "));
})();
