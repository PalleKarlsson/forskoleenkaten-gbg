import { describe, it } from "node:test";
import { ok, equal } from "node:assert";
import { existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { extractResponseBars, sameQuestion } from "../src/parser/bars.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const DIR = join(__dirname, "../../data/test-pdfs");

describe("bar geometry distributions", () => {
  for (const year of [2020, 2021, 2022, 2023, 2024, 2025]) {
    const pdf = join(DIR, `test-${year}.pdf`);
    if (!existsSync(pdf)) continue;
    it(`${year}: every row sums to 100% and was checked against printed labels`, () => {
      const rows = extractResponseBars(pdf);
      ok(rows.length >= 15, `expected ≥15 rows, got ${rows.length}`);
      for (const r of rows) {
        const sum = Object.values(r.pcts).reduce((a, b) => a + b, 0);
        ok(Math.abs(sum - 100) < 0.6, `${r.questionText}: sums to ${sum}`);
        ok(r.labelsChecked >= 1, `${r.questionText}: no labels checked`);
      }
    });
  }
  it("sameQuestion tolerates ellipsis, case and truncation", () => {
    equal(sameQuestion("…mitt barn trivs på förskolan", "mitt barn trivs på förskolan"), true);
    equal(sameQuestion("förskolan ger det stöd som mitt barn behöver", "förskolan ger den stimulans som mitt barn behöver"), false);
    equal(sameQuestion("förskolan tar hänsyn till den information jag förmedlar om mitt barn,", "förskolan tar hänsyn till den information jag förmedlar om mitt barn, till exempel"), true);
  });
});
