/**
 * Validate the published JSON in frontend/public/data against independent
 * invariants (not by re-running the parser).
 *
 * Run: npx tsx src/validate-export.ts [--pdf-sample=N] [--json=out.json]
 *
 * Checks
 *  A integrity     index ↔ detail files ↔ related/unit report ids
 *  B ranges        means within scale, percentages 0–100, response rate arithmetic
 *  C consistency   GR / Göteborg identical across all reports for a year+question,
 *                  district identical within an area
 *  D distribution  mean recomputed from the answer distribution ≈ reported mean
 *  E history       history[Y] in a report = the same school's own Y report
 *  F index         index avgMean / respondents agree with the detail file
 *  K reach         every exported report with data is linked from the index
 *  G geography     coordinates inside Göteborg, far-from-area outliers, shared coords
 *  H names         suspicious school / unit / question texts
 *  I coverage      schools per year, gaps, reports without means
 *  L gender       one split per question; total = the positive share of the distribution
 *  J pdf sample    exported means found on one pdftotext line (2015+); respondents
 *                  and response rate as stated in the report
 */
import "dotenv/config";
import { readFileSync, existsSync, writeFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA = join(__dirname, "../../frontend/public/data");
const args = process.argv.slice(2);
const PDF_SAMPLE = Number(args.find((a) => a.startsWith("--pdf-sample="))?.split("=")[1] ?? 0);
const JSON_OUT = args.find((a) => a.startsWith("--json="))?.split("=")[1];

// ── Types (subset of frontend/src/data/client.ts) ──
interface Unit { reportId: number | null; name: string; avgMean: number | null; respondents: number | null; responseRate: number | null }
interface School {
  id: number; areaId: number; year: number; name: string; areaName: string; reportId: number | null;
  avgMean: number | null; avgNormalized: number | null; respondents: number | null; responseRate: number | null;
  lat: number | null; lng: number | null; units?: Unit[];
}
interface Index { years: { year: number }[]; areas: { id: number; year: number; name: string; slug: string }[]; schools: School[] }
interface Mean { question: string; area: string; gr: number | null; goteborg: number | null; district: number | null; school: number | null; history: Record<string, number | null> }
interface Resp { question: string; stronglyAgree: number | null; agree: number | null; neither: number | null; disagree: number | null; stronglyDisagree: number | null; dontKnow: number | null }
interface Detail {
  id: number; schoolId: number; schoolName: string; areaName: string; comparisonName?: string | null; year: number; reportType: string; unitName: string | null; pdfUrl: string;
  scale?: string | { min: number; max: number };
  metadata: {
    responseRate: number | null; respondents: number | null; totalInvited: number | null;
    birthYearDistribution?: Record<string, number> | null; childGenderDistribution?: Record<string, number> | null; parentGenderDistribution?: Record<string, number> | null;
  } | null;
  means: Mean[]; responses: Resp[]; genderSplit: { question: string; total: number | null; flicka: number | null; pojke: number | null }[];
  importantQuestions: { question: string; rank: number; pct: number | null }[];
  unitMeans: { unit: string; area: string; mean: number | null }[];
  relatedReports?: { reportId: number }[];
}

// ── Findings ──
type Sev = "error" | "warn" | "info";
interface Finding { check: string; sev: Sev; msg: string; year?: number; reportId?: number; school?: string }
const findings: Finding[] = [];
const add = (f: Finding) => findings.push(f);
const stats: Record<string, number | string> = {};

const index: Index = JSON.parse(readFileSync(join(DATA, "index.json"), "utf8"));
const detailCache = new Map<number, Detail | null>();
function detail(id: number): Detail | null {
  if (!detailCache.has(id)) {
    const p = join(DATA, "detail", `${id}.json`);
    detailCache.set(id, existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : null);
  }
  return detailCache.get(id)!;
}
const isNki = (q: string) => /^NKI\b/.test(q);
/** Exported scale is a string like "1-5" (older exports may use {min,max}). */
function scaleOf(d: Detail): { min: number; max: number } {
  if (typeof d.scale === "string") {
    const m = d.scale.match(/(\d+)\s*[-–]\s*(\d+)/);
    if (m) return { min: Number(m[1]), max: Number(m[2]) };
  } else if (d.scale) return d.scale;
  return { min: 1, max: 5 };
}
const near = (a: number, b: number, tol: number) => Math.abs(a - b) <= tol;
const label = (s: School) => `${s.name} (${s.year})`;

// Load every report referenced by the index (schools + units)
const reportIds = new Set<number>();
for (const s of index.schools) {
  if (s.reportId) reportIds.add(s.reportId);
  for (const u of s.units ?? []) if (u.reportId) reportIds.add(u.reportId);
}
stats.indexSchools = index.schools.length;
stats.reports = reportIds.size;

// ── A. Integrity ──
{
  const seen = new Map<string, School>();
  for (const s of index.schools) {
    const key = `${s.id}-${s.year}`;
    if (seen.has(key)) add({ check: "A", sev: "error", msg: `school id ${s.id} appears twice in ${s.year}`, year: s.year, school: s.name });
    seen.set(key, s);
    if (!index.areas.some((a) => a.id === s.areaId)) add({ check: "A", sev: "error", msg: `areaId ${s.areaId} missing from index.areas`, year: s.year, school: s.name });
    if (!s.reportId) { add({ check: "A", sev: "warn", msg: "school has no reportId", year: s.year, school: s.name }); continue; }
    const d = detail(s.reportId);
    if (!d) { add({ check: "A", sev: "error", msg: `detail/${s.reportId}.json missing`, year: s.year, school: s.name }); continue; }
    if (d.schoolId !== s.id) add({ check: "A", sev: "error", msg: `detail.schoolId ${d.schoolId} ≠ index id ${s.id}`, year: s.year, reportId: s.reportId, school: s.name });
    if (d.year !== s.year) add({ check: "A", sev: "error", msg: `detail.year ${d.year} ≠ ${s.year}`, reportId: s.reportId, school: s.name });
    if (d.reportType === "unit") {
      // 2007–09 Excel tables store every school as a unit row named after itself (pdf_url has #T…)
      const excelRow = /#T\d/.test(d.pdfUrl);
      const truncated = !excelRow && d.unitName && d.unitName.length >= 20 && s.name.toLowerCase().startsWith(d.unitName.toLowerCase().slice(0, 20));
      add({ check: "A", sev: truncated ? "error" : "info", msg: truncated ? `school's own report typed as unit "${d.unitName}"` : `school has only unit reports; shown: "${d.unitName}"`, year: s.year, reportId: s.reportId, school: s.name });
    }
    for (const u of s.units ?? []) {
      if (u.reportId && !detail(u.reportId)) add({ check: "A", sev: "error", msg: `unit report ${u.reportId} (${u.name}) missing`, year: s.year, school: s.name });
    }
    for (const r of d.relatedReports ?? []) {
      if (!detail(r.reportId)) add({ check: "A", sev: "error", msg: `related report ${r.reportId} missing`, year: s.year, reportId: s.reportId, school: s.name });
    }
  }
}

// Collect all loaded reports
const reports: Detail[] = [...reportIds].map((id) => detail(id)).filter((d): d is Detail => !!d);

// ── B. Ranges ──
{
  for (const d of reports) {
    const { min, max } = scaleOf(d);
    for (const m of d.means) {
      if (isNki(m.question)) continue;
      for (const [k, v] of Object.entries({ school: m.school, gr: m.gr, goteborg: m.goteborg, district: m.district, ...Object.fromEntries(Object.entries(m.history ?? {}).map(([y, h]) => [`history ${y}`, h])) })) {
        if (v == null) continue;
        if (v < min - 1e-9 || v > max + 1e-9) add({ check: "B", sev: "error", msg: `${k}=${v} outside scale ${min}–${max}: "${m.question.slice(0, 60)}"`, year: d.year, reportId: d.id, school: d.schoolName });
      }
    }
    const md = d.metadata;
    if (md) {
      if (md.responseRate != null && (md.responseRate < 0 || md.responseRate > 100)) add({ check: "B", sev: "error", msg: `responseRate ${md.responseRate}`, year: d.year, reportId: d.id, school: d.schoolName });
      if (md.respondents != null && md.totalInvited != null) {
        if (md.respondents > md.totalInvited) add({ check: "B", sev: "error", msg: `respondents ${md.respondents} > invited ${md.totalInvited}`, year: d.year, reportId: d.id, school: d.schoolName });
        else if (md.responseRate != null && md.totalInvited > 0 && !near((md.respondents / md.totalInvited) * 100, md.responseRate, 1.5))
          add({ check: "B", sev: "warn", msg: `rate ${md.responseRate}% ≠ ${md.respondents}/${md.totalInvited} = ${((md.respondents / md.totalInvited) * 100).toFixed(1)}%`, year: d.year, reportId: d.id, school: d.schoolName });
      }
    }
    for (const r of d.responses) {
      const vals = [r.stronglyAgree, r.agree, r.neither, r.disagree, r.stronglyDisagree, r.dontKnow].filter((v): v is number => v != null);
      if (vals.some((v) => v < 0 || v > 100)) add({ check: "B", sev: "error", msg: `response pct out of range: "${r.question.slice(0, 60)}"`, year: d.year, reportId: d.id, school: d.schoolName });
      const sum = vals.reduce((a, b) => a + b, 0);
      if (vals.length && (sum < 85 || sum > 104)) add({ check: "B", sev: "warn", msg: `response pcts sum to ${sum}: "${r.question.slice(0, 60)}"`, year: d.year, reportId: d.id, school: d.schoolName });
    }
    for (const [name, dist] of Object.entries({ födelseår: md?.birthYearDistribution, barnetsKön: md?.childGenderDistribution, svarandensKön: md?.parentGenderDistribution })) {
      if (!dist || Object.keys(dist).length === 0) continue;
      const sum = Object.values(dist).reduce((a, b) => a + b, 0);
      if (sum < 95 || sum > 105) add({ check: "B", sev: "warn", msg: `${name} sums to ${sum}: ${JSON.stringify(dist)}`, year: d.year, reportId: d.id, school: d.schoolName });
    }
    for (const g of d.genderSplit) for (const v of [g.total, g.flicka, g.pojke]) if (v != null && (v < 0 || v > 100)) add({ check: "B", sev: "error", msg: `gender pct ${v}: "${g.question.slice(0, 60)}"`, year: d.year, reportId: d.id, school: d.schoolName });
    const ranks = d.importantQuestions.map((q) => q.rank);
    if (new Set(ranks).size !== ranks.length) add({ check: "B", sev: "warn", msg: `duplicate ranks in important questions`, year: d.year, reportId: d.id, school: d.schoolName });
    for (const u of d.unitMeans) if (u.mean != null && (u.mean < min || u.mean > max)) add({ check: "B", sev: "error", msg: `unit mean ${u.mean} outside scale (${u.unit}/${u.area})`, year: d.year, reportId: d.id, school: d.schoolName });
  }
}

// ── C. Cross-report consistency of reference columns ──
{
  const byKey = (fn: (d: Detail, m: Mean) => [string, number | null]) => {
    const map = new Map<string, Map<number, number[]>>();
    for (const d of reports) for (const m of d.means) {
      if (isNki(m.question)) continue;
      const [k, v] = fn(d, m);
      if (v == null) continue;
      if (!map.has(k)) map.set(k, new Map());
      const vm = map.get(k)!;
      if (!vm.has(v)) vm.set(v, []);
      vm.get(v)!.push(d.id);
    }
    return map;
  };
  const report = (name: string, map: Map<string, Map<number, number[]>>) => {
    let groups = 0, inconsistent = 0, outlierReports = 0;
    const byGroup: Record<string, number> = {};
    for (const [k, vm] of map) {
      groups++;
      if (vm.size <= 1) continue;
      const sorted = [...vm.entries()].sort((a, b) => b[1].length - a[1].length);
      const [mode, modeIds] = sorted[0];
      // 2019+ values have two decimals, older ones one: allow last-digit rounding
      const tol = Number(k.slice(0, 4)) < 2019 ? 0.11 : 0.011;
      const others = sorted.slice(1).filter(([v]) => Math.abs(v - mode) > tol);
      if (others.length === 0) continue;
      const n = others.reduce((a, [, ids]) => a + ids.length, 0);
      inconsistent++;
      outlierReports += n;
      const grp = k.split("|").slice(0, name === "district" ? 2 : 1).join(" ");
      byGroup[grp] = (byGroup[grp] ?? 0) + 1;
      if (inconsistent <= 25) {
        const ex = others.slice(0, 3).map(([v, ids]) => `${v}×${ids.length} (e.g. #${ids[0]})`).join(", ");
        add({ check: "C", sev: "warn", msg: `${name} not constant for ${k.slice(0, 90)}: mode ${mode}×${modeIds.length}; others ${ex}` });
      }
    }
    stats[`C.${name}.groups`] = groups;
    stats[`C.${name}.inconsistentGroups`] = inconsistent;
    stats[`C.${name}.outlierValues`] = outlierReports;
    stats[`C.${name}.byGroup`] = JSON.stringify(byGroup);
  };
  report("GR", byKey((d, m) => [`${d.year}|${m.question}`, m.gr]));
  report("Göteborg", byKey((d, m) => [`${d.year}|${m.question}`, m.goteborg]));
  report("district", byKey((d, m) => [`${d.year}|${d.comparisonName ?? d.areaName}|${m.question}`, m.district]));
}

// ── D. Mean recomputed from distribution (2019+ 5-point scale) ──
{
  let checked = 0, bad = 0;
  const diffs: number[] = [];
  const dBad: Record<string, number> = {};
  // Match by question, tolerating a truncated wording: a distribution filed
  // under a different wording than its mean must still be checked (and counted)
  const nq = (s: string) => s.toLowerCase().replace(/[^a-zåäöé0-9]/g, "");
  const sameQ = (a: string, b: string) => { const x = nq(a), y = nq(b); return x === y || (Math.min(x.length, y.length) >= 25 && (x.startsWith(y) || y.startsWith(x))); };
  let unmatched = 0, duplicated = 0;
  for (const d of reports) {
    if (d.year < 2019 || scaleOf(d).max !== 5) continue;
    const means = new Map(d.means.map((m) => [m.question, m.school]));
    const seen = new Set<string>();
    for (const r of d.responses) {
      const exactKey = means.has(r.question) ? r.question : d.means.find((m) => sameQ(m.question, r.question))?.question;
      if (exactKey === undefined) {
        unmatched++;
        if (unmatched <= 20) add({ check: "D", sev: "warn", msg: `distribution without a mean question in the report: "${r.question.slice(0, 60)}"`, year: d.year, reportId: d.id, school: d.schoolName });
        continue;
      }
      if (seen.has(exactKey)) {
        duplicated++;
        if (duplicated <= 20) add({ check: "D", sev: "error", msg: `second distribution for one question: "${r.question.slice(0, 60)}"`, year: d.year, reportId: d.id, school: d.schoolName });
      }
      seen.add(exactKey);
      const mean = means.get(exactKey);
      if (mean == null) continue;
      const w = [r.stronglyDisagree, r.disagree, r.neither, r.agree, r.stronglyAgree].map((v) => v ?? 0);
      const tot = w.reduce((a, b) => a + b, 0);
      if (tot < 50) continue;
      const calc = w.reduce((a, v, i) => a + v * (i + 1), 0) / tot;
      checked++;
      const diff = Math.abs(calc - mean);
      diffs.push(diff);
      if (diff > 0.2) {
        bad++;
        dBad[`${d.year} ${d.reportType}`] = (dBad[`${d.year} ${d.reportType}`] ?? 0) + 1;
        if (bad <= 40) add({ check: "D", sev: "warn", msg: `mean ${mean} vs ${calc.toFixed(2)} from distribution: "${r.question.slice(0, 60)}"`, year: d.year, reportId: d.id, school: d.schoolName });
      }
    }
  }
  diffs.sort((a, b) => a - b);
  stats["D.checked"] = checked;
  stats["D.noMeanQuestion"] = unmatched;
  stats["D.duplicateQuestion"] = duplicated;
  stats["D.diff>0.2"] = bad;
  stats["D.byYear"] = JSON.stringify(dBad);
  stats["D.medianDiff"] = diffs.length ? diffs[Math.floor(diffs.length / 2)].toFixed(3) : "-";
  stats["D.p95Diff"] = diffs.length ? diffs[Math.floor(diffs.length * 0.95)].toFixed(3) : "-";
}

// ── L. Gender splits: one row per question; the total is the question's positive share ──
{
  const nq = (s: string) => s.toLowerCase().replace(/[^a-zåäöé0-9]/g, "");
  let checked = 0, totalOff = 0, dup = 0;
  for (const d of reports) {
    if (d.year < 2019) continue;
    const seen = new Set<string>();
    const resp = new Map(d.responses.map((r) => [nq(r.question), r]));
    for (const g of d.genderSplit) {
      const k = nq(g.question);
      if ([...seen].some((x) => x === k || (Math.min(x.length, k.length) >= 25 && (x.startsWith(k) || k.startsWith(x))))) {
        dup++;
        if (dup <= 20) add({ check: "L", sev: "error", msg: `second gender split for one question: "${g.question.slice(0, 60)}"`, year: d.year, reportId: d.id, school: d.schoolName });
      }
      seen.add(k);
      const r = resp.get(k);
      if (g.total == null || !r) continue;
      checked++;
      const pos = (r.stronglyAgree ?? 0) + (r.agree ?? 0);
      if (Math.abs(pos - g.total) > 1.01) {
        totalOff++;
        if (totalOff <= 20) add({ check: "L", sev: "warn", msg: `gender total ${g.total} vs positive share ${pos.toFixed(1)}: "${g.question.slice(0, 60)}"`, year: d.year, reportId: d.id, school: d.schoolName });
      }
    }
  }
  stats["L.totalsChecked"] = checked;
  stats["L.totalNotPositiveShare"] = totalOff;
  stats["L.duplicateQuestion"] = dup;
}

// ── E. History vs the school's own earlier report ──
{
  const eBad: Record<string, number> = {};
  const own = new Map<string, number>(); // schoolId|year|question → school mean (school reports)
  for (const s of index.schools) {
    const d = s.reportId ? detail(s.reportId) : null;
    if (!d || d.reportType === "unit") continue;
    for (const m of d.means) if (m.school != null) own.set(`${s.id}|${s.year}|${m.question}`, m.school);
  }
  let checked = 0, bad = 0;
  for (const s of index.schools) {
    const d = s.reportId ? detail(s.reportId) : null;
    if (!d || d.reportType === "unit") continue;
    for (const m of d.means) for (const [y, hv] of Object.entries(m.history ?? {})) {
      if (hv == null) continue;
      const o = own.get(`${s.id}|${y}|${m.question}`);
      if (o == null) continue;
      checked++;
      // 2025+ reports are weighted ("uppskalning") and recompute earlier years on
      // that basis, so small shifts against the original unweighted report are expected.
      const tol = s.year >= 2025 && Number(y) < 2025 ? 0.08 : 0.011;
      if (!near(o, hv, tol)) {
        bad++;
        eBad[`${s.year}←${y}`] = (eBad[`${s.year}←${y}`] ?? 0) + 1;
        if (bad <= 40) add({ check: "E", sev: "warn", msg: `history ${y}=${hv} but ${y} report says ${o}: "${m.question.slice(0, 50)}"`, year: s.year, reportId: d.id, school: s.name });
      }
    }
  }
  stats["E.checked"] = checked;
  stats["E.mismatch"] = bad;
  stats["E.byYear"] = JSON.stringify(eBad);
}

// ── F. Index summary vs detail ──
{
  let bad = 0;
  for (const s of index.schools) {
    const d = s.reportId ? detail(s.reportId) : null;
    if (!d) continue;
    const vals = d.means.filter((m) => !isNki(m.question) && m.school != null).map((m) => m.school!);
    const avg = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
    if (avg != null && s.avgMean != null && !near(avg, s.avgMean, 0.011)) { bad++; add({ check: "F", sev: "error", msg: `index avgMean ${s.avgMean} ≠ detail ${avg.toFixed(2)}`, year: s.year, reportId: d.id, school: s.name }); }
    if (d.metadata && s.respondents !== d.metadata.respondents) { bad++; add({ check: "F", sev: "warn", msg: `index respondents ${s.respondents} ≠ detail ${d.metadata.respondents}`, year: s.year, reportId: d.id, school: s.name }); }
    for (const u of s.units ?? []) {
      const ud = u.reportId ? detail(u.reportId) : null;
      if (!ud) continue;
      const uv = ud.means.filter((m) => !isNki(m.question) && m.school != null).map((m) => m.school!);
      const ua = uv.length ? uv.reduce((a, b) => a + b, 0) / uv.length : null;
      if (ua != null && u.avgMean != null && !near(ua, u.avgMean, 0.011)) { bad++; add({ check: "F", sev: "error", msg: `unit ${u.name} avgMean ${u.avgMean} ≠ detail ${ua.toFixed(2)}`, year: s.year, school: s.name }); }
      if (u.avgMean != null && s.avgMean != null && u.avgMean === s.avgMean && (s.units?.length ?? 0) > 1 && s.units!.every((x) => x.avgMean === s.avgMean)) {
        // Averages can coincide after rounding; only flag when every question matches the school's value
        const schoolQ = new Map(d.means.filter((m) => m.school != null).map((m) => [m.question, m.school!]));
        const sameAll = (s.units ?? []).every((x) => {
          const xd = x.reportId ? detail(x.reportId) : null;
          return !!xd && xd.means.every((m) => m.school == null || schoolQ.get(m.question) === m.school);
        });
        if (sameAll) { bad++; add({ check: "F", sev: "error", msg: `all units share the school's means (unit column not parsed?)`, year: s.year, school: s.name }); }
        break;
      }
    }
  }
  stats["F.issues"] = bad;
}

// ── G. Geography ──
{
  const inBox = (s: School) => s.lat! > 57.55 && s.lat! < 57.87 && s.lng! > 11.55 && s.lng! < 12.3;
  const withCoords = index.schools.filter((s) => s.lat != null && s.lng != null);
  const missing = index.schools.filter((s) => s.lat == null || s.lng == null);
  stats["G.missingCoords"] = missing.length;
  stats["G.missingCoords.latestYear"] = missing.filter((s) => s.year === Math.max(...index.schools.map((x) => x.year))).length;
  const seenOut = new Set<number>();
  for (const s of withCoords) if (!inBox(s) && !seenOut.has(s.id)) { seenOut.add(s.id); add({ check: "G", sev: "error", msg: `coords ${s.lat},${s.lng} outside Göteborg`, year: s.year, school: s.name }); }
  // Far from the area's median position (2020+ areas are geographic)
  const byArea = new Map<number, School[]>();
  for (const s of withCoords) if (s.year >= 2020) { if (!byArea.has(s.areaId)) byArea.set(s.areaId, []); byArea.get(s.areaId)!.push(s); }
  const km = (a: [number, number], b: [number, number]) => {
    const R = 6371, dLat = ((b[0] - a[0]) * Math.PI) / 180, dLng = ((b[1] - a[1]) * Math.PI) / 180;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos((a[0] * Math.PI) / 180) * Math.cos((b[0] * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  };
  const flagged = new Set<number>();
  for (const [areaId, list] of byArea) {
    const area = index.areas.find((a) => a.id === areaId);
    if (!area || /fristående|pedagogisk|familjedaghem/i.test(area.name) || list.length < 8) continue;
    const med = (xs: number[]) => xs.sort((a, b) => a - b)[Math.floor(xs.length / 2)];
    const c: [number, number] = [med(list.map((s) => s.lat!)), med(list.map((s) => s.lng!))];
    for (const s of list) {
      const dist = km(c, [s.lat!, s.lng!]);
      if (dist > 9 && !flagged.has(s.id)) { flagged.add(s.id); add({ check: "G", sev: "warn", msg: `${dist.toFixed(1)} km from the median of its area "${area.name}"`, year: s.year, school: s.name }); }
    }
  }
  // Different schools sharing exact coordinates in the same year
  const byCoord = new Map<string, School[]>();
  for (const s of withCoords) { const k = `${s.year}|${s.lat!.toFixed(5)},${s.lng!.toFixed(5)}`; if (!byCoord.has(k)) byCoord.set(k, []); byCoord.get(k)!.push(s); }
  let shared = 0;
  for (const [k, list] of byCoord) if (list.length > 1) { shared++; if (shared <= 30) add({ check: "G", sev: "info", msg: `${list.length} schools share coordinates ${k}: ${list.map((s) => s.name).join(" | ")}` }); }
  stats["G.sharedCoordGroups"] = shared;
}

// ── H. Names ──
{
  for (const s of index.schools) {
    if (/\.(pdf|xlsx?)$/i.test(s.name) || /\btotalt?\b|\(total\)/i.test(s.name) || s.name.length < 3) add({ check: "H", sev: "warn", msg: `suspicious school name`, year: s.year, school: s.name });
    for (const u of s.units ?? []) if (/\.(pdf|xlsx?)$/i.test(u.name) || (u.name === u.name.toUpperCase() && /[A-ZÅÄÖ]{4,}/.test(u.name))) add({ check: "H", sev: "warn", msg: `unit name "${u.name}" not cleaned`, year: s.year, school: s.name });
  }
  const sameName = new Map<string, Set<number>>();
  for (const s of index.schools) { const k = `${s.year}|${s.name.toLowerCase()}`; if (!sameName.has(k)) sameName.set(k, new Set()); sameName.get(k)!.add(s.id); }
  for (const [k, ids] of sameName) if (ids.size > 1) add({ check: "H", sev: "warn", msg: `different school ids share a name in one year: ${k} → ${[...ids].join(", ")}` });
  // Question texts that look like parse debris
  const qCount = new Map<string, { n: number; years: Set<number> }>();
  for (const d of reports) for (const m of d.means) { const e = qCount.get(m.question) ?? { n: 0, years: new Set() }; e.n++; e.years.add(d.year); qCount.set(m.question, e); }
  const perYear = new Map<number, number>();
  for (const d of reports) perYear.set(d.year, (perYear.get(d.year) ?? 0) + 1);
  let rare = 0;
  for (const [q, e] of qCount) {
    const yearReports = Math.max(...[...e.years].map((y) => perYear.get(y) ?? 0));
    const debris = /…|\.\.\.|\bTotal\b|Observera|Svarsfrekvens|\d{2,}\s*%/.test(q) || q.length < 12 || q.length > 260;
    if (debris || (e.n <= 3 && yearReports > 100)) { rare++; if (rare <= 40) add({ check: "H", sev: debris ? "warn" : "info", msg: `question in ${e.n} report(s): "${q.slice(0, 100)}"` }); }
  }
  stats["H.rareOrDebrisQuestions"] = rare;
  stats["H.distinctQuestions"] = qCount.size;
}

// ── I. Coverage ──
{
  const years = [...new Set(index.schools.map((s) => s.year))].sort();
  const perYear: Record<number, { schools: number; withMeans: number; units: number }> = {};
  for (const y of years) {
    const list = index.schools.filter((s) => s.year === y);
    perYear[y] = { schools: list.length, withMeans: list.filter((s) => s.avgMean != null).length, units: list.reduce((a, s) => a + (s.units?.length ?? 0), 0) };
  }
  stats["I.perYear"] = JSON.stringify(perYear);
  // Gaps: present in Y-1 and Y+1 but not in Y (consecutive survey years only)
  const has = new Set(index.schools.map((s) => `${s.id}|${s.year}`));
  const ids = new Set(index.schools.map((s) => s.id));
  let gaps = 0;
  for (let i = 1; i < years.length - 1; i++) {
    const [a, y, b] = [years[i - 1], years[i], years[i + 1]];
    if (y - a !== 1 || b - y !== 1) continue;
    for (const id of ids) if (has.has(`${id}|${a}`) && has.has(`${id}|${b}`) && !has.has(`${id}|${y}`)) {
      gaps++;
      if (gaps <= 30) add({ check: "I", sev: "info", msg: `missing in ${y} but present ${a} and ${b}: ${index.schools.find((s) => s.id === id)!.name}` });
    }
  }
  stats["I.gaps"] = gaps;
  const cov: Record<number, { reports: number; distRows: number; means: number; genderRows: number; demographics: number }> = {};
  for (const d of reports) {
    if (d.year < 2020) continue;
    const c = (cov[d.year] ??= { reports: 0, distRows: 0, means: 0, genderRows: 0, demographics: 0 });
    c.reports++; c.means += d.means.length; c.distRows += d.responses.length; c.genderRows += d.genderSplit.length;
    if (d.metadata?.birthYearDistribution && Object.keys(d.metadata.birthYearDistribution).length) c.demographics++;
  }
  stats["I.coverage2020+"] = JSON.stringify(Object.fromEntries(Object.entries(cov).map(([y, c]) => [y, `dist ${(c.distRows / c.means * 100).toFixed(0)}% gender ${(c.genderRows / c.means * 100).toFixed(0)}% demo ${(c.demographics / c.reports * 100).toFixed(0)}%`])));
  for (const d of reports) if (d.means.length === 0) add({ check: "I", sev: "warn", msg: "report has no means", year: d.year, reportId: d.id, school: d.schoolName });
}

// ── K. Reachability: every exported report with data is linked from the index ──
// (as a school entry, a listed unit, or a 2007–09 children's-survey report of a
// school that is listed) — catches reports silently dropped by the export.
{
  const schoolYears = new Set(index.schools.map((s) => `${s.id}-${s.year}`));
  const linked = new Set<number>();
  for (const s of index.schools) {
    if (s.reportId) linked.add(s.reportId);
    for (const u of s.units ?? []) if (u.reportId) linked.add(u.reportId);
  }
  let unreachable = 0;
  const byYear: Record<string, number> = {};
  for (const f of readdirSync(join(DATA, "detail"))) {
    const d = detail(parseInt(f, 10));
    if (!d || linked.has(d.id) || d.means.length === 0) continue;
    const barn = (d as unknown as { reportCategory?: string }).reportCategory === "barn";
    if (barn && schoolYears.has(`${d.schoolId}-${d.year}`)) continue;
    unreachable++;
    byYear[d.year] = (byYear[d.year] ?? 0) + 1;
    if (unreachable <= 15) add({ check: "K", sev: "error", msg: `report not reachable from the index (${d.reportType}${d.unitName ? ` "${d.unitName}"` : ""})`, year: d.year, reportId: d.id, school: d.schoolName });
  }
  stats["K.unreachable"] = unreachable;
  stats["K.byYear"] = JSON.stringify(byYear);
}

// ── J. PDF spot check (independent of the parser: raw pdftotext text) ──
// Means: every exported row's GR, Göteborg, district and own value must appear on
// one PDF line — in column order for 2020+ 5-point reports, in any order before.
// Metadata: respondents and response rate must be stated in the report's text.
async function pdfSpotCheck(n: number) {
  const { query } = await import("./db.js");
  const pool = (await import("./db.js")).default;
  const candidates = reports.filter((d) => d.year >= 2015 && (d.means.length > 0 || d.metadata?.respondents != null));
  const sample = candidates.sort(() => Math.random() - 0.5).slice(0, n);
  const paths = await query(`SELECT id, local_path FROM pdf_reports WHERE id = ANY($1)`, [sample.map((d) => d.id)]);
  const pathOf = new Map<number, string>(paths.rows.map((r) => [r.id as number, r.local_path as string]));
  let rows = 0, found = 0, reportsOk = 0, checkedReports = 0;
  let respChecked = 0, respOk = 0, rateChecked = 0, rateOk = 0;
  const pdftotext = (args: string[]) => execFileSync("pdftotext", args, { encoding: "utf8", maxBuffer: 64 << 20 });
  const variants = (v: number) => [v.toFixed(2), v.toFixed(1), String(v)];
  for (const d of sample) {
    const p = pathOf.get(d.id);
    if (!p || !existsSync(p) || !p.endsWith(".pdf")) continue;
    let text: string, raw: string;
    try { text = pdftotext(["-layout", p, "-"]); raw = pdftotext([p, "-"]); } catch { continue; }
    checkedReports++;
    const who = d.schoolName + (d.unitName ? ` / ${d.unitName}` : "");
    const ordered = d.year >= 2020 && scaleOf(d).max === 5;
    const numLines = text.split("\n").map((l) => (l.match(ordered ? /\d[.,]\d{2}\b/g : /\d[.,]\d{1,2}\b/g) ?? []).map((x) => x.replace(",", ".")));
    let rFound = 0, rRows = 0;
    const misses: string[] = [];
    for (const m of d.means) {
      if (isNki(m.question) || m.school == null || (ordered && (m.gr == null || m.goteborg == null))) continue;
      rRows++;
      const vals = [m.gr, m.goteborg, m.district, m.school].filter((v): v is number => v != null);
      let ok: boolean;
      if (ordered) {
        // 2024+: GR Göteborg district own … ; 2020–2023: own [history] district Göteborg GR
        const want = vals.map((v) => v.toFixed(2));
        const inOrder = (nums: string[], seq: string[]) => {
          let i = 0;
          for (const x of nums) if (x === seq[i]) { i++; if (i === seq.length) return true; }
          return false;
        };
        const rev = [...want].reverse();
        ok = numLines.some((nums) => inOrder(nums, want) || inOrder(nums, rev));
      } else {
        ok = numLines.some((nums) => vals.every((v) => variants(v).some((x) => nums.includes(x))));
      }
      if (ok) rFound++; else if (misses.length < 2) misses.push(`"${m.question.slice(0, 40)}" ${vals.join(" ")}`);
    }
    rows += rRows; found += rFound;
    if (rFound === rRows) reportsOk++;
    else add({ check: "J", sev: rFound / Math.max(rRows, 1) < 0.8 ? "error" : "warn", msg: `${rRows - rFound}/${rRows} rows not found in PDF text, e.g. ${misses.join("; ")}`, year: d.year, reportId: d.id, school: who });

    // Respondents / response rate as the report states them (two-column pages keep
    // the sentence together only in reading order, hence both texts)
    const flat = (text + " " + raw).replace(/\s+/g, " ");
    const md = d.metadata;
    if (md?.respondents != null) {
      const k = md.respondents;
      const said = new RegExp(`(n ?= ?${k}\\b|svar från ${k} vårdnadshavare|\\b${k} vårdnadshavare av)`, "i").test(flat);
      const blank = /svar från vårdnadshavare av möjliga/i.test(flat);
      if (!blank) {
        respChecked++;
        if (said) respOk++;
        else add({ check: "J", sev: "error", msg: `respondents ${k} not stated in the PDF`, year: d.year, reportId: d.id, school: who });
      }
    }
    if (md?.responseRate != null) {
      const stated = [...flat.matchAll(/(svarsfrekvens(?:en)?(?: om)?|svarsandel|alltså)\s*(\d+(?:[.,]\d+)?)\s?%/gi)].map((m) => parseFloat(m[2].replace(",", ".")));
      if (stated.length) {
        rateChecked++;
        if (stated.some((r) => Math.abs(r - md.responseRate!) <= 0.51)) rateOk++;
        else add({ check: "J", sev: "error", msg: `response rate ${md.responseRate}% but the PDF says ${stated.slice(0, 3).join(", ")}%`, year: d.year, reportId: d.id, school: who });
      }
    }
  }
  stats["J.reportsSampled"] = checkedReports;
  stats["J.reportsAllRowsFound"] = reportsOk;
  stats["J.rowsChecked"] = rows;
  stats["J.rowsFound"] = `${found} (${((100 * found) / Math.max(rows, 1)).toFixed(1)}%)`;
  stats["J.respondentsOk"] = `${respOk}/${respChecked}`;
  stats["J.responseRateOk"] = `${rateOk}/${rateChecked}`;
  await pool.end();
}

if (PDF_SAMPLE > 0) await pdfSpotCheck(PDF_SAMPLE);

// ── Output ──
const bySev = (s: Sev) => findings.filter((f) => f.sev === s).length;
console.log("\n=== Export validation ===");
for (const [k, v] of Object.entries(stats)) console.log(`${k.padEnd(34)} ${v}`);
console.log(`\nfindings: ${bySev("error")} errors, ${bySev("warn")} warnings, ${bySev("info")} info\n`);
const byCheck = new Map<string, Finding[]>();
for (const f of findings) { if (!byCheck.has(f.check)) byCheck.set(f.check, []); byCheck.get(f.check)!.push(f); }
for (const [c, list] of [...byCheck].sort()) {
  console.log(`--- ${c} (${list.length}) ---`);
  for (const f of list.slice(0, 15)) console.log(`  [${f.sev}] ${f.year ?? ""} ${f.reportId ? "#" + f.reportId : ""} ${f.school ?? ""} — ${f.msg}`);
  if (list.length > 15) console.log(`  … ${list.length - 15} more`);
}
if (JSON_OUT) writeFileSync(JSON_OUT, JSON.stringify({ stats, findings }, null, 1));

