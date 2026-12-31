/**
 * Geometry-based response distributions for the 2019+ report layout.
 *
 * The stacked bar charts only print a percentage label when a segment is wide
 * enough, so text extraction misses small shares and has to guess which
 * category each printed label belongs to. The bars themselves are vector
 * rectangles, so we read them directly:
 *
 *   pdftocairo -svg  → filled rectangles (x, width, colour) per page
 *   pdftotext -bbox  → word positions (question text, legend, printed labels)
 *
 * The legend (small coloured squares + text) gives colour → category; each
 * full-width row of legend-coloured rectangles is one question; segment width /
 * row width is the share. A row is only returned when every printed label on it
 * agrees with the geometry (±1 percentage point).
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cleanQuestionText } from "./utils.js";

export type Category =
  | "stronglyDisagree"
  | "disagree"
  | "neither"
  | "agree"
  | "stronglyAgree"
  | "dontKnow";

export interface BarRow {
  questionText: string;
  /** Share per category in percent (1 decimal); categories absent from the bar are 0. */
  pcts: Record<Category, number>;
  /** Number of printed labels that were checked against the geometry. */
  labelsChecked: number;
}

interface Rect { x: number; w: number; y: number; h: number; cy: number; color: string }
interface Word { x0: number; x1: number; cy: number; text: string }

const CATEGORIES: Category[] = ["stronglyDisagree", "disagree", "neither", "agree", "stronglyAgree", "dontKnow"];

function decodeEntities(s: string): string {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#(\d+);/g, (_, c) => String.fromCharCode(Number(c)));
}

export function parseRects(pageSvg: string): Rect[] {
  const out: Rect[] = [];
  const seen = new Set<string>();
  for (const m of pageSvg.matchAll(/<path\b([^>]*)>/g)) {
    const a = m[1];
    const fill = a.match(/ fill="rgb\(([^)]*)\)"/);
    if (!fill) continue;
    const op = a.match(/fill-opacity="([^"]*)"/);
    if (op && Number(op[1]) < 0.5) continue;
    const dAttr = a.match(/ d="([^"]*)"/);
    if (!dAttr) continue;
    const t = a.match(/transform="matrix\(([^)]*)\)"/);
    const M = t ? t[1].split(",").map(Number) : [1, 0, 0, 1, 0, 0];
    const color = fill[1].split(",").map((v) => Math.round(parseFloat(v))).join("/");
    // A path may hold several rectangles (2020–2023 draw one path per colour)
    for (const d of dAttr[1].matchAll(/M ([\d.-]+) ([\d.-]+) L ([\d.-]+) ([\d.-]+) L ([\d.-]+) ([\d.-]+) L ([\d.-]+) ([\d.-]+) Z/g)) {
      const pts = [[+d[1], +d[2]], [+d[3], +d[4]], [+d[5], +d[6]], [+d[7], +d[8]]].map(([x, y]) => [
        M[0] * x + M[2] * y + M[4],
        M[1] * x + M[3] * y + M[5],
      ]);
      const xs = pts.map((p) => p[0]);
      const ys = pts.map((p) => p[1]);
      const x = Math.min(...xs);
      const y = Math.min(...ys);
      const w = Math.max(...xs) - x;
      const h = Math.max(...ys) - y;
      if (w <= 0.01 || h <= 0.5) continue;
      const key = `${x.toFixed(1)},${w.toFixed(1)},${y.toFixed(1)},${color}`;
      if (seen.has(key)) continue; // fill + stroke duplicates
      seen.add(key);
      out.push({ x, w, y, h, cy: y + h / 2, color });
    }
  }
  return out;
}

export function parseWords(pageHtml: string): Word[] {
  return [...pageHtml.matchAll(/xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]*)</g)].map((m) => ({
    x0: +m[1],
    x1: +m[3],
    cy: (+m[2] + +m[4]) / 2,
    text: decodeEntities(m[5]),
  }));
}

function legendCategory(text: string): Category | null {
  const t = text.toLowerCase().replace(/\s+/g, "");
  if (t.includes("+")) return null; // combined categories ("Instämmer + Instämmer helt")
  if (t.includes("vetinte") || t.includes("vetej")) return "dontKnow";
  if (t.includes("intealls")) return "stronglyDisagree";
  if (t.includes("varken")) return "neither";
  if (t.includes("helt")) return "stronglyAgree";
  if (t.includes("instämmerinte")) return "disagree";
  if (t.startsWith("instämmer")) return "agree";
  return null;
}

/** colour → category from the legend's small squares, or null if no full legend. */
export function legendMap(rects: Rect[], words: Word[]): Map<string, Category> | null {
  const markers = rects.filter((r) => r.w >= 1.5 && r.w <= 9 && r.h >= 1.5 && r.h <= 9 && Math.abs(r.w - r.h) < 1);
  // Group markers into lines
  const lines: Rect[][] = [];
  for (const r of [...markers].sort((a, b) => a.cy - b.cy)) {
    const last = lines[lines.length - 1];
    if (last && Math.abs(last[0].cy - r.cy) < 2) last.push(r);
    else lines.push([r]);
  }
  for (const line of lines) {
    if (line.length < 4) continue;
    line.sort((a, b) => a.x - b.x);
    const map = new Map<string, Category>();
    let ok = true;
    for (let i = 0; i < line.length; i++) {
      const start = line[i].x + line[i].w;
      const end = i + 1 < line.length ? line[i + 1].x : Infinity;
      const text = words
        .filter((w) => Math.abs(w.cy - line[i].cy) < 4 && w.x0 >= start - 1 && w.x1 <= end + 1)
        .sort((a, b) => a.x0 - b.x0)
        .map((w) => w.text)
        .join(" ");
      const cat = legendCategory(text);
      if (!cat) { ok = false; break; }
      map.set(line[i].color, cat);
    }
    if (ok && map.size >= 4) return map;
  }
  return null;
}

/** Category colours used by the report generator (2020–2023 and 2024+ templates). */
const KNOWN_PALETTE = new Map<string, Category>([
  ["92/35/0", "stronglyDisagree"], ["95/58/35", "disagree"], ["96/88/52", "neither"],
  ["62/80/56", "agree"], ["39/71/29", "stronglyAgree"], ["65/65/65", "dontKnow"],
  ["88/42/33", "stronglyDisagree"], ["94/71/27", "disagree"], ["100/100/20", "neither"],
  ["70/90/30", "agree"], ["40/80/40", "stronglyAgree"], ["87/87/87", "dontKnow"],
]);

function normalizeQ(s: string): string {
  return cleanQuestionText(s).toLowerCase().replace(/[^a-zåäöé0-9]/g, "");
}

export function sameQuestion(a: string, b: string): boolean {
  const x = normalizeQ(a);
  const y = normalizeQ(b);
  if (!x || !y) return false;
  if (x === y) return true;
  const n = Math.min(x.length, y.length);
  return n >= 25 && (x.startsWith(y) || y.startsWith(x));
}

/**
 * Every answer is a whole respondent, so a row's true shares are k/n of some
 * answer count n. Find the smallest n whose shares round to every printed
 * label and stay within 1.5 points of the drawn widths; null if none fits.
 */
export function exactShares(
  measured: Record<Category, number>,
  printed: Map<Category, number>,
): Record<Category, number> | null {
  const cats = CATEGORIES.filter((c) => measured[c] > 0);
  for (let n = 2; n <= 300; n++) {
    const k = cats.map((c) => Math.round((measured[c] * n) / 100));
    if (k.some((x) => x < 1) || k.reduce((a, b) => a + b, 0) !== n) continue;
    const share = k.map((x) => (100 * x) / n);
    const fits = cats.every((c, i) => {
      if (Math.abs(share[i] - measured[c]) > 1.5) return false;
      const lab = printed.get(c);
      return lab === undefined || lab === Math.floor(share[i] + 1e-9) || lab === Math.ceil(share[i] - 1e-9);
    });
    if (!fits) continue;
    const out = Object.fromEntries(CATEGORIES.map((c) => [c, 0])) as Record<Category, number>;
    cats.forEach((c, i) => (out[c] = Math.round(share[i] * 10) / 10));
    return out;
  }
  return null;
}

export function barsOnPage(pageSvg: string, pageHtml: string): BarRow[] {
  const rects = parseRects(pageSvg);
  const words = parseWords(pageHtml);
  // Some reports draw the legend as an image; fall back to the known palettes
  // when the legend text is present (rows are still checked against labels).
  // Never on the "Högst andel …" pages, whose bars use combined categories
  // ("Instämmer + Instämmer helt") in the same colours.
  const pageText = words.map((w) => w.text).join(" ");
  const legend = legendMap(rects, words) ??
    (/Instämmer inte alls/.test(pageText) && !/\+/.test(pageText) && !/Högst\s+andel/i.test(pageText) ? KNOWN_PALETTE : null);
  if (!legend) return [];

  const segs = rects.filter((r) => legend.has(r.color) && r.h >= 4 && r.h <= 60);
  const rows: { cy: number; segs: Rect[] }[] = [];
  for (const r of [...segs].sort((a, b) => a.cy - b.cy)) {
    const last = rows[rows.length - 1];
    if (last && Math.abs(last.cy - r.cy) < 2) last.segs.push(r);
    else rows.push({ cy: r.cy, segs: [r] });
  }
  // Small squares are legend markers — unless they join another segment of the
  // row: with ~8 px bars, a one-answer segment (2.4 % of 41) is also ~7.4 × 8.
  const isSquare = (r: Rect) => r.w < 9 && Math.abs(r.w - r.h) < 1;
  for (const row of rows) {
    row.segs = row.segs.filter((r) => !isSquare(r) || row.segs.some((o) =>
      o !== r && (Math.abs(o.x + o.w - r.x) < 1 || Math.abs(r.x + r.w - o.x) < 1)));
  }
  for (let i = rows.length - 1; i >= 0; i--) if (rows[i].segs.length === 0) rows.splice(i, 1);
  if (rows.length === 0) return [];
  const widths = rows.map((r) => r.segs.reduce((a, s) => a + s.w, 0));
  const full = Math.max(...widths);
  const spacing = rows.length > 1
    ? [...rows.slice(1).map((r, i) => r.cy - rows[i].cy)].sort((a, b) => a - b)[Math.floor((rows.length - 1) / 2)]
    : 28;

  const out: BarRow[] = [];
  rows.forEach((row, i) => {
    const total = widths[i];
    if (total < full * 0.97) return; // not a 100% stacked bar
    row.segs.sort((a, b) => a.x - b.x);
    const x0 = row.segs[0].x;
    const x1 = row.segs[row.segs.length - 1].x + row.segs[row.segs.length - 1].w;

    const pcts = Object.fromEntries(CATEGORIES.map((c) => [c, 0])) as Record<Category, number>;
    for (const s of row.segs) pcts[legend.get(s.color)!] += (100 * s.w) / total;
    for (const c of CATEGORIES) pcts[c] = Math.round(pcts[c] * 10) / 10;

    // Printed labels on this row must agree with the geometry
    const labels = words.filter((w) => /^\d{1,3}%$/.test(w.text) && Math.abs(w.cy - row.cy) < 4 && w.x0 >= x0 - 2 && w.x1 <= x1 + 2);
    let checked = 0;
    let worst = 0;
    const printed = new Map<Category, number>();
    for (const l of labels) {
      const cx = (l.x0 + l.x1) / 2;
      const seg = row.segs.find((s) => cx >= s.x - 0.5 && cx <= s.x + s.w + 0.5);
      if (!seg) return;
      const v = parseInt(l.text, 10);
      const cat = legend.get(seg.color)!;
      const dev = Math.abs(pcts[cat] - v);
      if (dev > 1) return; // disagreement → don't trust this row
      worst = Math.max(worst, dev);
      printed.set(cat, v);
      checked++;
    }
    // Precise bars agree with their (rounded) labels to within ~0.55. Some years
    // (2020) draw bars up to a point off; there, recover the exact shares.
    if (worst > 0.6) {
      const exact = exactShares(pcts, printed);
      if (exact) Object.assign(pcts, exact);
    }

    // Question text: words left of the bar, vertically within half a row
    const q = words
      .filter((w) => w.x1 < x0 - 2 && Math.abs(w.cy - row.cy) < spacing * 0.5)
      .sort((a, b) => (Math.abs(a.cy - b.cy) > 3 ? a.cy - b.cy : a.x0 - b.x0))
      .map((w) => w.text)
      .join(" ");
    if (normalizeQ(q).length < 8) return;
    out.push({ questionText: cleanQuestionText(q), pcts, labelsChecked: checked });
  });
  return out;
}

export interface PdfPage { svg: string; html: string }

/** Render every page once: vector shapes (pdftocairo SVG) + word boxes (pdftotext -bbox). */
export function loadPdfGeometry(pdfPath: string): PdfPage[] {
  const dir = mkdtempSync(join(tmpdir(), "bars-"));
  try {
    const svgPath = join(dir, "doc.svg");
    execFileSync("pdftocairo", ["-svg", pdfPath, svgPath], { stdio: "ignore" });
    const svg = readFileSync(svgPath, "utf8");
    const html = execFileSync("pdftotext", ["-bbox", pdfPath, "-"], { encoding: "utf8", maxBuffer: 64 << 20, stdio: ["ignore", "pipe", "ignore"] });
    const svgPages = svg.split(/<page\b[^>]*>/).slice(1);
    const htmlPages = html.split(/<page\b[^>]*>/).slice(1);
    return svgPages.slice(0, htmlPages.length).map((svg, i) => ({ svg, html: htmlPages[i] }));
  } catch {
    return [];
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Extract all geometry-verified response distribution rows. */
export function extractResponseBars(pdf: string | PdfPage[]): BarRow[] {
  const pages = typeof pdf === "string" ? loadPdfGeometry(pdf) : pdf;
  return pages.flatMap((p) => barsOnPage(p.svg, p.html));
}

// ── Gender split ("Könsuppdelad andel positiva") ──

export interface GenderBarRow {
  questionText: string;
  total: number | null;
  flicka: number | null;
  pojke: number | null;
}

type Series = "total" | "flicka" | "pojke";

function seriesLegend(rects: Rect[], words: Word[]): Map<string, Series> | null {
  const markers = rects.filter((r) => r.w >= 1.5 && r.w <= 9 && r.h >= 1.5 && r.h <= 9 && Math.abs(r.w - r.h) < 1);
  const map = new Map<string, Series>();
  for (const m of markers) {
    const next = words
      .filter((w) => Math.abs(w.cy - m.cy) < 4 && w.x0 >= m.x + m.w - 1 && w.x0 <= m.x + m.w + 15)
      .sort((a, b) => a.x0 - b.x0)[0];
    if (!next) continue;
    const t = next.text.toLowerCase();
    if (t.startsWith("flick")) map.set(m.color, "flicka");
    else if (t.startsWith("pojk")) map.set(m.color, "pojke");
    else if (t.startsWith("total")) map.set(m.color, "total");
  }
  const series = new Set(map.values());
  // 2024+: Totalt/Flicka/Pojke (2026: Flicka/Pojke); 2020–2023: Total only
  if ((series.has("flicka") && series.has("pojke")) || series.has("total")) return map;
  // Some 2020 reports draw no legend markers: fall back to the chart palette (as
  // the other reports' legends define it) when the page names the series
  const named = (s: string) => words.some((w) => w.text.toLowerCase().startsWith(s));
  if (map.size > 0 || !named("flick") || !named("pojk")) return null;
  for (const r of rects) {
    const s = paletteSeries(r.color);
    if (s) map.set(r.color, s);
  }
  return map.size > 0 ? map : null;
}

const GENDER_PALETTE: Array<[number[], Series]> = [
  [[0, 60, 56], "total"],
  [[92, 82, 54], "flicka"],
  [[96, 64, 52], "pojke"],
];

function paletteSeries(color: string): Series | null {
  const c = color.split("/").map(Number);
  if (c.length !== 3 || c.some(Number.isNaN)) return null;
  const hit = GENDER_PALETTE.find(([p]) => p.every((v, i) => Math.abs(v - c[i]) <= 2));
  return hit ? hit[1] : null;
}

function findAxis(words: Word[]): { x0: number; v0: number; scale: number; cy: number } | null {
  const ticks = words
    .filter((w) => /^\d{1,3}%$/.test(w.text))
    .map((w) => ({ x: (w.x0 + w.x1) / 2, cy: w.cy, v: parseInt(w.text, 10) }));
  const lines: (typeof ticks)[] = [];
  for (const t of [...ticks].sort((a, b) => a.cy - b.cy)) {
    const l = lines.find((l) => Math.abs(l[0].cy - t.cy) < 2);
    if (l) l.push(t); else lines.push([t]);
  }
  for (const l of lines) {
    l.sort((a, b) => a.x - b.x);
    if (l.length < 3 || l[l.length - 1].v !== 100) continue;
    const step = l[1].v - l[0].v;
    if (step <= 0 || l.some((t, i) => t.v !== l[0].v + i * step)) continue;
    const scale = (l[l.length - 1].x - l[0].x) / (100 - l[0].v);
    if (l.some((t) => Math.abs(l[0].x + (t.v - l[0].v) * scale - t.x) > 2)) continue;
    return { x0: l[0].x, v0: l[0].v, scale, cy: l[0].cy };
  }
  return null;
}

function genderOnPage(pageSvg: string, pageHtml: string): GenderBarRow[] {
  const rects = parseRects(pageSvg);
  const words = parseWords(pageHtml);
  const legend = seriesLegend(rects, words);
  if (!legend) return [];
  // Axis: a line of evenly spaced, increasing "N%" tick labels. Usually 0%–100%,
  // but the Helhetsomdöme chart's axis can start higher (e.g. 82%–100%); bars
  // start at the first tick.
  const axis = findAxis(words);
  if (!axis) return [];
  const scale = axis.scale;
  const bars = rects
    .filter((r) => legend.has(r.color) && r.h >= 4 && r.h <= 40 && Math.abs(r.x - axis!.x0) < 3)
    .sort((a, b) => a.cy - b.cy);
  if (bars.length === 0) return [];
  // Group consecutive bars into questions: a group ends when a series repeats
  const groups: Rect[][] = [];
  for (const b of bars) {
    const g = groups[groups.length - 1];
    if (g && !g.some((x) => x.color === b.color) && b.cy - g[g.length - 1].cy < b.h * 2.5) g.push(b);
    else groups.push([b]);
  }
  const centers = groups.map((g) => (g[0].cy + g[g.length - 1].cy) / 2);
  const out: GenderBarRow[] = [];
  groups.forEach((g, gi) => {
    const row: GenderBarRow = { questionText: "", total: null, flicka: null, pojke: null };
    for (const b of g) {
      const v = Math.round((axis!.v0 + (b.x + b.w - axis!.x0) / scale) * 10) / 10;
      // A printed label right of the bar end must agree
      const label = words.find((w) => /^\d{1,3}%$/.test(w.text) && Math.abs(w.cy - b.cy) < Math.max(3, b.h / 2) && w.x0 >= b.x + b.w - 2 && w.x0 <= b.x + b.w + 30);
      if (label && Math.abs(parseInt(label.text, 10) - v) > 1) return;
      // The printed label is the published figure; the bar width only fills in when there is none
      row[legend.get(b.color)!] = label ? parseInt(label.text, 10) : Math.round(v);
    }
    // Question text: words left of the axis, nearest to this group's centre
    const q = words
      .filter((w) => w.x1 < axis!.x0 - 2 && Math.abs(w.cy - axis!.cy) > 4)
      .filter((w) => {
        const d = Math.abs(w.cy - centers[gi]);
        return centers.every((c, ci) => ci === gi || Math.abs(w.cy - c) >= d);
      })
      .filter((w) => Math.abs(w.cy - centers[gi]) < 25)
      .sort((a, b) => (Math.abs(a.cy - b.cy) > 3 ? a.cy - b.cy : a.x0 - b.x0))
      .map((w) => w.text)
      .join(" ");
    if (normalizeQ(q).length < 8) return;
    row.questionText = cleanQuestionText(q);
    out.push(row);
  });
  return out;
}

export function extractGenderBars(pdf: string | PdfPage[]): GenderBarRow[] {
  const pages = typeof pdf === "string" ? loadPdfGeometry(pdf) : pdf;
  return pages.flatMap((p) => genderOnPage(p.svg, p.html));
}

// ── Background questions ("Bakgrundsfrågor": birth year, child's / parent's gender) ──

export interface DemographicsGeo {
  birthYearDistribution: Record<string, number>;
  childGenderDistribution: Record<string, number>;
  parentGenderDistribution: Record<string, number>;
}

function demographicsOnPage(pageSvg: string, pageHtml: string): DemographicsGeo | null {
  const words = parseWords(pageHtml);
  const text = words.map((w) => w.text).join(" ");
  if (!/föddes/.test(text) || !/kön/.test(text)) return null;
  const rects = parseRects(pageSvg);
  // Y axes: columns of right-aligned "NN%" ticks (≥3), one per chart, left of its bars.
  // Fit value = k·y + m from the extreme ticks; the baseline is where value = 0.
  const ticks = words.filter((w) => /^\d{1,3}%$/.test(w.text));
  const columns: Word[][] = [];
  for (const t of [...ticks].sort((a, b) => a.x1 - b.x1)) {
    const col = columns.find((c) => Math.abs(c[0].x1 - t.x1) < 3);
    if (col) col.push(t);
    else columns.push([t]);
  }
  const A = columns
    .filter((c) => c.length >= 3)
    .map((c) => {
      c.sort((a, b) => a.cy - b.cy);
      const top = c[0], bot = c[c.length - 1];
      const vt = parseInt(top.text, 10), vb = parseInt(bot.text, 10);
      if (vt <= vb) return null;
      const k = (vt - vb) / (top.cy - bot.cy); // value per y unit (negative)
      return { x: Math.max(...c.map((w) => w.x1)), y0: bot.cy - vb / k, perY: -k };
    })
    .filter((a): a is { x: number; y0: number; perY: number } => !!a)
    .sort((a, b) => a.x - b.x);
  if (A.length < 2) return null;
  // Bars: coloured vertical rects standing on a chart's baseline
  const bars = rects.filter((r) => {
    if (/^(0\/0\/0|100\/100\/100)$/.test(r.color) || r.w < 5 || r.w > 40) return false;
    const ai = A.findIndex((a, i) => r.x > a.x && (i + 1 >= A.length || r.x < A[i + 1].x));
    return ai >= 0 && Math.abs(r.y + r.h - A[ai].y0) < 3;
  });
  if (bars.length === 0) return null;
  const chartOf = (x: number) => A.findIndex((a, i) => x > a.x && (i + 1 >= A.length || x < A[i + 1].x));
  const result: DemographicsGeo = { birthYearDistribution: {}, childGenderDistribution: {}, parentGenderDistribution: {} };
  const keys: (keyof DemographicsGeo)[] = ["birthYearDistribution", "childGenderDistribution", "parentGenderDistribution"];
  // Category labels under the baseline, each assigned to the nearest bar of its chart
  const below = words.filter((w) => {
    const ci = chartOf((w.x0 + w.x1) / 2);
    return ci >= 0 && w.cy > A[ci].y0 + 2 && w.cy < A[ci].y0 + 40 && !/^\d{1,3}%$/.test(w.text);
  });
  // Phrases: adjacent words on one line; categories: phrases stacked with a shared centre
  const phrases: { x0: number; x1: number; cy: number; text: string }[] = [];
  for (const w of [...below].sort((a, b) => (Math.abs(a.cy - b.cy) > 2 ? a.cy - b.cy : a.x0 - b.x0))) {
    const last = phrases[phrases.length - 1];
    if (last && Math.abs(last.cy - w.cy) <= 2 && w.x0 - last.x1 < 4.5) { last.x1 = w.x1; last.text += " " + w.text; }
    else phrases.push({ x0: w.x0, x1: w.x1, cy: w.cy, text: w.text });
  }
  const cats: { cx: number; chart: number; text: string }[] = [];
  for (const ph of phrases) {
    const cx = (ph.x0 + ph.x1) / 2;
    const ci = chartOf(cx);
    const c = cats.find((k) => k.chart === ci && Math.abs(k.cx - cx) < 15);
    if (c) c.text += " " + ph.text;
    else cats.push({ cx, chart: ci, text: ph.text });
  }
  for (const c of cats) {
    const a = A[c.chart];
    const b = bars.find((r) => chartOf(r.x) === c.chart && Math.abs(r.x + r.w / 2 - c.cx) < Math.max(r.w, 12));
    let value = 0;
    if (b) {
      const fromHeight = b.h * a.perY;
      const label = words.find((w) => /^\d{1,3}%$/.test(w.text) && Math.abs((w.x0 + w.x1) / 2 - (b.x + b.w / 2)) < b.w && w.cy < b.y && b.y - w.cy < 14);
      if (label && Math.abs(parseInt(label.text, 10) - fromHeight) > 1.5) return null; // geometry disagrees
      value = label ? parseInt(label.text, 10) : Math.round(fromHeight);
    }
    if (c.chart < keys.length) result[keys[c.chart]][c.text.trim()] = value;
  }
  return result;
}

export function extractDemographics(pdf: string | PdfPage[]): DemographicsGeo | null {
  const pages = typeof pdf === "string" ? loadPdfGeometry(pdf) : pdf;
  for (const p of pages) {
    const d = demographicsOnPage(p.svg, p.html);
    if (d && Object.keys(d.birthYearDistribution).length + Object.keys(d.childGenderDistribution).length > 0) return d;
  }
  return null;
}

export interface DistributionRow {
  questionText: string;
  pctStronglyAgree: number | null;
  pctAgree: number | null;
  pctNeither: number | null;
  pctDisagree: number | null;
  pctStronglyDisagree: number | null;
  pctDontKnow: number | null;
}

/**
 * One distribution per question of the report (`knownQuestions`, the means
 * table's wording): the verified bar geometry where a bar matches, else the
 * text-parsed row. Text rows for questions without a mean are passed through.
 */
export function mergeDistributions(
  textRows: DistributionRow[],
  bars: BarRow[],
  knownQuestions: string[],
): { rows: DistributionRow[]; fromGeometry: number } {
  const toRow = (q: string, b: BarRow): DistributionRow => {
    const v = (x: number) => (x > 0 ? x : null);
    return {
      questionText: q,
      pctStronglyAgree: v(b.pcts.stronglyAgree),
      pctAgree: v(b.pcts.agree),
      pctNeither: v(b.pcts.neither),
      pctDisagree: v(b.pcts.disagree),
      pctStronglyDisagree: v(b.pcts.stronglyDisagree),
      pctDontKnow: v(b.pcts.dontKnow),
    };
  };
  // Every row is filed under the report's own wording of the question (the
  // means table's), so a chart that prints the question in full — or a text
  // row read from another chart — can't add a second, differently worded row.
  const findFor = <T,>(q: string, items: T[], text: (t: T) => string, used: Set<T>) =>
    items.find((x) => !used.has(x) && normalizeQ(text(x)) === normalizeQ(q)) ??
    items.find((x) => !used.has(x) && sameQuestion(text(x), q));
  const usedBars = new Set<BarRow>();
  const usedText = new Set<DistributionRow>();
  const rows: DistributionRow[] = [];
  let fromGeometry = 0;
  // 1. Geometry (checked against every printed label) for each known question.
  //    Exact wordings first, so a loose prefix match can't take another question's bar.
  const pending: string[] = [];
  for (const q of knownQuestions) {
    const b = bars.find((x) => !usedBars.has(x) && normalizeQ(x.questionText) === normalizeQ(q));
    if (b) { usedBars.add(b); rows.push(toRow(q, b)); fromGeometry++; } else pending.push(q);
  }
  const noBar: string[] = [];
  for (const q of pending) {
    const b = findFor(q, bars, (x) => x.questionText, usedBars);
    if (b) { usedBars.add(b); rows.push(toRow(q, b)); fromGeometry++; } else noBar.push(q);
  }
  // 2. Text-parsed rows only for questions the geometry didn't cover
  for (const q of noBar) {
    const t = findFor(q, textRows, (x) => x.questionText, usedText);
    if (t) { usedText.add(t); rows.push({ ...t, questionText: q }); }
  }
  // 3. Text rows for questions without a mean (kept under their own wording)
  for (const t of textRows) {
    if (!knownQuestions.some((q) => sameQuestion(q, t.questionText))) rows.push(t);
  }
  // 4. Verified bars no question claimed (the means-table wording can be garbled
  //    and only remapped later, see migration 011): keep them under their own wording
  for (const b of bars) {
    if (usedBars.has(b) || rows.some((r) => sameQuestion(r.questionText, b.questionText))) continue;
    rows.push(toRow(b.questionText, b));
    fromGeometry++;
  }
  return { rows, fromGeometry };
}

export interface GenderRow {
  questionText: string;
  pctTotal: number | null;
  pctFlicka: number | null;
  pctPojke: number | null;
}

/**
 * One gender split per question of the report, under the report's own wording.
 * Where the report has bar geometry or distributions (2019+) only verified bars
 * are used (small units show only the total bar): the text parser merges
 * neighbouring questions, takes numbers from other charts and copies the total
 * into girls/boys when the city suppressed them. Older reports keep their text
 * rows. Since 2026 the chart has no total bar; the total is then the question's
 * positive share (Instämmer + Instämmer helt), which is what the chart prints.
 */
export function mergeGenderSplits(
  textRows: GenderRow[],
  geo: GenderBarRow[],
  knownQuestions: string[],
  distributions: DistributionRow[],
): GenderRow[] {
  const own = (t: string) =>
    knownQuestions.find((k) => normalizeQ(k) === normalizeQ(t)) ?? knownQuestions.find((k) => sameQuestion(k, t));
  const out = new Map<string, GenderRow>();
  if (geo.length === 0 && distributions.length === 0) {
    for (const t of textRows) {
      const q = own(t.questionText) ?? t.questionText;
      if (!out.has(q)) out.set(q, { ...t, questionText: q });
    }
    return [...out.values()];
  }
  const positive = (d: DistributionRow | undefined) =>
    d && (d.pctStronglyAgree !== null || d.pctAgree !== null) ? (d.pctStronglyAgree ?? 0) + (d.pctAgree ?? 0) : null;
  for (const g of geo) {
    let q = own(g.questionText);
    if (!q) {
      // The chart words the question differently (drops a leading "Jag upplever
      // att"), or the means table garbled it (remapped later, migration 011; its
      // distribution is then kept under the chart's wording): take the bar when
      // its total is the matching distribution's positive share
      // (the chart may also drop a leading "Jag upplever att")
      const core = (t: string) => normalizeQ(t).replace(/^jagupplever(att)?/, "");
      const inside = (a: string, b: string) => { const x = core(a), y = core(b); return Math.min(x.length, y.length) >= 25 && (x.startsWith(y) || y.startsWith(x)); };
      const d = distributions.find((x) => inside(x.questionText, g.questionText));
      const pos = positive(d);
      if (!d || pos === null || g.total === null || Math.abs(pos - g.total) > 1.01) continue;
      q = d.questionText;
    }
    if (out.has(q)) continue;
    let total = g.total;
    if (total === null) {
      const pos = positive(distributions.find((x) => x.questionText === q));
      if (pos !== null) total = Math.round(pos);
    }
    if (total === null && g.flicka === null && g.pojke === null) continue;
    out.set(q, { questionText: q, pctTotal: total, pctFlicka: g.flicka, pctPojke: g.pojke });
  }
  return [...out.values()];
}
