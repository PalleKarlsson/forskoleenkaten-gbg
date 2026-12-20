/**
 * Fill pdf_reports.comparison_name (the report's third comparison column —
 * district, private-preschool group or parent school) for already-parsed
 * reports without re-running the parser. See comparisonName() in parser/tables.ts.
 *
 * Run: npx tsx src/backfill-comparison.ts [year]
 */
import "dotenv/config";
import pool, { query } from "./db.js";
import { comparisonName, extractLayoutText } from "./parser/tables.js";

async function main() {
  const year = process.argv.slice(2).find((a) => /^\d{4}$/.test(a));
  const { rows: reports } = await query(
    `SELECT id, local_path FROM pdf_reports
      WHERE parsed_at IS NOT NULL AND local_path ILIKE '%.pdf' AND year >= 2017
        ${year ? "AND year = $1" : ""}
      ORDER BY id`,
    year ? [Number(year)] : [],
  );
  console.log(`Reading ${reports.length} reports${year ? ` for ${year}` : ""}`);
  let found = 0;
  const queue = [...reports];
  const worker = async () => {
    for (let r = queue.shift(); r; r = queue.shift()) {
      let name: string | null = null;
      try { name = comparisonName(await extractLayoutText(r.local_path)); } catch { /* missing file */ }
      if (name) found++;
      await query(`UPDATE pdf_reports SET comparison_name = $2 WHERE id = $1`, [r.id, name]);
    }
  };
  await Promise.all(Array.from({ length: 8 }, worker));
  console.log(`Done: ${found}/${reports.length} reports with a comparison name`);
  await pool.end();
}

main().catch((e) => { console.error(e); process.exit(1); });
