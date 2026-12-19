/**
 * Re-derive response distributions from bar geometry for already-parsed reports
 * (see parser/bars.ts) without re-running the full parser.
 *
 * Run: npx tsx src/backfill-distributions.ts [year]
 */
import "dotenv/config";
import { query } from "./db.js";
import pool from "./db.js";
import { extractResponseBars, sameQuestion } from "./parser/bars.js";

async function main() {
  const year = process.argv.slice(2).find((a) => /^\d{4}$/.test(a));
  const { rows: reports } = await query(
    `SELECT id, local_path FROM pdf_reports
      WHERE parsed_at IS NOT NULL AND local_path ILIKE '%.pdf' AND year >= 2019
        ${year ? "AND year = $1" : ""}
      ORDER BY id`,
    year ? [Number(year)] : [],
  );
  console.log(`Backfilling ${reports.length} reports${year ? ` for ${year}` : ""}`);
  let done = 0, rowsUpdated = 0, noBars = 0;
  for (const r of reports) {
    const bars = extractResponseBars(r.local_path);
    if (bars.length === 0) { noBars++; continue; }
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
    if (++done % 100 === 0) console.log(`  ${done}/${reports.length} reports, ${rowsUpdated} rows`);
  }
  console.log(`Done: ${done} reports, ${rowsUpdated} rows from geometry, ${noBars} reports without usable bars`);
  await pool.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
