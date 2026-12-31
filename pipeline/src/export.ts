/**
 * Export Postgres data to static JSON files for the frontend.
 * Run: npm run export
 */
import "dotenv/config";
import { mkdir, readdir, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { dirname } from "node:path";
import { query, ensureSchema } from "./db.js";
import pool from "./db.js";
import { getScale, normalize, cleanUnitName, cleanAreaName } from "./normalize.js";
import { loadScbData, registryDisplayName } from "./scb.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = join(__dirname, "../../frontend/public/data");

function slugify(s: string): string {
  return s
    .toLowerCase()
    .replace(/[åä]/g, "a")
    .replace(/ö/g, "o")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

const written = new Set<string>();

async function writeJson(path: string, data: unknown) {
  written.add(path);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, JSON.stringify(data));
}

/**
 * 5-point rows (2020+): the average implied by the distribution must match the
 * published mean. Rows read from printed labels miss the small unlabelled
 * segments (e.g. 39 % + 39 % with nothing below), which skews them positive.
 */
function distributionMatchesMean(r: Record<string, number | null>, mean: number | null | undefined, scaleMax: number, year: number): boolean {
  if (scaleMax !== 5 || mean == null) return true;
  const w: [string, number][] = [["pct_strongly_agree", 5], ["pct_agree", 4], ["pct_neither", 3], ["pct_disagree", 2], ["pct_strongly_disagree", 1]];
  const total = w.reduce((a, [k]) => a + (r[k] ?? 0), 0);
  if (total < 50) return true;
  const implied = w.reduce((a, [k, v]) => a + (r[k] ?? 0) * v, 0) / total;
  // From 2025 the means are weighted ("uppskalning") and may differ a little more
  return Math.abs(implied - mean) <= (year >= 2025 ? 0.25 : 0.2);
}

function distributionSumsOk(r: Record<string, number | null>): boolean {
  const sum = ["pct_strongly_agree", "pct_agree", "pct_neither", "pct_disagree", "pct_strongly_disagree", "pct_dont_know"]
    .reduce((a, k) => a + (r[k] ?? 0), 0);
  return sum >= 85 && sum <= 105;
}

function plausibleDistribution(d: Record<string, number> | null): Record<string, number> | null {
  if (!d || Object.keys(d).length === 0) return d;
  const sum = Object.values(d).reduce((a, b) => a + b, 0);
  return sum >= 90 && sum <= 110 ? d : {};
}

function positiveShare(r: { pct_agree?: number | null; pct_strongly_agree?: number | null } | undefined): number | null {
  if (!r || (r.pct_agree == null && r.pct_strongly_agree == null)) return null;
  return Math.round((r.pct_agree ?? 0) + (r.pct_strongly_agree ?? 0));
}

/** Export index.json — all years, areas, schools */
async function exportIndex() {
  const years = await query(
    "SELECT year, crawled_at FROM survey_years ORDER BY year DESC",
  );

  const areas = await query(
    `SELECT a.id, a.year, a.name, a.url_slug FROM areas a
     WHERE EXISTS (SELECT 1 FROM pdf_reports pr WHERE pr.area_id = a.id AND pr.report_type <> 'total')
     ORDER BY a.year DESC, a.name`,
  );

  // Schools: one entry per (school, year) via pdf_reports
  const schools = await query(
    `SELECT * FROM (
       SELECT DISTINCT ON (s.id, a.year)
              s.id, s.clean_name, s.lat, s.lng,
              pr.area_id, a.year, a.name as area_name
       FROM schools s
       JOIN pdf_reports pr ON pr.school_id = s.id
       JOIN areas a ON pr.area_id = a.id
       WHERE pr.area_id IS NOT NULL AND pr.report_type <> 'total'
       -- Prefer the area of the school's own report: the site sometimes
       -- cross-lists a unit PDF under a neighbouring area as well.
       ORDER BY s.id, a.year DESC, (pr.report_type = 'school') DESC, a.name
     ) sub
     ORDER BY year DESC, area_name, clean_name`,
  );

  // Get school-level mean averages and report IDs for quick overview
  // Use 'school' type reports when available, fall back to any report type
  // Exclude NKI indices (0-100 scale) from average to avoid mixing scales
  const schoolMeans = await query(
    `SELECT DISTINCT ON (pr.school_id, pr.year)
            pr.school_id, pr.id as report_id, pr.year, pr.report_category,
            (SELECT AVG(qm2.mean_school) FROM question_means qm2
             JOIN questions q2 ON q2.id = qm2.question_id
             WHERE qm2.pdf_report_id = pr.id AND q2.text NOT LIKE 'NKI %' AND q2.text ~* '[a-zåäö]{3}') as avg_mean,
            rm.respondents, rm.response_rate
     FROM pdf_reports pr
     LEFT JOIN report_metadata rm ON rm.pdf_report_id = pr.id
     WHERE pr.parsed_at IS NOT NULL AND pr.report_type <> 'total'
       AND EXISTS (SELECT 1 FROM question_means qm WHERE qm.pdf_report_id = pr.id)
     ORDER BY pr.school_id, pr.year,
       CASE pr.report_type WHEN 'school' THEN 0 ELSE 1 END,
       -- 2007–09: the parents' survey, not the children's, represents the school
       CASE pr.report_category WHEN 'barn' THEN 1 ELSE 0 END,
       pr.id`,
  );

  const meansMap = new Map<string, { reportId: number; avgMean: number; avgNormalized: number; respondents: number | null; responseRate: number | null; reportCategory: string | null }>();
  for (const row of schoolMeans.rows) {
    const avgMean = parseFloat(parseFloat(row.avg_mean).toFixed(2));
    const category = row.report_category as 'barn' | 'foralder' | undefined;
    meansMap.set(`${row.school_id}-${row.year}`, {
      reportId: row.report_id,
      avgMean,
      avgNormalized: normalize(avgMean, row.year, undefined, category) ?? 0,
      respondents: row.respondents,
      responseRate: row.response_rate,
      reportCategory: row.report_category,
    });
  }

  // Crawler units: report_type='unit' reports that share school_id with parent
  const crawlerUnits = await query(
    `SELECT pr.id as report_id, pr.school_id, pr.year, pr.unit_name, pr.report_category,
            (SELECT AVG(qm2.mean_school) FROM question_means qm2
             JOIN questions q2 ON q2.id = qm2.question_id
             WHERE qm2.pdf_report_id = pr.id AND q2.text NOT LIKE 'NKI %' AND q2.text ~* '[a-zåäö]{3}') as avg_mean,
            rm.respondents, rm.response_rate
     FROM pdf_reports pr
     LEFT JOIN report_metadata rm ON rm.pdf_report_id = pr.id
     WHERE pr.report_type = 'unit'
       AND pr.parent_school_id IS NULL
       -- 2007–09 children's-survey units would list every unit twice; they stay
       -- reachable from the detail page's related reports
       AND (pr.report_category IS DISTINCT FROM 'barn'
            OR NOT EXISTS (SELECT 1 FROM pdf_reports f WHERE f.school_id = pr.school_id AND f.year = pr.year
                           AND f.report_category = 'foralder' AND f.report_type <> 'total'))
       AND pr.parsed_at IS NOT NULL
       AND EXISTS (SELECT 1 FROM question_means qm WHERE qm.pdf_report_id = pr.id)
     ORDER BY pr.school_id, pr.year, pr.unit_name, pr.id`,
  );

  // Map crawler units by school_id-year
  const crawlerUnitsMap = new Map<string, Array<{
    reportId: number; name: string; avgMean: number | null;
    avgNormalized: number | null; respondents: number | null; responseRate: number | null;
  }>>();
  for (const row of crawlerUnits.rows) {
    const key = `${row.school_id}-${row.year}`;
    if (!crawlerUnitsMap.has(key)) crawlerUnitsMap.set(key, []);
    const avgMean = row.avg_mean ? parseFloat(parseFloat(row.avg_mean).toFixed(2)) : null;
    const category = row.report_category as 'barn' | 'foralder' | undefined;
    crawlerUnitsMap.get(key)!.push({
      reportId: row.report_id,
      name: cleanUnitName(row.unit_name) ?? row.unit_name,
      avgMean,
      avgNormalized: avgMean !== null ? normalize(avgMean, row.year, undefined, category) : null,
      respondents: row.respondents,
      responseRate: row.response_rate,
    });
  }

  // XLS children: reports with parent_school_id set
  const xlsChildReports = await query(
    `SELECT DISTINCT pr.school_id, pr.parent_school_id, a.year, s.clean_name
     FROM pdf_reports pr
     JOIN schools s ON pr.school_id = s.id
     JOIN areas a ON pr.area_id = a.id
     WHERE pr.parent_school_id IS NOT NULL AND pr.report_type <> 'total'`,
  );

  const childEntries = new Set<string>();
  const xlsChildrenMap = new Map<string, Array<{
    reportId: number | null; name: string; avgMean: number | null;
    avgNormalized: number | null; respondents: number | null; responseRate: number | null;
  }>>();

  for (const r of xlsChildReports.rows) {
    const key = `${r.parent_school_id}-${r.year}`;
    // 2008–09 private preschools hang off a district container file ("Centrum",
    // "Linnéstaden") that has no data of its own: list them as schools in their own right
    if (!meansMap.has(key)) continue;
    childEntries.add(`${r.school_id}-${r.year}`);
    if (!xlsChildrenMap.has(key)) xlsChildrenMap.set(key, []);
    const means = meansMap.get(`${r.school_id}-${r.year}`);
    xlsChildrenMap.get(key)!.push({
      reportId: means?.reportId ?? null,
      name: r.clean_name,
      avgMean: means?.avgMean ?? null,
      avgNormalized: means?.avgNormalized ?? null,
      respondents: means?.respondents ?? null,
      responseRate: means?.responseRate ?? null,
    });
  }

  const index = {
    years: years.rows.map((y) => ({ year: y.year, crawledAt: y.crawled_at })),
    areas: areas.rows.map((a) => ({
      id: a.id,
      year: a.year,
      name: cleanAreaName(a.name),
      slug: a.url_slug,
    })),
    schools: schools.rows
      .filter((s) => !childEntries.has(`${s.id}-${s.year}`))
      .map((s) => {
        const means = meansMap.get(`${s.id}-${s.year}`);
        const category = means?.reportCategory as 'barn' | 'foralder' | undefined;
        const scale = getScale(s.year, category);

        // Merge crawler units + XLS children into a single units array
        const crawlerList = crawlerUnitsMap.get(`${s.id}-${s.year}`) || [];
        const xlsList = xlsChildrenMap.get(`${s.id}-${s.year}`) || [];
        // Excel-era (2007–09) schools are their own only "unit"; don't list the school under itself
        const allUnits = [...crawlerList, ...xlsList].filter((u) => u.reportId == null || u.reportId !== means?.reportId);

        const entry: Record<string, unknown> = {
          id: s.id,
          areaId: s.area_id,
          year: s.year,
          name: s.clean_name,
          areaName: cleanAreaName(s.area_name),
          reportId: means?.reportId ?? null,
          avgMean: means?.avgMean ?? null,
          avgNormalized: means?.avgNormalized ?? null,
          scale: scale.label,
          respondents: means?.respondents ?? null,
          responseRate: means?.responseRate ?? null,
          lat: s.lat ?? null,
          lng: s.lng ?? null,
        };
        if (category === "barn") entry.category = "barn"; // only the children's survey exists
        if (allUnits.length > 0) entry.units = allUnits;
        return entry;
      }),
    aliases: await schoolAliases(),
  };

  await writeJson(join(DATA_DIR, "index.json"), index);
  console.log(
    `Exported index.json: ${index.years.length} years, ${index.areas.length} areas, ${index.schools.length} schools`,
  );
}

/** Export per-area school summary files */
async function exportAreaSchools() {
  const areas = await query(
    `SELECT a.id, a.year, a.name, a.url_slug FROM areas a
     WHERE EXISTS (SELECT 1 FROM pdf_reports pr WHERE pr.area_id = a.id AND pr.report_type <> 'total')
     ORDER BY a.year DESC, a.name`,
  );

  let fileCount = 0;
  for (const area of areas.rows) {
    const schools = await query(
      `SELECT DISTINCT ON (s.id) s.id, s.clean_name,
              pr.id as report_id,
              rm.response_rate, rm.respondents
       FROM schools s
       JOIN pdf_reports pr ON pr.school_id = s.id
       LEFT JOIN report_metadata rm ON rm.pdf_report_id = pr.id
       WHERE pr.area_id = $1
         AND pr.parent_school_id IS NULL
         AND pr.report_type <> 'total'
         AND pr.parsed_at IS NOT NULL
         AND EXISTS (SELECT 1 FROM question_means qm WHERE qm.pdf_report_id = pr.id)
       ORDER BY s.id, CASE pr.report_type WHEN 'school' THEN 0 ELSE 1 END,
         CASE pr.report_category WHEN 'barn' THEN 1 ELSE 0 END, pr.id`,
      [area.id],
    );

    // Get question area means for each school
    const schoolData = [];
    for (const school of schools.rows) {
      const areaMeans = await query(
        `SELECT qa.name as area_name, AVG(qm.mean_school) as mean
         FROM question_means qm
         JOIN questions q ON q.id = qm.question_id
         JOIN question_areas qa ON qa.id = q.question_area_id
         WHERE qm.pdf_report_id = $1
         GROUP BY qa.name, qa.display_order
         ORDER BY qa.display_order`,
        [school.report_id],
      );

      schoolData.push({
        id: school.id,
        name: school.clean_name,
        responseRate: school.response_rate,
        respondents: school.respondents,
        areaMeans: areaMeans.rows.map((m) => ({
          area: m.area_name,
          mean: parseFloat(parseFloat(m.mean).toFixed(2)),
        })),
      });
    }

    const filename = `${area.year}-${slugify(area.url_slug)}.json`;
    await writeJson(join(DATA_DIR, "schools", filename), {
      year: area.year,
      area: cleanAreaName(area.name),
      schools: schoolData,
    });
    fileCount++;
  }

  console.log(`Exported ${fileCount} area school files`);
}

/**
 * Earlier names a school was published under ("Förskolan Januarigatan 5" for
 * "Januarigatan 5 förskola"), so searching an old name still finds it.
 * Keyed by school id; trivial spelling/case variants are left out.
 */
async function schoolAliases(): Promise<Record<number, string[]>> {
  const rows = await query(
    `SELECT DISTINCT school_id, original_name, clean_name FROM (
       SELECT v.school_id, v.original_name, s.clean_name
       FROM school_name_variants v JOIN schools s ON s.id = v.school_id
       UNION
       -- 2007–09: each preschool's name is the unit name inside the district Excel file
       SELECT pr.school_id, pr.unit_name, s.clean_name
       FROM pdf_reports pr JOIN schools s ON s.id = pr.school_id
       WHERE pr.year <= 2009 AND pr.unit_name IS NOT NULL AND pr.report_type <> 'total'
     ) x
     ORDER BY school_id, original_name`,
  );
  const key = (n: string) => n.toLowerCase().replace(/förskola[n]?|[^a-zåäöé0-9]/g, "");
  const out: Record<number, string[]> = {};
  for (const r of rows.rows) {
    const name = String(r.original_name).replace(/\.(pdf|xlsx?)$/i, "").replace(/\s+/g, " ").trim();
    // Skip URL slugs and names that searching the current name already covers
    if (!name || /%[0-9a-f]{2}|\+/i.test(name) || key(r.clean_name).includes(key(name))) continue;
    const list = (out[r.school_id] ??= []);
    if (!list.some((n) => key(n) === key(name))) list.push(name);
  }
  return out;
}

/** Export detailed per-school report files */
async function exportDetails() {
  const reports = await query(
    `SELECT pr.id, pr.school_id, pr.year, pr.report_type, pr.unit_name,
            pr.pdf_url, pr.parent_school_id, pr.report_category, pr.comparison_name,
            s.clean_name as school_name,
            a.name as area_name
     FROM pdf_reports pr
     JOIN schools s ON pr.school_id = s.id
     JOIN areas a ON pr.area_id = a.id
     WHERE pr.parsed_at IS NOT NULL AND pr.report_type <> 'total'
     ORDER BY pr.id`,
  );

  // Build related reports lookup:
  // For crawler units: siblings share the same school_id
  // For XLS units: linked via parent_school_id on pdf_reports
  const reportsBySchoolId = new Map<string, Array<{
    reportId: number; reportType: string; unitName: string | null; schoolName: string; category: string | null;
  }>>();
  for (const r of reports.rows) {
    const key = `${r.school_id}-${r.year}`;
    if (!reportsBySchoolId.has(key)) reportsBySchoolId.set(key, []);
    reportsBySchoolId.get(key)!.push({
      reportId: r.id,
      reportType: r.report_type,
      unitName: cleanUnitName(r.unit_name),
      schoolName: r.school_name,
      category: r.report_category,
    });
  }

  // Map parent_school_id → child reports for XLS units
  const xlsParentToChildren = new Map<string, Array<{
    reportId: number; reportType: string; unitName: string | null; schoolName: string; category: string | null;
  }>>();
  for (const r of reports.rows) {
    if (r.parent_school_id) {
      const key = `${r.parent_school_id}-${r.year}`;
      if (!xlsParentToChildren.has(key)) xlsParentToChildren.set(key, []);
      xlsParentToChildren.get(key)!.push({
        reportId: r.id,
        reportType: r.report_type,
        unitName: cleanUnitName(r.unit_name) || r.school_name,
        schoolName: r.school_name,
        category: r.report_category,
      });
    }
  }

  let fileCount = 0;
  for (const report of reports.rows) {
    // Metadata
    const meta = await query(
      `SELECT * FROM report_metadata WHERE pdf_report_id = $1`,
      [report.id],
    );

    // Question means
    const means = await query(
      `SELECT q.text as question, qa.name as area,
              qm.mean_gr, qm.mean_goteborg, qm.mean_district, qm.mean_school,
              qm.historical_means
       FROM question_means qm
       JOIN questions q ON q.id = qm.question_id
       LEFT JOIN question_areas qa ON qa.id = q.question_area_id
       WHERE qm.pdf_report_id = $1
       ORDER BY qa.display_order, q.id`,
      [report.id],
    );

    // Response distributions
    const responses = await query(
      `SELECT q.text as question,
              qr.pct_strongly_agree, qr.pct_agree, qr.pct_neither,
              qr.pct_disagree, qr.pct_strongly_disagree, qr.pct_dont_know
       FROM question_responses qr
       JOIN questions q ON q.id = qr.question_id
       WHERE qr.pdf_report_id = $1
       ORDER BY q.id`,
      [report.id],
    );

    // Gender splits
    const gender = await query(
      `SELECT q.text as question, gs.pct_total, gs.pct_flicka, gs.pct_pojke
       FROM gender_split gs
       JOIN questions q ON q.id = gs.question_id
       WHERE gs.pdf_report_id = $1
       ORDER BY q.id`,
      [report.id],
    );

    // Important questions
    const important = await query(
      `SELECT q.text as question, iq.rank, iq.pct
       FROM important_questions iq
       JOIN questions q ON q.id = iq.question_id
       WHERE iq.pdf_report_id = $1
       ORDER BY iq.rank`,
      [report.id],
    );

    // Unit means
    const units = await query(
      `SELECT um.unit_name, qa.name as area, um.mean_value
       FROM unit_means um
       JOIN question_areas qa ON qa.id = um.question_area_id
       WHERE um.pdf_report_id = $1
       ORDER BY um.unit_name, um.id`,
      [report.id],
    );

    const detailCategory = report.report_category as 'barn' | 'foralder' | undefined;
    const scale = getScale(report.year, detailCategory);
    const detail = {
      id: report.id,
      schoolId: report.school_id,
      schoolName: report.school_name,
      areaName: cleanAreaName(report.area_name),
      year: report.year,
      reportType: report.report_type,
      unitName: cleanUnitName(report.unit_name),
      reportCategory: report.report_category,
      // Third comparison column (district, private group or parent school), 2017+
      comparisonName: report.comparison_name,
      pdfUrl: report.pdf_url,
      scale: scale.label,
      metadata: meta.rows[0]
        ? {
            responseRate: meta.rows[0].response_rate,
            respondents: meta.rows[0].respondents,
            totalInvited: meta.rows[0].total_invited,
            birthYearDistribution: plausibleDistribution(meta.rows[0].birth_year_distribution),
            childGenderDistribution: plausibleDistribution(meta.rows[0].child_gender_distribution),
            parentGenderDistribution: plausibleDistribution(meta.rows[0].parent_gender_distribution),
          }
        : null,
      // 2007–08 parent Excel files contain a difference table whose rows ("0",
      // "-6.67") were parsed as questions; real questions have words.
      means: means.rows.filter((m) => /[a-zåäö]{3}/i.test(m.question)).map((m) => ({
        question: m.question,
        area: m.area,
        gr: m.mean_gr,
        goteborg: m.mean_goteborg,
        district: m.mean_district,
        school: m.mean_school,
        normalized: normalize(m.mean_school, report.year, m.question, detailCategory),
        history: m.historical_means,
      })),
      // Only publish distributions that add up: 2016–18 (7-point) text parsing
      // double-counts categories, and a broken row is worse than none.
      responses: responses.rows
        .filter((r) => scale.max !== 7 && distributionSumsOk(r))
        .filter((r) => distributionMatchesMean(r, means.rows.find((m) => m.question === r.question)?.mean_school, scale.max, report.year))
        .map((r) => ({
        question: r.question,
        stronglyAgree: r.pct_strongly_agree,
        agree: r.pct_agree,
        neither: r.pct_neither,
        disagree: r.pct_disagree,
        stronglyDisagree: r.pct_strongly_disagree,
        dontKnow: r.pct_dont_know,
      })),
      genderSplit: gender.rows.map((g) => ({
        question: g.question,
        // 2026 charts only show Flicka/Pojke; "andel positiva" = Instämmer + Instämmer helt
        // (share of all answers incl. Vet inte), which matches the printed totals of 2024–2025.
        total: g.pct_total ?? positiveShare(responses.rows.find((r) => r.question === g.question)),
        flicka: g.pct_flicka,
        pojke: g.pct_pojke,
      })),
      importantQuestions: important.rows.map((i) => ({
        question: i.question,
        rank: i.rank,
        pct: i.pct,
      })),
      unitMeans: units.rows.map((u) => ({
        unit: cleanUnitName(u.unit_name),
        area: u.area,
        mean: u.mean_value,
      })),
    };

    // Build relatedReports: sibling reports (same school_id) + XLS parent/children
    const related: Array<{ reportId: number; reportType: string; unitName: string | null; schoolName: string }> = [];
    const siblings = reportsBySchoolId.get(`${report.school_id}-${report.year}`) || [];
    for (const sib of siblings) {
      if (sib.reportId !== report.id) related.push(sib);
    }
    // If this is a parent school, include XLS children
    const xlsChildren = xlsParentToChildren.get(`${report.school_id}-${report.year}`) || [];
    for (const child of xlsChildren) related.push(child);
    // If this report is an XLS child, include parent and other siblings
    if (report.parent_school_id) {
      const parentReports = reportsBySchoolId.get(`${report.parent_school_id}-${report.year}`) || [];
      for (const pr of parentReports) {
        if (!related.some((r) => r.reportId === pr.reportId)) related.push(pr);
      }
      const otherChildren = xlsParentToChildren.get(`${report.parent_school_id}-${report.year}`) || [];
      for (const oc of otherChildren) {
        if (oc.reportId !== report.id && !related.some((r) => r.reportId === oc.reportId)) related.push(oc);
      }
    }
    if (related.length > 0) (detail as Record<string, unknown>).relatedReports = related;

    await writeJson(join(DATA_DIR, "detail", `${report.id}.json`), detail);
    fileCount++;
  }

  console.log(`Exported ${fileCount} detail files`);
}

/**
 * Export registry.json — every Gothenburg preschool in SCB's register, so the
 * map can show the ones without survey results. Keeps the previous file if
 * the register can't be read (no python3/pyproj, no network).
 */
async function exportRegistry() {
  let entries;
  try {
    entries = await loadScbData();
  } catch (err) {
    console.warn(`Skipping registry.json (could not read the SCB register): ${err}`);
    return;
  }
  const registry = entries.map((e) => ({
    name: registryDisplayName(e.firma || e.foretag),
    address: registryDisplayName(e.address),
    lat: e.lat,
    lng: e.lng,
    fristaende: e.fristaende,
  }));
  await writeJson(join(DATA_DIR, "registry.json"), registry);
  console.log(`Exported registry.json: ${registry.length} preschools from SCB's register`);
}

async function main() {
  await ensureSchema();

  console.log("Exporting data to JSON...\n");

  await exportIndex();
  await exportAreaSchools();
  await exportDetails();
  await exportRegistry();

  // Drop files for reports/areas that no longer exist (merged, deleted or marked 'total')
  for (const sub of ["schools", "detail"]) {
    const dir = join(DATA_DIR, sub);
    let removed = 0;
    for (const f of await readdir(dir)) {
      if (f.endsWith(".json") && !written.has(join(dir, f))) {
        await unlink(join(dir, f));
        removed++;
      }
    }
    if (removed) console.log(`Removed ${removed} stale ${sub} files`);
  }

  console.log("\nExport complete.");
  await pool.end();
}

main().catch((err) => {
  console.error("Export failed:", err);
  process.exit(1);
});
