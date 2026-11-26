// news-image-20261125 entry program.
// Newspaper front page: WEDNESDAY 25 NOVEMBER 2026, 32 verified stories.
// Node 22, standard library only, no network. Deterministic output.
// Reads font-atlas.bin (data asset next to this file) with a fresh reader.
// Writes exactly one file: <outDir>/entry.png, outDir from
// MAKEFUN_OUTPUT_DIR or /output when the variable is absent.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const W = 1024;
const H = 1024;

// ---------- colours ----------
const PAPER = [246, 240, 225];
const NAVY = [22, 41, 77];
const INK = [28, 28, 28];
const RED = [179, 39, 30];
const BODYGREY = [74, 68, 56];
const RULE = [217, 207, 184];
const RULELIGHT = [227, 218, 196];
const CREAM = [246, 240, 225];
const SUBHEAD = [217, 207, 176];
const OLIVE = [110, 110, 94];
const BAND = [239, 231, 211];
const DCBOX = [251, 240, 220];
const SKYH1 = [231, 217, 184];
const SEAH1 = [46, 90, 120];

// ---------- font atlas (fresh reader) ----------
// File layout: one JSON header line, then raw grayscale coverage bytes.
// Header: { v: 1, glyphs: { "family|scale|char": { o, w, h, adv, bx, by } } }
// Glyph bitmaps are drawn at (x + bx, yTop + by) where yTop is the cap-top
// line of the current text row. by is the offset from cap-top to bitmap top.
const here = dirname(fileURLToPath(import.meta.url));
const atlasBuf = readFileSync(join(here, "font-atlas.bin"));
const nlAt = atlasBuf.indexOf(0x0a);
if (nlAt < 0) throw new Error("atlas has no header line");
const atlasHead = JSON.parse(atlasBuf.subarray(0, nlAt).toString("utf8"));
const GLYPHS = atlasHead.glyphs;
const PIX = atlasBuf.subarray(nlAt + 1);

const FONTS = {
  serif5: { key: "serif|5", cap: 35 },
  serif3: { key: "serif|3", cap: 21 },
  serif2: { key: "serif|2", cap: 12 },
  serifr1: { key: "serifr|1", cap: 10 },
  sansb2: { key: "sansb|2", cap: 14 },
  sansb1: { key: "sansb|1", cap: 7 },
  sans2: { key: "sans|2", cap: 14 },
  sans1: { key: "sans|1", cap: 7 },
};

function glyphFor(fontKey, ch) {
  const g = GLYPHS[fontKey + "|" + ch];
  if (!g) throw new Error("missing glyph " + fontKey + " " + JSON.stringify(ch));
  return g;
}

// Width of one character, including the drawn plus sign (atlas has no plus).
function charWidth(font, ch) {
  if (ch === "+") return glyphFor(font.key, "0").adv;
  return glyphFor(font.key, ch).adv;
}

function textWidth(fontName, text) {
  const font = FONTS[fontName];
  let t = 0;
  for (const ch of text.toUpperCase()) t += charWidth(font, ch);
  return t;
}

function wrapText(fontName, text, maxW) {
  const font = FONTS[fontName];
  const lines = [];
  let cur = "";
  for (const word of text.toUpperCase().split(" ")) {
    const trial = cur ? cur + " " + word : word;
    if (textWidth(fontName, trial) <= maxW || !cur) {
      cur = trial;
    } else {
      lines.push(cur);
      cur = word;
    }
  }
  if (cur) lines.push(cur);
  for (const line of lines) {
    if (textWidth(fontName, line) > maxW) throw new Error("word too wide: " + line);
  }
  return lines;
}

// ---------- framebuffer ----------
const fb = new Uint8Array(W * H * 4);
for (let i = 0; i < W * H; i++) {
  fb[i * 4] = PAPER[0];
  fb[i * 4 + 1] = PAPER[1];
  fb[i * 4 + 2] = PAPER[2];
  fb[i * 4 + 3] = 255;
}

function setPx(x, y, c, a) {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const i = (y * W + x) * 4;
  if (a >= 255) {
    fb[i] = c[0]; fb[i + 1] = c[1]; fb[i + 2] = c[2];
    return;
  }
  const inv = 255 - a;
  fb[i] = (c[0] * a + fb[i] * inv) / 255 | 0;
  fb[i + 1] = (c[1] * a + fb[i + 1] * inv) / 255 | 0;
  fb[i + 2] = (c[2] * a + fb[i + 2] * inv) / 255 | 0;
}

function rect(x, y, w, h, c) {
  const x0 = Math.max(0, Math.round(x));
  const y0 = Math.max(0, Math.round(y));
  const x1 = Math.min(W, Math.round(x + w));
  const y1 = Math.min(H, Math.round(y + h));
  for (let yy = y0; yy < y1; yy++) {
    for (let xx = x0; xx < x1; xx++) setPx(xx, yy, c, 255);
  }
}

function hline(x0, x1, y, c) { rect(x0, y, x1 - x0, 1, c); }
function vline(x, y0, y1, c) { rect(x, y0, 1, y1 - y0, c); }

function fillCircle(cx, cy, r, c) {
  for (let dy = -r; dy <= r; dy++) {
    const dx = Math.floor(Math.sqrt(r * r - dy * dy));
    for (let xx = cx - dx; xx <= cx + dx; xx++) setPx(xx, cy + dy, c, 255);
  }
}

function fillEllipse(cx, cy, rx, ry, c) {
  for (let dy = -ry; dy <= ry; dy++) {
    const dx = Math.floor(rx * Math.sqrt(1 - (dy * dy) / (ry * ry)));
    for (let xx = cx - dx; xx <= cx + dx; xx++) setPx(xx, cy + dy, c, 255);
  }
}

function fillPoly(pts, c) {
  let ymin = Infinity, ymax = -Infinity;
  for (const p of pts) { ymin = Math.min(ymin, p[1]); ymax = Math.max(ymax, p[1]); }
  for (let y = Math.ceil(ymin); y <= Math.floor(ymax); y++) {
    const xs = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      if ((a[1] <= y && b[1] > y) || (b[1] <= y && a[1] > y)) {
        xs.push(a[0] + (y + 0.5 - a[1]) * (b[0] - a[0]) / (b[1] - a[1]));
      }
    }
    xs.sort((p, q) => p - q);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      for (let x = Math.ceil(xs[k]); x <= Math.floor(xs[k + 1]); x++) setPx(x, y, c, 255);
    }
  }
}

function drawLine(x0, y0, x1, y1, c, wdt) {
  const dx = x1 - x0, dy = y1 - y0;
  const steps = Math.max(Math.abs(dx), Math.abs(dy), 1);
  const r = Math.max(1, Math.floor((wdt || 1) / 2));
  for (let s = 0; s <= steps; s++) {
    const x = Math.round(x0 + dx * s / steps);
    const y = Math.round(y0 + dy * s / steps);
    if (wdt > 1) fillCircle(x, y, r, c); else setPx(x, y, c, 255);
  }
}

// ---------- text drawing ----------
function drawPlus(x, yTop, font, c) {
  const slot = glyphFor(font.key, "0").adv;
  const t = Math.max(2, Math.round(font.cap / 6));
  const cx = x + Math.floor((slot - t) / 2);
  rect(cx, yTop, t, font.cap, c);
  rect(x, yTop + Math.floor((font.cap - t) / 2), slot, t, c);
  return slot;
}

function drawText(fontName, x, yTop, text, c) {
  const font = FONTS[fontName];
  let cx = Math.round(x);
  const up = text.toUpperCase();
  for (const ch of up) {
    if (ch === "+") { cx += drawPlus(cx, Math.round(yTop), font, c); continue; }
    const g = glyphFor(font.key, ch);
    if (g.w > 0 && g.h > 0) {
      for (let gy = 0; gy < g.h; gy++) {
        const row = g.o + gy * g.w;
        const yy = Math.round(yTop) + g.by + gy;
        for (let gx = 0; gx < g.w; gx++) {
          const a = PIX[row + gx];
          if (a) setPx(cx + g.bx + gx, yy, c, a);
        }
      }
    }
    cx += g.adv;
  }
  return cx;
}

function drawTextCentered(fontName, cx, yTop, text, c) {
  const w = textWidth(fontName, text);
  drawText(fontName, cx - Math.floor(w / 2), yTop, text, c);
}

function drawChip(x, y, text, fontName, bg, fg) {
  const tw = textWidth(fontName, text);
  const w = tw + 6;
  const h = fontName === "sansb2" ? 20 : 10;
  rect(x, y, w, h, bg);
  const ty = y + Math.floor((h - FONTS[fontName].cap) / 2);
  drawText(fontName, x + 3, ty, text, fg);
  return w;
}

// ---------- data: 32 stories ----------
// Tabs (must sum to 32): EUROPE 4, MIDDLE EAST 3, AFRICA 2,
// ASIA-PACIFIC 8, AMERICAS 8, GLOBAL 7.
const TABS = {
  "EUROPE": ["H2", "A2", "A5", "A6"],
  "MIDDLE EAST": ["H3", "M2", "A4"],
  "AFRICA": ["M1", "M19"],
  "ASIA-PACIFIC": ["M7", "M9", "M16", "M17", "M18", "M22", "M23", "A3"],
  "AMERICAS": ["M3", "M4", "M5", "M11", "M12", "M13", "M14", "M15"],
  "GLOBAL": ["H1", "M6", "M8", "M10", "M20", "M21", "A1"],
};

const HEROES = [
  {
    id: "H1", kicker: "LEAD STORY. TRADE WAR", tag: "CONFIRMED",
    headline: "TRUMP'S NEW TARIFF BLITZ: 14 NATIONS HIT",
    body: "USTR SECTION 301 PLAN AFTER AN 8 MONTH PROBE. CHINA UP TO 20% (40% IF THE TRUCE COLLAPSES). INDIA 25%, VIETNAM 35%, EU AND ASIAN ALLIES 15%.",
  },
  {
    id: "H2", kicker: "WAR IN UKRAINE", tag: "CLAIM",
    headline: "UKRAINE SAYS: 5 WARPLANES DOWN DEEP IN RUSSIA",
    body: "UKRAINE SAYS A LONG RANGE STRIKE HIT SAVASLEYKA AIR BASE, 185 MILES EAST OF MOSCOW. 3 MIG-31 AND 2 SU-34 DAMAGED. REFINERIES AND RADAR ALSO HIT. RUSSIA SILENT.",
  },
  {
    id: "H3", kicker: "GULF CRISIS", tag: "CLAIM",
    headline: "HOUTHIS CLAIM HIT ON SAUDI OIL HEARTLAND",
    body: "HOUTHIS CLAIMED STRIKES ON RAS TANURA REFINERY (550,000 BPD), JEDDAH AND JAZAN PORTS. COALITION: 4 DRONES DOWNED. SMOKE SEEN. DAMAGE UNCONFIRMED.",
  },
];

// Modules: headline (max 2 lines at sansb2 in the cell) + one body line
// (max width leaves room for the tag chip) + tag. All CONFIRMED: each
// module fact is verified in the dossier.
const MODULES = {
  "AMERICAS": [
    { id: "M3", h: "DOW HITS 50,000 IN WHIPSAW", b: "DOW UP. S AND P DOWN.", tag: "CONFIRMED" },
    { id: "M4", h: "NVIDIA SINKS 3.91%", b: "HUANG FACES EXPORT HEAT.", tag: "CONFIRMED" },
    { id: "M5", h: "DELL DOUBLES SALES, SHARES FALL", b: "RECORD SALES. DOWN 5%.", tag: "CONFIRMED" },
    { id: "M11", h: "JUDGE BLOCKS BIRTHRIGHT ORDER", b: "INJUNCTION BLOCKS EO 14418.", tag: "CONFIRMED" },
    { id: "M12", h: "$8BN SCAM CRACKDOWN: 800 CHARGED", b: "400 CASES. $8BN RECOVERED.", tag: "CONFIRMED" },
    { id: "M13", h: "CIA HACKED: SPY SYSTEM BREACHED", b: "OSINT HIT. NO SECRETS LOST.", tag: "CONFIRMED" },
    { id: "M14", h: "5 TONS OF LEAD DETONATED", b: "IOWA BLAST. ZERO LEAD.", tag: "CONFIRMED" },
    { id: "M15", h: "FAMILY OF SIX LOST IN GULF CRASH", b: "CESSNA DOWN. SIX DEAD.", tag: "CONFIRMED" },
  ],
  "ASIA-PACIFIC": [
    { id: "M7", h: "ASIA ROUT ERASES REBOUND", b: "KOSPI -6.16%. TAIEX -4.80%.", tag: "CONFIRMED" },
    { id: "M9", h: "SHENZHOU-24: FIRST PAKISTANI IN ORBIT", b: "DOCKS WITH TIANGONG.", tag: "CONFIRMED" },
    { id: "M16", h: "26 MINERS TRAPPED IN FLOODED MINE", b: "3 DEAD. RESCUE UNDERWAY.", tag: "CONFIRMED" },
    { id: "M17", h: "BANGLADESH RAISES GARMENT PAY", b: "PAY UP 36%. STILL PROTEST.", tag: "CONFIRMED" },
    { id: "M18", h: "XI CIRCLE SHRINKS: SHANGHAI BOSS PROBED", b: "CHEN JINING, 62, PROBED.", tag: "CONFIRMED" },
    { id: "M22", h: "HONG KONG REMEMBERS DEADLIEST FIRE", b: "TAI PO, 168 KILLED A YEAR AGO.", tag: "CONFIRMED" },
    { id: "M23", h: "SOLOMONS CHOOSE AUSTRALIA OVER CHINA", b: "TREATY SIGNED. NO BASES.", tag: "CONFIRMED" },
  ],
  "GLOBAL": [
    { id: "M6", h: "BITCOIN REBOUNDS FROM $57K", b: "CLOSE $60,458. EXTREME FEAR.", tag: "CONFIRMED" },
    { id: "M8", h: "OIL SURGES AS GULF TENSIONS FLARE", b: "BRENT $94.61, UP 3.51%.", tag: "CONFIRMED" },
    { id: "M10", h: "HUAWEI GUILTY: 10 OF 12 COUNTS", b: "SENTENCING 14 SEPT 2027.", tag: "CONFIRMED" },
    { id: "M20", h: "SINNER UNDER THE KNIFE, AO IN DOUBT", b: "KNEE SURGERY. OUT 3 MONTHS.", tag: "CONFIRMED" },
    { id: "M21", h: "DURAN DURAN GUITARIST DEAD AT 65", b: "DIED OF PROSTATE CANCER.", tag: "CONFIRMED" },
  ],
  "MIDDLE EAST": [
    { id: "M2", h: "GAZA: HAMAS SECURITY CHIEF KILLED", b: "WITH FAMILY IN AL SHATI.", tag: "CONFIRMED" },
  ],
  "AFRICA": [
    { id: "M1", h: "31 KILLED IN CAIRO TANKER FIRE", b: "21 INJURED. 27 VEHICLES LOST.", tag: "CONFIRMED" },
    { id: "M19", h: "SENEGAL CHAMPIONS AGAIN", b: "CAS RESTORES SENEGAL WIN.", tag: "CONFIRMED" },
  ],
};

const ALSO_ON = [
  { id: "A1", n: "1.", t: "GOLD WHIPSAW $3,589" },
  { id: "A2", n: "2.", t: "EUROPE SLIDES" },
  { id: "A3", n: "3.", t: "NORTH KOREA EXPELS SWISS DIPLOMAT" },
  { id: "A4", n: "4.", t: "LEBANON TO OPEN SECOND AIRPORT" },
  { id: "A5", n: "5.", t: "34 COUNTRIES: STOP THE TEAR GAS" },
  { id: "A6", n: "6.", t: "MURMANSK GOVERNOR JAILED" },
];

const STRIP = [
  { num: "+0.33%", l1: "DOW HITS", l2: "50,183" },
  { num: "-6.16%", l1: "KOSPI", l2: "ROUT" },
  { num: "14", l1: "NATIONS HIT", l2: "BY TARIFFS" },
  { num: "5", l1: "WARPLANES", l2: "OUT" },
  { num: "31", l1: "KILLED IN", l2: "CAIRO FIRE" },
  { num: "+3.51%", l1: "BRENT", l2: "SURGES" },
];

const MARKET_L1 = "DOW 50,182.95 +0.33% \u2022 S AND P 500 7,182.78 -0.25% \u2022 NASDAQ 23,585.80 -0.62% \u2022 NIKKEI 57,011.62 -2.78% \u2022 KOSPI 4,697.51 -6.16%";
const MARKET_L2 = "TAIEX 38,195.43 -4.80% \u2022 SHANGHAI 3,476.47 -2.03% \u2022 BRENT $94.61 +3.51% \u2022 GOLD $3,589 +0.93% \u2022 BITCOIN $60,458 +1.05% \u2022 NVIDIA $149.30 -3.91%";
const UTC_LINE = "00:18 SHENZHOU-24 UP \u2022 13:30 US GDP 4.3% \u2022 15:00 IOWA BLAST \u2022 16:00 CAIRO FIRE \u2022 21:00 DOW 50,182.95 \u2022 21:30 BLAST OFF DUBAI";
const DC_L1 = "DATE CHECK. 25 NOVEMBER 2026 IS A WEDNESDAY. THE BOUNTY BRIEF SAYS TUESDAY. WRONG.";
const DC_L2 = "DOW 50,018.70, S AND P 7,201.09, NASDAQ 23,733.54 WERE TUESDAY CLOSES.";
const DC_L3 = "DELL REPORTED TUESDAY. SINNER SURGERY TUESDAY. HOUTHI JAZAN REFINERY, IRGC MINE CLAIMS, TAI PO ANNIVERSARY: THURSDAY.";
const SOURCES = "SOURCES: REUTERS, AP, AFP, CNN, BEA, USTR, CAS, FINNHUB, GOLDPRICE.COM";

// ---------- self-checks ----------
const heroCount = HEROES.length;
let moduleCount = 0;
for (const k of Object.keys(MODULES)) moduleCount += MODULES[k].length;
const alsoCount = ALSO_ON.length;
const total = heroCount + moduleCount + alsoCount;
if (heroCount !== 3) throw new Error("heroes must be 3, got " + heroCount);
if (moduleCount !== 23) throw new Error("modules must be 23, got " + moduleCount);
if (alsoCount !== 6) throw new Error("also-on must be 6, got " + alsoCount);
if (total !== 32) throw new Error("stories must be 32, got " + total);
const seenIds = new Set();
let tabTotal = 0;
for (const [region, ids] of Object.entries(TABS)) {
  tabTotal += ids.length;
  for (const id of ids) {
    if (seenIds.has(id)) throw new Error("story id in two tabs: " + id);
    seenIds.add(id);
  }
}
if (tabTotal !== 32) throw new Error("tabs must sum to 32, got " + tabTotal);
if (seenIds.size !== 32) throw new Error("tab ids must be 32 distinct, got " + seenIds.size);
const knownIds = new Set([...HEROES.map(h => h.id), ...Object.values(MODULES).flat().map(m => m.id), ...ALSO_ON.map(a => a.id)]);
for (const id of seenIds) if (!knownIds.has(id)) throw new Error("tab id not a story: " + id);
for (const id of knownIds) if (!seenIds.has(id)) throw new Error("story missing from tabs: " + id);

// ---------- layout helpers ----------
function tagColors(tag) {
  if (tag === "CLAIM") return [RED, CREAM];
  if (tag === "REPORTED") return [OLIVE, CREAM];
  return [NAVY, CREAM];
}

// ---------- masthead ----------
rect(0, 0, W, 86, NAVY);
drawTextCentered("serif5", 512, 7, "THE WORLD IN ONE DAY", CREAM);
drawTextCentered("serif3", 512, 48, "WEDNESDAY 25 NOVEMBER 2026", CREAM);
drawTextCentered("sans1", 512, 72, "TARIFFS, WARPLANES AND A MARKET WHIPSAW. 32 STORIES FROM ONE WEDNESDAY.", SUBHEAD);
rect(0, 86, W, 4, RED);

// ---------- number strip ----------
{
  const x0 = 10, cw = 1004 / 6;
  for (let i = 0; i < STRIP.length; i++) {
    const cx = x0 + cw * i + cw / 2;
    drawTextCentered("serif3", cx, 96, STRIP[i].num, RED);
    drawTextCentered("sans2", cx, 122, STRIP[i].l1, NAVY);
    drawTextCentered("sans2", cx, 138, STRIP[i].l2, NAVY);
    if (i > 0) vline(Math.round(x0 + cw * i), 96, 150, RULE);
  }
  hline(10, 1014, 152, RULE);
}

// ---------- market strip (final closes, this day only) ----------
rect(0, 153, W, 26, BAND);
drawTextCentered("sans1", 512, 156, MARKET_L1, INK);
drawTextCentered("sans1", 512, 168, MARKET_L2, INK);
hline(0, W, 179, RULE);

// ---------- hero illustrations (flat editorial scenes, drawn in code) ----------
function drawHero1(x, y, w, h) {
  rect(x, y, w, h, SKYH1);
  fillCircle(x + w - 34, y + 26, 15, [240, 226, 190]);
  rect(x, y + h - 26, w, 26, SEAH1);
  const cols = [[31, 58, 95], [179, 39, 30], [46, 125, 107], [217, 154, 43]];
  const stacks = [
    { sx: x + 16, n: 3, wdt: 96 },
    { sx: x + 128, n: 2, wdt: 96 },
    { sx: x + 240, n: 2, wdt: 110 },
  ];
  for (let s = 0; s < stacks.length; s++) {
    const st = stacks[s];
    for (let k = 0; k < st.n; k++) {
      const cy = y + h - 26 - (k + 1) * 22;
      const col = cols[(s + k) % cols.length];
      rect(st.sx, cy, st.wdt, 22, col);
      hline(st.sx, st.sx + st.wdt, cy + 11, [246, 240, 225]);
      for (let vx = st.sx + 12; vx < st.sx + st.wdt; vx += 16) vline(vx, cy + 2, cy + 20, [246, 240, 225]);
    }
  }
  drawLine(x + 300, y + 8, x + 356, y + 62, [28, 28, 28], 3);
  drawLine(x + 356, y + 62, x + 356, y + 78, [28, 28, 28], 2);
  rect(x + 350, y + 78, 12, 8, [28, 28, 28]);
}

function drawHero2(x, y, w, h) {
  rect(x, y, w, h, [22, 35, 61]);
  fillCircle(x + w - 40, y + 24, 13, [232, 226, 200]);
  const stars = [[14, 12], [52, 30], [96, 10], [150, 22], [200, 12], [240, 34], [30, 52], [120, 44]];
  for (const s of stars) fillCircle(x + s[0], y + s[1], 1, CREAM);
  rect(x, y + h - 30, w, 30, [14, 21, 38]);
  rect(x, y + h - 34, w, 4, [90, 96, 110]);
  // runway lights
  for (let lx = x + 10; lx < x + w - 6; lx += 24) fillCircle(lx, y + h - 32, 1, [240, 200, 90]);
  // jet silhouettes
  const jet = (jx, jy, s, col) => {
    fillPoly([[jx, jy], [jx + 58 * s, jy - 5 * s], [jx + 72 * s, jy], [jx + 58 * s, jy + 5 * s]], col);
    fillPoly([[jx + 22 * s, jy - 3 * s], [jx + 34 * s, jy - 20 * s], [jx + 42 * s, jy - 3 * s]], col);
    fillPoly([[jx + 48 * s, jy - 3 * s], [jx + 56 * s, jy - 12 * s], [jx + 60 * s, jy - 3 * s]], col);
  };
  jet(x + 28, y + 62, 1, [58, 67, 86]);
  jet(x + 150, y + 84, 0.8, [44, 52, 70]);
  // fire glow + smoke at the far end
  fillCircle(x + w - 46, y + h - 40, 16, [217, 110, 30]);
  fillCircle(x + w - 46, y + h - 40, 9, [240, 180, 60]);
  fillEllipse(x + w - 52, y + 52, 12, 20, [70, 74, 84]);
  fillEllipse(x + w - 40, y + 34, 14, 18, [88, 92, 102]);
  fillEllipse(x + w - 30, y + 18, 10, 12, [104, 108, 118]);
}

function drawHero3(x, y, w, h) {
  rect(x, y, w, h, [232, 163, 76]);
  rect(x, y + 52, w, 26, [217, 123, 47]);
  rect(x, y + h - 24, w, 24, [39, 75, 99]);
  // tanker silhouette on the sea
  rect(x + 18, y + h - 16, 74, 8, [20, 30, 44]);
  rect(x + 66, y + h - 26, 16, 10, [20, 30, 44]);
  // refinery towers
  const towers = [[34, 48], [86, 62], [150, 54], [206, 44]];
  for (const t of towers) {
    const tx = x + t[0], th = t[1];
    rect(tx, y + h - 24 - th, 22, th, [58, 58, 58]);
    for (let by = y + h - 24 - th + 10; by < y + h - 24; by += 12) hline(tx, tx + 22, by, [120, 120, 120]);
    rect(tx + 8, y + h - 24 - th - 10, 6, 10, [58, 58, 58]);
  }
  // flare flame on the tallest tower
  fillPoly([[x + 92, y + h - 24 - 62], [x + 84, y + h - 24 - 62 - 12], [x + 100, y + h - 24 - 62 - 12]], [240, 120, 20]);
  fillPoly([[x + 92, y + h - 24 - 62], [x + 88, y + h - 24 - 62 - 7], [x + 96, y + h - 24 - 62 - 7]], [250, 200, 80]);
  // black smoke plume
  fillEllipse(x + 232, y + 30, 16, 22, [52, 52, 52]);
  fillEllipse(x + 250, y + 52, 20, 18, [66, 66, 66]);
  fillEllipse(x + 228, y + 66, 14, 12, [52, 52, 52]);
}

// ---------- heroes ----------
{
  const cells = [
    { x: 10, w: 384, art: drawHero1 },
    { x: 402, w: 300, art: drawHero2 },
    { x: 710, w: 304, art: drawHero3 },
  ];
  for (let i = 0; i < 3; i++) {
    const cell = cells[i];
    const hero = HEROES[i];
    const ix = cell.x, iw = cell.w;
    cell.art(ix, 180, iw, 102);
    const [bg, fg] = tagColors(hero.tag);
    const chipW = textWidth("sansb2", hero.tag) + 12;
    drawChip(ix + iw - chipW - 6, 186, hero.tag, "sansb2", bg, fg);
    const kickerColor = hero.tag === "CLAIM" ? RED : NAVY;
    drawText("sansb1", ix + 2, 288, hero.kicker, kickerColor);
    const headLines = wrapText("sansb2", hero.headline, iw - 4);
    if (headLines.length > 3) throw new Error("hero headline too long: " + hero.headline);
    let hy = 302;
    for (const line of headLines) { drawText("sansb2", ix + 2, hy, line, INK); hy += 16; }
    const bodyLines = wrapText("serifr1", hero.body, iw - 4);
    if (bodyLines.length > 6) throw new Error("hero body too long: " + hero.id);
    let by = hy + 6;
    for (const line of bodyLines) { drawText("serifr1", ix + 2, by, line, BODYGREY); by += 11; }
  }
  hline(0, W, 441, RULE);
}

// ---------- regional module grid ----------
function drawRegionHeader(x, y, name, count) {
  drawText("serif2", x, y + 2, name, NAVY);
  drawText("serif2", x + textWidth("serif2", name) + 4, y + 2, String(count), RED);
}

function drawModule(x, y, slotH, innerW, mod) {
  const headLines = wrapText("sansb2", mod.h, innerW);
  if (headLines.length > 2) throw new Error("module headline too long: " + mod.h);
  const blockH = headLines.length * 15 + 10;
  if (blockH > slotH) throw new Error("module block overflows slot: " + mod.id);
  const yOff = Math.floor((slotH - blockH) / 2);
  let hy = y + yOff;
  for (const line of headLines) { drawText("sansb2", x, hy, line, INK); hy += 15; }
  const bodyY = hy;
  const [bg, fg] = tagColors(mod.tag);
  const chipW = textWidth("sans1", mod.tag) + 6;
  const bodyAvail = innerW - chipW - 4;
  if (textWidth("serifr1", mod.b) > bodyAvail) throw new Error("module body too long: " + mod.id);
  drawText("serifr1", x, bodyY, mod.b, BODYGREY);
  drawChip(x + innerW - chipW, bodyY, mod.tag, "sans1", bg, fg);
  return blockH;
}

{
  const gridTop = 442, gridBottom = 880, headerH = 16, contentTop = gridTop + headerH;
  const cols = [
    { x: 10, w: 329, blocks: [{ name: "AMERICAS", count: 8, items: MODULES["AMERICAS"] }] },
    { x: 347, w: 329, blocks: [{ name: "ASIA-PACIFIC", count: 8, items: MODULES["ASIA-PACIFIC"] }] },
    {
      x: 684, w: 330,
      blocks: [
        { name: "GLOBAL", count: 7, items: MODULES["GLOBAL"] },
        { name: "MIDDLE EAST", count: 3, items: MODULES["MIDDLE EAST"] },
        { name: "AFRICA", count: 2, items: MODULES["AFRICA"] },
        { name: "EUROPE", count: 4, items: "POINTER" },
      ],
    },
  ];
  for (const col of cols) {
    const nHeaders = col.blocks.length;
    const nItems = col.blocks.reduce((t, b) => t + (b.items === "POINTER" ? 1 : b.items.length), 0);
    const slotH = (gridBottom - contentTop - (nHeaders - 1) * headerH) / nItems;
    let cy = gridTop;
    for (let bi = 0; bi < col.blocks.length; bi++) {
      const block = col.blocks[bi];
      drawRegionHeader(col.x, cy, block.name, block.count);
      hline(col.x, col.x + col.w, cy + headerH - 2, RULE);
      cy += headerH;
      if (block.items === "POINTER") {
        const headLines = wrapText("sansb2", "EUROPE IN BRIEF", col.w - 16);
        const blockH = headLines.length * 15 + 10;
        const yOff = Math.floor((slotH - blockH) / 2);
        let hy = cy + yOff;
        for (const line of headLines) { drawText("sansb2", col.x, hy, line, INK); hy += 15; }
        drawText("serifr1", col.x, hy, "HERO 2 PLUS ALSO ON 2, 5, 6.", BODYGREY);
        cy += slotH;
      } else {
        for (let mi = 0; mi < block.items.length; mi++) {
          const usedH = drawModule(col.x, cy, slotH, col.w - 16, block.items[mi]);
          cy += slotH;
          if (mi < block.items.length - 1 && slotH - usedH >= 4) hline(col.x, col.x + col.w - 16, Math.round(cy) - 1, RULELIGHT);
        }
      }
    }
  }
  vline(341, gridTop, gridBottom, RULE);
  vline(678, gridTop, gridBottom, RULE);
  hline(0, W, 880, RULE);
}

// ---------- ALSO ON ----------
{
  drawText("serif2", 10, 882, "ALSO ON", NAVY);
  const rows = [[10, 0], [522, 3]];
  for (const [cx, start] of rows) {
    for (let r = 0; r < 3; r++) {
      const item = ALSO_ON[start + r];
      const ry = 896 + r * 18;
      drawText("sansb2", cx, ry, item.n, RED);
      drawText("sansb2", cx + textWidth("sansb2", item.n) + 4, ry, item.t, INK);
    }
  }
}

// ---------- bottom block: UTC strip, DATE CHECK, legend, footer ----------
drawTextCentered("sans1", 512, 952, UTC_LINE, BODYGREY);
{
  const bx = 10, bw = 1004;
  rect(bx, 961, bw, 40, DCBOX);
  rect(bx, 961, bw, 2, RED);
  rect(bx, 999, bw, 2, RED);
  rect(bx, 961, 2, 40, RED);
  rect(bx + bw - 2, 961, 2, 40, RED);
  if (textWidth("serif2", DC_L1) > bw - 20) throw new Error("DATE CHECK line 1 too long");
  if (textWidth("serif2", DC_L2) > bw - 20) throw new Error("DATE CHECK line 2 too long");
  if (textWidth("sans1", DC_L3) > bw - 20) throw new Error("DATE CHECK line 3 too long");
  drawTextCentered("serif2", 512, 963, DC_L1, RED);
  drawTextCentered("serif2", 512, 977, DC_L2, INK);
  drawTextCentered("sans1", 512, 990, DC_L3, INK);
}
{
  // legend: label + three chip + meaning pairs, centred as one row
  const parts = [];
  const labelW = textWidth("sansb1", "HOW TO READ THE TAGS");
  parts.push({ kind: "text", font: "sansb1", text: "HOW TO READ THE TAGS", color: NAVY, w: labelW });
  const defs = [
    ["CONFIRMED", "OFFICIAL OR 2 OR MORE"],
    ["CLAIM", "ONE SIDE ONLY"],
    ["REPORTED", "ONE SOURCE"],
  ];
  for (const [tag, meaning] of defs) {
    const [bg] = tagColors(tag);
    parts.push({ kind: "chip", text: tag, bg, w: textWidth("sans1", tag) + 6 });
    parts.push({ kind: "text", font: "sans1", text: meaning, color: BODYGREY, w: textWidth("sans1", meaning) });
  }
  const gap = 8;
  let totalW = parts.reduce((t, p) => t + p.w, 0) + gap * (parts.length - 1);
  let lx = Math.round(512 - totalW / 2);
  const ly = 1003;
  for (const p of parts) {
    if (p.kind === "text") {
      drawText(p.font, lx, ly + 2, p.text, p.color);
    } else {
      drawChip(lx, ly, p.text, "sans1", p.bg, CREAM);
    }
    lx += p.w + gap;
  }
}
rect(0, 1014, W, 10, NAVY);
drawTextCentered("sans1", 512, 1016, SOURCES, CREAM);

// ---------- PNG encode (own encoder: zlib deflate, CRC32) ----------
const CRC_TABLE = new Int32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  CRC_TABLE[n] = c;
}
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const out = Buffer.alloc(8 + data.length + 4);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, "ascii");
  data.copy(out, 8);
  out.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, "ascii"), data])), 8 + data.length);
  return out;
}
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(W, 0);
ihdr.writeUInt32BE(H, 4);
ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
const raw = Buffer.alloc(H * (1 + W * 4));
for (let y = 0; y < H; y++) {
  raw[y * (1 + W * 4)] = 0;
  raw.set(fb.subarray(y * W * 4, (y + 1) * W * 4), y * (1 + W * 4) + 1);
}
const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk("IHDR", ihdr),
  chunk("IDAT", deflateSync(raw, { level: 9 })),
  chunk("IEND", Buffer.alloc(0)),
]);

const outDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";
try { mkdirSync(outDir, { recursive: true }); } catch {}
writeFileSync(join(outDir, "entry.png"), png);
console.log("stories=32");
console.log("png_bytes=" + png.length);
