#!/usr/bin/env node
/* Parse every .js and .mjs file. Fails on SyntaxError.
   node tools/check-syntax.js
   node tools/check-syntax.js --self-test

   `node --check file.js` does not parse a .js file as a module when
   package.json has no "type": "module". A file that contains `import`
   is reported as valid even when the rest does not parse, and
   `import { autoHost }` plus `let autoHost` (the Buzzer Room join
   screen crash) is missed. Modules are parsed with
   `node --check --input-type=module`, the same early error the
   browser throws. Classic scripts still use `node --check`. */
"use strict";

const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");

const ROOT = path.resolve(__dirname, "..");
const SKIP_DIRS = new Set(["node_modules", ".git"]);

function stripBom(text) {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

function isIdentStart(ch) {
  return /[A-Za-z_$]/.test(ch);
}

function isIdentPart(ch) {
  return /[\w$]/.test(ch);
}

/* True when this source has to be parsed as an ES module.
   Dynamic import() is legal in classic scripts. Strings, comments,
   and regex literals are not module syntax. */
function hasModuleSyntax(code) {
  const n = code.length;
  let i = 0;
  let last = "";

  function skipRegex(start) {
    let j = start + 1;
    let cls = false;
    while (j < n) {
      const ch = code[j];
      if (ch === "\n") return j;
      if (ch === "\\") { j += 2; continue; }
      if (ch === "[") cls = true;
      else if (ch === "]") cls = false;
      else if (ch === "/" && !cls) {
        j += 1;
        while (j < n && /[A-Za-z]/.test(code[j])) j += 1;
        return j;
      }
      j += 1;
    }
    return j;
  }

  function canBeRegex(prev) {
    if (!prev) return true;
    if (prev.length === 1 && "([{;,!?:=&|~^%*+-<>{}".indexOf(prev) !== -1) return true;
    return /^(return|case|throw|else|do|typeof|void|delete|in|of|instanceof|yield|await|new)$/.test(prev);
  }

  function scan(stopBrace) {
    let depth = 0;
    while (i < n) {
      const ch = code[i];
      const next = code[i + 1];
      if (ch === " " || ch === "\t" || ch === "\r" || ch === "\f" || ch === "\n") {
        i += 1;
        continue;
      }
      if (ch === "/" && next === "/") {
        i += 2;
        while (i < n && code[i] !== "\n") i += 1;
        continue;
      }
      if (ch === "/" && next === "*") {
        i += 2;
        while (i < n && !(code[i] === "*" && code[i + 1] === "/")) i += 1;
        i = Math.min(n, i + 2);
        continue;
      }
      if (ch === "/" && canBeRegex(last)) {
        i = skipRegex(i);
        last = "/";
        continue;
      }
      if (ch === "'" || ch === '"') {
        const q = ch;
        i += 1;
        while (i < n) {
          if (code[i] === "\\") { i += 2; continue; }
          if (code[i] === q) { i += 1; break; }
          i += 1;
        }
        last = "\"\"";
        continue;
      }
      if (ch === "`") {
        i += 1;
        while (i < n) {
          if (code[i] === "\\") { i += 2; continue; }
          if (code[i] === "`") { i += 1; break; }
          if (code[i] === "$" && code[i + 1] === "{") {
            i += 2;
            const found = scan(true);
            if (code[i] === "}") i += 1;
            if (found) return true;
            continue;
          }
          i += 1;
        }
        last = "``";
        continue;
      }
      if (stopBrace && ch === "{") {
        depth += 1;
        last = "{";
        i += 1;
        continue;
      }
      if (stopBrace && ch === "}") {
        if (depth === 0) return false;
        depth -= 1;
        last = "}";
        i += 1;
        continue;
      }
      if (isIdentStart(ch)) {
        const start = i;
        i += 1;
        while (i < n && isIdentPart(code[i])) i += 1;
        const word = code.slice(start, i);
        if (word === "export") return true;
        if (word === "import") {
          let j = i;
          for (;;) {
            while (j < n && /[ \t\r\n\f]/.test(code[j])) j += 1;
            if (code[j] === "/" && code[j + 1] === "/") {
              j += 2;
              while (j < n && code[j] !== "\n") j += 1;
              continue;
            }
            if (code[j] === "/" && code[j + 1] === "*") {
              j += 2;
              while (j < n && !(code[j] === "*" && code[j + 1] === "/")) j += 1;
              j = Math.min(n, j + 2);
              continue;
            }
            break;
          }
          /* import() is dynamic and legal in a classic script.
             import.meta and every static import are modules. */
          if (code[j] === "(") {
            last = word;
            continue;
          }
          return true;
        }
        last = word;
        continue;
      }
      last = ch;
      i += 1;
    }
    return false;
  }

  return scan(false);
}

function isModule(rel, code) {
  if (path.extname(rel).toLowerCase() === ".mjs") return true;
  return hasModuleSyntax(code);
}

function summarize(rel, stderr) {
  const text = String(stderr || "");
  const line = /(?:\[stdin\]|^\s*.+?):(\d+)/m.exec(text);
  const msg = /SyntaxError:[^\n]*/.exec(text);
  const where = line ? rel + ":" + line[1] : rel;
  const what = msg ? msg[0] : (text.trim().split("\n")[0] || "syntax error");
  return where + " " + what;
}

function runNode(args, stdin) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, args, { stdio: ["pipe", "ignore", "pipe"] });
    let err = "";
    let settled = false;
    function finish(ok) {
      if (settled) return;
      settled = true;
      resolve({ ok: ok, err: err });
    }
    child.stderr.on("data", (buf) => { err += buf; });
    child.on("error", (error) => {
      err += error.message;
      finish(false);
    });
    child.on("close", (code) => finish(code === 0));
    child.stdin.on("error", () => {});
    if (stdin == null) child.stdin.end();
    else child.stdin.end(stdin);
  });
}

async function checkOne(abs, rel) {
  const code = stripBom(fs.readFileSync(abs, "utf8"));
  if (isModule(rel, code)) {
    const parsed = await runNode(["--check", "--input-type=module"], code);
    if (parsed.ok) return "";
    return summarize(rel, parsed.err);
  }
  const parsed = await runNode(["--check", abs], null);
  if (parsed.ok) return "";
  return summarize(rel, parsed.err);
}

function listSources(root) {
  const out = [];
  function walk(dir) {
    const names = fs.readdirSync(dir);
    for (let i = 0; i < names.length; i += 1) {
      const name = names[i];
      if (SKIP_DIRS.has(name) || name.charAt(0) === ".") continue;
      const abs = path.join(dir, name);
      const st = fs.lstatSync(abs);
      if (st.isSymbolicLink()) continue;
      if (st.isDirectory()) {
        walk(abs);
        continue;
      }
      if (!st.isFile()) continue;
      const ext = path.extname(name).toLowerCase();
      if (ext === ".js" || ext === ".mjs") out.push(abs);
    }
  }
  walk(root);
  out.sort();
  return out;
}

function mapPool(items, limit, fn) {
  const ret = new Array(items.length);
  let cursor = 0;
  function worker() {
    if (cursor >= items.length) return Promise.resolve();
    const idx = cursor;
    cursor += 1;
    return Promise.resolve(fn(items[idx], idx)).then((value) => {
      ret[idx] = value;
      return worker();
    });
  }
  const n = Math.min(limit, items.length) || 0;
  const jobs = [];
  for (let i = 0; i < n; i += 1) jobs.push(worker());
  return Promise.all(jobs).then(() => ret);
}

async function checkTree(root) {
  const files = listSources(root);
  const problems = await mapPool(files, 12, (abs) => {
    const rel = path.relative(root, abs).split(path.sep).join("/");
    return checkOne(abs, rel);
  });
  return { files: files.length, problems: problems.filter(Boolean) };
}

function writeFixture(dir, name, source) {
  const abs = path.join(dir, name);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, source);
}

async function selfTest() {
  const os = require("os");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "check-syntax-"));
  const fails = [];
  function expect(cond, message) {
    if (cond) console.log("ok   " + message);
    else {
      fails.push(message);
      console.log("FAIL " + message);
    }
  }
  try {
    expect(hasModuleSyntax("import { autoHost } from \"./hostsync.js\";\nlet autoHost = false;\n"), "static import is a module");
    expect(hasModuleSyntax("export const n = 1;\n"), "export is a module");
    expect(hasModuleSyntax("const u = import.meta.url;\n"), "import.meta is a module");
    expect(!hasModuleSyntax("import(\"./hostsync.js\").then(function () {});\nlet autoHost = false;\n"), "dynamic import() stays a script");
    expect(!hasModuleSyntax("const s = \"import { autoHost } from './x.js'\";\nlet autoHost = false;\n"), "import inside a string stays a script");
    expect(!hasModuleSyntax("/* import { autoHost } from \"./x.js\"; */\nlet autoHost = false;\n"), "import inside a comment stays a script");
    expect(!hasModuleSyntax("const s = `export ${1}`;\nlet autoHost = false;\n"), "export inside a template stays a script");
    expect(!hasModuleSyntax("function a(){}\nfunction a(){}\nconst re = /export /;\n"), "export inside a regex stays a script");
    expect(hasModuleSyntax("const s = `x ${import.meta.url}`;\n"), "import.meta inside a template expression is a module");

    writeFixture(dir, "ok-script.js", "let autoHost = false;\nfunction ping(){ return autoHost; }\n");
    writeFixture(dir, "bad-script.js", "function {\n");
    writeFixture(dir, "dup-let.js", "let autoHost = false;\nlet autoHost = true;\n");
    writeFixture(dir, "sloppy.js", "function a(){}\nfunction a(){}\n");
    writeFixture(dir, "dynamic.js", "with ({}) { import(\"./x.js\").then(function () {}); }\n");
    writeFixture(dir, "string-trap.js", "const note = \"import { autoHost } from './x.js'\";\nlet autoHost = false;\n");
    writeFixture(dir, "regex-trap.js", "function a(){}\nfunction a(){}\nconst re = /export /;\n");
    writeFixture(dir, "ok-module.js", "import { autoHost as autoHostSync } from \"./hostsync.js\";\nlet autoHost = false;\nautoHostSync();\n");
    writeFixture(dir, "dup-module.js", "import { autoHost } from \"./hostsync.js\";\nlet autoHost = false;\n");
    writeFixture(dir, "broken-module.js", "import { a } from \"./x.js\";\nfunction {\n");
    writeFixture(dir, "hashbang.mjs", "#!/usr/bin/env node\nimport { a } from \"./x.js\";\nexport const b = 1;\n");
    writeFixture(dir, "hashbang-dup.mjs", "#!/usr/bin/env node\nimport { autoHost } from \"./x.js\";\nlet autoHost = false;\n");

    const result = await checkTree(dir);
    const hit = result.problems.join("\n");
    expect(result.files === 12, "self-test scanned 12 fixtures (" + result.files + ")");
    expect(result.problems.length === 5, "self-test found 5 syntax errors (" + result.problems.length + ")");
    expect(/bad-script\.js:\d+ SyntaxError:/.test(hit), "classic script syntax error fails");
    expect(/dup-let\.js:\d+ SyntaxError: Identifier 'autoHost' has already been declared/.test(hit), "duplicate let fails");
    expect(/dup-module\.js:\d+ SyntaxError: Identifier 'autoHost' has already been declared/.test(hit), "import plus let autoHost fails");
    expect(/broken-module\.js:\d+ SyntaxError:/.test(hit), "syntax error after import fails");
    expect(hit.indexOf("ok-module.js") === -1, "aliased autoHost module parses");
    expect(hit.indexOf("ok-script.js") === -1, "classic script parses");
    expect(hit.indexOf("sloppy.js") === -1, "duplicate function declarations stay legal in a script");
    expect(hit.indexOf("dynamic.js") === -1, "dynamic import plus with stays a script");
    expect(hit.indexOf("string-trap.js") === -1, "string that mentions import is not a module");
    expect(hit.indexOf("regex-trap.js") === -1, "regex that mentions export is not a module");
    expect(hit.indexOf("hashbang.mjs") === -1, "hashbang module parses");
    expect(/hashbang-dup\.mjs:\d+ SyntaxError: Identifier 'autoHost' has already been declared/.test(hit), "hashbang module still catches the clash");
    if (fails.length) console.log(hit);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  return fails.length;
}

function help() {
  console.log("Usage: node tools/check-syntax.js [--self-test] [dir]");
  console.log("Parse every .js and .mjs file under dir (default: repo root). Exit 1 on SyntaxError.");
}

async function main() {
  const args = process.argv.slice(2);
  let self = false;
  let dir = ROOT;
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === "--self-test") self = true;
    else if (arg === "--help" || arg === "-h") {
      help();
      return 0;
    } else if (arg.charAt(0) === "-") {
      console.log("FAIL unknown argument " + arg);
      help();
      return 1;
    } else {
      dir = path.resolve(arg);
    }
  }
  if (self) {
    const failed = await selfTest();
    if (failed) {
      console.log(failed + " self-test failed");
      return 1;
    }
    console.log("ok   self-test");
    if (args.length === 1) return 0;
  }
  const started = Date.now();
  const result = await checkTree(dir);
  result.problems.forEach((item) => console.log("FAIL " + item));
  const seconds = ((Date.now() - started) / 1000).toFixed(2);
  if (result.problems.length) {
    console.log(result.problems.length + " syntax error" + (result.problems.length === 1 ? "" : "s") + " in " + result.files + " files (" + seconds + "s)");
    return 1;
  }
  console.log("ok   " + result.files + " js/mjs files parsed (" + seconds + "s)");
  return 0;
}

if (require.main === module) {
  main().then((code) => process.exit(code)).catch((err) => {
    console.error(err && err.stack ? err.stack : err);
    process.exit(1);
  });
}

module.exports = { hasModuleSyntax, isModule, checkTree };
