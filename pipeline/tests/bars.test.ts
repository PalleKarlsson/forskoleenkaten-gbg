import { describe, it } from "node:test";
import { ok, equal } from "node:assert";
import { existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { extractResponseBars, sameQuestion, barsOnPage } from "../src/parser/bars.js";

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

  it("keeps one-answer segments as small as the bar is tall (not legend markers)", () => {
    // 8 px bars: one answer of 41 is a 7.4 × 7.9 rectangle, the size of a legend marker
    const rect = (x: number, y: number, w: number, h: number, rgb: string) =>
      `<path fill="rgb(${rgb})" d="M ${x} ${y} L ${x + w} ${y} L ${x + w} ${y + h} L ${x} ${y + h} Z"/>`;
    const word = (x0: number, y0: number, x1: number, y1: number, t: string) =>
      `<word xMin="${x0}" yMin="${y0}" xMax="${x1}" yMax="${y1}">${t}</word>`;
    const C = { sd: "88%,42%,33%", d: "94%,71%,27%", n: "100%,100%,20%", a: "70%,90%,30%", sa: "40%,80%,40%", dk: "87%,87%,87%" };
    const svg = [
      // bar: 1 answer "Instämmer inte alls", 20 "Instämmer", 20 "Instämmer helt" (of 41)
      rect(200, 100, 7.4, 7.9, C.sd), rect(207.4, 100, 148.6, 7.9, C.a), rect(356, 100, 148.7, 7.9, C.sa),
      // legend
      rect(100, 300, 7.9, 7.9, C.sd), rect(200, 300, 7.9, 7.9, C.d), rect(300, 300, 7.9, 7.9, C.n),
      rect(400, 300, 7.9, 7.9, C.a), rect(500, 300, 7.9, 7.9, C.sa), rect(600, 300, 7.9, 7.9, C.dk),
    ].join("");
    const html = [
      word(20, 99, 190, 109, "…förståelse för teknik"),
      word(270, 99, 290, 109, "49%"), word(420, 99, 440, 109, "49%"),
      word(110, 299, 190, 309, "Instämmer inte alls"), word(210, 299, 290, 309, "Instämmer inte"),
      word(310, 299, 390, 309, "Varken eller"), word(410, 299, 490, 309, "Instämmer"),
      word(510, 299, 590, 309, "Instämmer helt"), word(610, 299, 690, 309, "Vet inte"),
    ].join("");
    const rows = barsOnPage(svg, html);
    equal(rows.length, 1);
    equal(rows[0].pcts.stronglyDisagree, 2.4);
  });
});
