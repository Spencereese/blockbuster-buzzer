#!/usr/bin/env node
/* Wild Halls timed tips have no OK button during catching and other clocks.
   node tools/halls-tip-test.js */
"use strict";

var fs = require("fs");
var path = require("path");

var ROOT = path.resolve(__dirname, "..");
var app = fs.readFileSync(path.join(ROOT, "companions/halls/app.js"), "utf8");
var fails = 0;

function ok(cond, msg) {
  if (!cond) {
    fails++;
    console.error("FAIL " + msg);
  } else console.log("ok " + msg);
}

ok(/function hint\(kind, text\)/.test(app), "hint helper is present");
ok(/function tipTimed\(/.test(app), "timed-tip check is present");
ok(/S\.endsAt/.test(app), "timed tips key off the stage clock");

var hintFn = app.match(/function hint\(kind, text\) \{[\s\S]*?\n\}/);
ok(!!hintFn, "hint function body can be read");
var body = hintFn ? hintFn[0] : "";
ok(body.indexOf("tipTimed()") !== -1, "hint checks whether the stage clock is running");
ok(/if \(tipTimed\(\)\) \{[\s\S]*is-passive[\s\S]*return/.test(body), "timed hint returns a passive tip");
var timedBranch = body.split("if (tipTimed())")[1] || "";
var timedReturn = (timedBranch.split("return `<p class=\"wh-hint\"")[0] || timedBranch);
ok(timedReturn.indexOf("wh-hint-ok") === -1, "timed catching tip has no OK button");
ok(timedReturn.indexOf("data-do=\"hint:") === -1, "timed tip has no dismiss control");
ok(body.indexOf("wh-hint-ok") !== -1, "untimed tips can still use OK");

ok(/hint\("catch-" \+ cg/.test(app) || /hint\("catch-" \+ cg,/.test(app) || /hint\("catch-" \+ cg/.test(app.replace(/\s+/g, " ")), "catch view still shows the catch tip");
ok(app.indexOf('hint("catch-" + cg') !== -1, "catch tip uses the shared hint helper");
ok(app.indexOf("settleTimedTips") !== -1, "timed tips are marked learned after the clock stage");
ok(app.indexOf("wh-hint is-passive") !== -1, "passive tip class is used");

var css = fs.readFileSync(path.join(ROOT, "companions/halls/halls.css"), "utf8");
ok(css.indexOf(".wh-hint.is-passive") !== -1, "passive tip style is present");

if (fails) {
  console.error(fails + " failed");
  process.exit(1);
}
console.log("all halls tip tests passed");
