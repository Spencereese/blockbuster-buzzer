/* Client-side wrong-answer helpers for custom Trivia questions.
   Questions that already have 3 choices are left alone. */
const A_MAX = 200;

export function cleanText(value, max) {
  return String(value == null ? "" : value).replace(/[\u0000-\u0008\u000b-\u001f]/g, "").replace(/\s+/g, " ").trim().slice(0, max || A_MAX);
}

export function normKey(value) {
  return cleanText(value, A_MAX).toLowerCase();
}

function asList(value) {
  if (Array.isArray(value)) return value;
  if (value && typeof value === "object") {
    return Object.keys(value).sort(function (a, b) {
      return Number(a) - Number(b);
    }).map(function (k) { return value[k]; });
  }
  return [];
}

/* Three unique wrongs, none matching the answer. Otherwise null. */
export function cleanWrong(raw, answer) {
  const out = [];
  const seen = Object.create(null);
  const ban = normKey(answer);
  if (ban) seen[ban] = 1;
  asList(raw).forEach(function (item) {
    if (out.length >= 3) return;
    const t = cleanText(item, A_MAX);
    const k = normKey(t);
    if (!t || seen[k]) return;
    seen[k] = 1;
    out.push(t);
  });
  return out.length === 3 ? out : null;
}

export function hasChoices(item) {
  return !!(item && cleanWrong(item.wrong, item.a));
}

/* A 4-digit year 1000–2100, alone or in a short "in 1994" / "the year 1989". */
export function parseYear(text) {
  const t = cleanText(text, A_MAX);
  if (!t) return null;
  const sole = t.match(/^(?:(?:in|the year|year|c\.?|circa|around|about)\s+)?(1[0-9]{3}|20[0-9]{2}|2100)(?:\s*(?:ad|ce|bc|bce))?$/i);
  if (sole) return Number(sole[1]);
  const embedded = t.match(/\b(1[0-9]{3}|20[0-9]{2})\b/);
  if (embedded && t.length <= 24 && t.replace(/[^0-9]/g, "").length === 4) return Number(embedded[1]);
  return null;
}

export function parseNumber(text) {
  const t = cleanText(text, A_MAX);
  if (!t || parseYear(t) != null) return null;
  const m = t.match(/-?\d{1,3}(?:,\d{3})+(?:\.\d+)?|-?\d+(?:\.\d+)?/);
  if (!m) return null;
  const raw = m[0];
  const n = Number(raw.replace(/,/g, ""));
  if (!Number.isFinite(n)) return null;
  return {
    n: n,
    raw: raw,
    prefix: t.slice(0, m.index),
    suffix: t.slice(m.index + raw.length),
    decimals: raw.indexOf(".") >= 0 ? (raw.split(".")[1] || "").length : 0,
    commas: raw.indexOf(",") >= 0
  };
}

function formatNum(n, tmpl) {
  let s;
  if (tmpl.decimals > 0) s = Number(n).toFixed(tmpl.decimals);
  else s = String(Math.round(n));
  if (tmpl.commas) {
    const parts = s.split(".");
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    s = parts.join(".");
  }
  if (n < 0 && tmpl.prefix && /-\s*$/.test(tmpl.prefix) && s.charAt(0) === "-") s = s.slice(1);
  return cleanText((tmpl.prefix || "") + s + (tmpl.suffix || ""), A_MAX);
}

function shuffleDet(list, seed) {
  const a = list.slice();
  let s = (Math.abs(Number(seed)) || 1) >>> 0;
  for (let i = a.length - 1; i > 0; i -= 1) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    const j = s % (i + 1);
    const t = a[i];
    a[i] = a[j];
    a[j] = t;
  }
  return a;
}

function yearChoices(year, used) {
  const offsets = [1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 50, -1, -2, -3, -4, -5, -6, -8, -10, -12, -15, -20, -25];
  const mixed = shuffleDet(offsets, year);
  const out = [];
  for (let i = 0; i < mixed.length && out.length < 3; i += 1) {
    const y = year + mixed[i];
    if (y < 1000 || y > 2100) continue;
    const s = String(y);
    if (used[normKey(s)]) continue;
    used[normKey(s)] = 1;
    out.push(s);
  }
  return out;
}

function numberChoices(info, used) {
  const n = info.n;
  const mag = Math.abs(n);
  let deltas;
  if (info.decimals > 0) {
    const step = Math.pow(10, -info.decimals);
    deltas = [step, 2 * step, 5 * step, 10 * step, -step, -2 * step, -5 * step, 0.5, 1, -0.5, -1];
  } else if (mag <= 12) {
    deltas = [1, 2, 3, 4, 5, 6, 7, -1, -2, -3, -4, -5];
  } else if (mag <= 100) {
    deltas = [2, 3, 5, 7, 8, 10, 12, 15, 20, -2, -3, -5, -7, -8, -10, -12, -15];
  } else if (mag <= 1000) {
    deltas = [10, 20, 25, 50, 75, 100, 15, 30, -10, -20, -25, -50, -75, -15, -30];
  } else {
    const step = Math.pow(10, Math.max(0, Math.floor(Math.log10(mag)) - 1)) || 100;
    deltas = [step, 2 * step, 5 * step, 10 * step, -step, -2 * step, -5 * step, Math.round(mag * 0.1), -Math.round(mag * 0.1)];
  }
  const mixed = shuffleDet(deltas, Math.round(n * 1000) || 1);
  const out = [];
  for (let i = 0; i < mixed.length && out.length < 3; i += 1) {
    const v = n + mixed[i];
    if (v === n) continue;
    const s = formatNum(v, info);
    if (!s || used[normKey(s)]) continue;
    used[normKey(s)] = 1;
    out.push(s);
  }
  return out;
}

function takeFromPool(pool, used, need) {
  const out = [];
  const list = Array.isArray(pool) ? pool : [];
  const mixed = shuffleDet(list, list.length + need + Object.keys(used).length);
  for (let i = 0; i < mixed.length && out.length < need; i += 1) {
    const t = cleanText(mixed[i], A_MAX);
    const k = normKey(t);
    if (!t || used[k]) continue;
    used[k] = 1;
    out.push(t);
  }
  return out;
}

export function suggestWrong(answer, sources) {
  const a = cleanText(answer, A_MAX);
  if (!a) return null;
  const used = Object.create(null);
  used[normKey(a)] = 1;
  let out = [];
  const year = parseYear(a);
  if (year != null) out = yearChoices(year, used);
  else {
    const num = parseNumber(a);
    if (num) out = numberChoices(num, used);
  }
  const src = sources || {};
  if (out.length < 3) out = out.concat(takeFromPool(src.peers, used, 3 - out.length));
  if (out.length < 3) out = out.concat(takeFromPool(src.cat, used, 3 - out.length));
  if (out.length < 3) out = out.concat(takeFromPool(src.any, used, 3 - out.length));
  return out.length === 3 ? out : null;
}

/* Fill wrongs only on items that do not already have 3. Never rewrites q/a. */
export function fillMissing(items, poolFor) {
  const list = Array.isArray(items) ? items : [];
  let filled = 0;
  const next = list.map(function (item) {
    if (!item || hasChoices(item)) return item;
    const sources = typeof poolFor === "function" ? (poolFor(item, list) || {}) : (poolFor || {});
    if (!sources.peers) {
      sources.peers = list.map(function (x) { return x && x.a; }).filter(function (a) {
        return a && normKey(a) !== normKey(item.a);
      });
    }
    const w = suggestWrong(item.a, sources);
    if (!w) return item;
    filled += 1;
    return Object.assign({}, item, { wrong: w });
  });
  return { items: next, filled: filled };
}

export function packPool(packs) {
  const byCat = Object.create(null);
  const any = [];
  function add(cat, a) {
    const t = cleanText(a, A_MAX);
    if (!t) return;
    any.push(t);
    const c = cat || "wild";
    if (!byCat[c]) byCat[c] = [];
    byCat[c].push(t);
  }
  (packs || []).forEach(function (pack) {
    (pack.items || []).forEach(function (row) {
      if (Array.isArray(row)) {
        add(row[2], row[1]);
        if (Array.isArray(row[3])) row[3].forEach(function (w) { add(row[2], w); });
      } else if (row && typeof row === "object") {
        add(row.cat, row.a);
        if (Array.isArray(row.wrong)) row.wrong.forEach(function (w) { add(row.cat, w); });
      }
    });
  });
  return { byCat: byCat, any: any };
}
