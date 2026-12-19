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

export function barsOnPage(pageSvg: string, pageHtml: string): BarRow[] {
  const rects = parseRects(pageSvg);
  const words = parseWords(pageHtml);
  const legend = legendMap(rects, words);
  if (!legend) return [];

  const segs = rects.filter((r) => legend.has(r.color) && r.h >= 4 && r.h <= 60 && !(r.w < 9 && Math.abs(r.w - r.h) < 1));
  const rows: { cy: number; segs: Rect[] }[] = [];
  for (const r of [...segs].sort((a, b) => a.cy - b.cy)) {
    const last = rows[rows.length - 1];
    if (last && Math.abs(last.cy - r.cy) < 2) last.segs.push(r);
    else rows.push({ cy: r.cy, segs: [r] });
  }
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
    for (const l of labels) {
      const cx = (l.x0 + l.x1) / 2;
      const seg = row.segs.find((s) => cx >= s.x - 0.5 && cx <= s.x + s.w + 0.5);
      if (!seg) return;
      const v = parseInt(l.text, 10);
      if (Math.abs(pcts[legend.get(seg.color)!] - v) > 1) return; // disagreement → don't trust this row
      checked++;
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

/** Extract all geometry-verified response distribution rows from a PDF. */
export function extractResponseBars(pdfPath: string): BarRow[] {
  const dir = mkdtempSync(join(tmpdir(), "bars-"));
  try {
    const svgPath = join(dir, "doc.svg");
    execFileSync("pdftocairo", ["-svg", pdfPath, svgPath], { stdio: "ignore" });
    const svg = readFileSync(svgPath, "utf8");
    const html = execFileSync("pdftotext", ["-bbox", pdfPath, "-"], { encoding: "utf8", maxBuffer: 64 << 20 });
    const svgPages = svg.split(/<page\b[^>]*>/).slice(1);
    const htmlPages = html.split(/<page\b[^>]*>/).slice(1);
    const out: BarRow[] = [];
    for (let i = 0; i < Math.min(svgPages.length, htmlPages.length); i++) out.push(...barsOnPage(svgPages[i], htmlPages[i]));
    return out;
  } catch {
    return [];
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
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
 * Merge geometry rows into text-parsed distributions. Geometry wins whenever a
 * verified bar matches a question; bars for questions the text parser missed are
 * added using the canonical question text from `knownQuestions` (the means table).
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
  const used = new Set<BarRow>();
  let fromGeometry = 0;
  const rows = textRows.map((r) => {
    const b = bars.find((x) => !used.has(x) && sameQuestion(x.questionText, r.questionText));
    if (!b) return r;
    used.add(b);
    fromGeometry++;
    return toRow(r.questionText, b);
  });
  for (const q of knownQuestions) {
    if (rows.some((r) => r.questionText === q)) continue;
    const b = bars.find((x) => !used.has(x) && sameQuestion(x.questionText, q));
    if (!b) continue;
    used.add(b);
    fromGeometry++;
    rows.push(toRow(q, b));
  }
  return { rows, fromGeometry };
}
