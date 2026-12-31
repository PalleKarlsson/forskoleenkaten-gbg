/**
 * Re-derive response distributions, gender splits and background-question
 * demographics from bar geometry for already-parsed reports (see
 * parser/bars.ts) without re-running the full parser.
 *
 * Run: npx tsx src/backfill-geometry.ts [year]
 */
import "dotenv/config";
import { query } from "./db.js";
import pool from "./db.js";
import { extractResponseBars, extractGenderBars, extractDemographics, loadPdfGeometry, mergeGenderSplits, sameQuestion } from "./parser/bars.js";
import type { DistributionRow } from "./parser/bars.js";

async function main() {
  const year = process.argv.slice(2).find((a) => /^\d{4}$/.test(a));
  const { rows: reports } = await query(
    `SELECT id, local_path FROM pdf_reports
      WHERE parsed_at IS NOT NULL AND local_path ILIKE '%.pdf' AND year >= 2016
        ${year ? "AND year = $1" : ""}
      ORDER BY id`,
    year ? [Number(year)] : [],
  );
  console.log(`Backfilling ${reports.length} reports${year ? ` for ${year}` : ""}`);
  let done = 0, rowsUpdated = 0, noBars = 0, genderRows = 0, demographics = 0;
  for (const r of reports) {
    const pages = loadPdfGeometry(r.local_path);
    const bars = extractResponseBars(pages);
    const { rows: questions } = await query(
      `SELECT q.id, q.text FROM question_means qm JOIN questions q ON q.id = qm.question_id WHERE qm.pdf_report_id = $1`,
      [r.id],
    );
    const used = new Set<number>();
    for (const q of questions) {
      const i = bars.findIndex((b, idx) => !used.has(idx) && sameQuestion(b.questionText, q.text));
      if (i < 0) continue;
      used.add(i);
      const p = bars[i].pcts;
      const v = (x: number) => (x > 0 ? x : null);
      await query(
        `INSERT INTO question_responses (pdf_report_id, question_id,
           pct_strongly_agree, pct_agree, pct_neither, pct_disagree, pct_strongly_disagree, pct_dont_know)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (pdf_report_id, question_id) DO UPDATE SET
           pct_strongly_agree = $3, pct_agree = $4, pct_neither = $5,
           pct_disagree = $6, pct_strongly_disagree = $7, pct_dont_know = $8`,
        [r.id, q.id, v(p.stronglyAgree), v(p.agree), v(p.neither), v(p.disagree), v(p.stronglyDisagree), v(p.dontKnow)],
      );
      rowsUpdated++;
    }
    if (bars.length === 0) noBars++;

    // Gender splits (same rules as the parser)
    const { rows: dists } = await query(
      `SELECT q.text AS "questionText", pct_strongly_agree AS "pctStronglyAgree", pct_agree AS "pctAgree"
       FROM question_responses x JOIN questions q ON q.id = x.question_id WHERE x.pdf_report_id = $1`,
      [r.id],
    );
    for (const g of mergeGenderSplits([], extractGenderBars(pages), questions.map((x) => x.text as string), dists as DistributionRow[])) {
      const q = questions.find((x) => x.text === g.questionText)!;
      await query(
        `INSERT INTO gender_split (pdf_report_id, question_id, pct_total, pct_flicka, pct_pojke)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (pdf_report_id, question_id) DO UPDATE SET pct_total = $3, pct_flicka = $4, pct_pojke = $5`,
        [r.id, q.id, g.pctTotal, g.pctFlicka, g.pctPojke],
      );
      genderRows++;
    }

    // Background questions
    const demo = extractDemographics(pages);
    if (demo) {
      await query(
        `INSERT INTO report_metadata (pdf_report_id, birth_year_distribution, child_gender_distribution, parent_gender_distribution)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (pdf_report_id) DO UPDATE SET birth_year_distribution = $2,
           child_gender_distribution = $3, parent_gender_distribution = $4`,
        [r.id, JSON.stringify(demo.birthYearDistribution), JSON.stringify(demo.childGenderDistribution), JSON.stringify(demo.parentGenderDistribution)],
      );
      demographics++;
    }
    if (++done % 100 === 0) console.log(`  ${done}/${reports.length} reports, ${rowsUpdated} rows`);
  }
  console.log(`Done: ${done} reports, ${rowsUpdated} distribution rows, ${genderRows} gender rows, ${demographics} demographics; ${noBars} reports without usable distribution bars`);
  await pool.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
