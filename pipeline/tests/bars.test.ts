import { describe, it } from "node:test";
import { ok, equal, deepEqual } from "node:assert";
import { existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { extractResponseBars, extractGenderBars, sameQuestion, barsOnPage, mergeDistributions, mergeGenderSplits } from "../src/parser/bars.js";
import type { BarRow } from "../src/parser/bars.js";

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

  it("recovers exact shares when imprecise bars disagree with their labels (2020)", () => {
    // 8 answers: 1 / 1 / 4 / 1 / 1 = 12.5 / 12.5 / 50 / 12.5 / 12.5 %, printed 12 12 50 12 12,
    // but the drawn widths measure 12.2 / 12.2 / 51 / 12.2 / 12.2
    const rect = (x: number, y: number, w: number, h: number, rgb: string) =>
      `<path fill="rgb(${rgb})" d="M ${x} ${y} L ${x + w} ${y} L ${x + w} ${y + h} L ${x} ${y + h} Z"/>`;
    const word = (x0: number, y0: number, x1: number, y1: number, t: string) =>
      `<word xMin="${x0}" yMin="${y0}" xMax="${x1}" yMax="${y1}">${t}</word>`;
    const C = { sd: "88%,42%,33%", d: "94%,71%,27%", n: "100%,100%,20%", a: "70%,90%,30%", sa: "40%,80%,40%", dk: "87%,87%,87%" };
    const segs: Array<[number, string]> = [[48.8, C.sd], [48.8, C.n], [204, C.a], [48.8, C.sa], [49.6, C.dk]];
    let x = 200;
    const bar: string[] = [], labels: string[] = [];
    for (const [w, c] of segs) {
      bar.push(rect(x, 100, w, 12, c));
      labels.push(word(x + w / 2 - 8, 101, x + w / 2 + 8, 111, w > 100 ? "50%" : "12%"));
      x += w;
    }
    const legend = [
      rect(100, 300, 7.9, 7.9, C.sd), rect(200, 300, 7.9, 7.9, C.d), rect(300, 300, 7.9, 7.9, C.n),
      rect(400, 300, 7.9, 7.9, C.a), rect(500, 300, 7.9, 7.9, C.sa), rect(600, 300, 7.9, 7.9, C.dk),
    ];
    const html = [
      word(20, 101, 190, 111, "…förskolan ger den stimulans"), ...labels,
      word(110, 299, 190, 309, "Instämmer inte alls"), word(210, 299, 290, 309, "Instämmer inte"),
      word(310, 299, 390, 309, "Varken eller"), word(410, 299, 490, 309, "Instämmer"),
      word(510, 299, 590, 309, "Instämmer helt"), word(610, 299, 690, 309, "Vet inte"),
    ].join("");
    const rows = barsOnPage([...bar, ...legend].join(""), html);
    equal(rows.length, 1);
    const p = rows[0].pcts;
    equal(p.stronglyDisagree, 12.5);
    equal(p.neither, 12.5);
    equal(p.agree, 50);
    equal(p.stronglyAgree, 12.5);
    equal(p.dontKnow, 12.5);
  });

  it("leaves precise bars alone", () => {
    // labels agree with the widths to within rounding: keep the measured one-decimal shares
    const rect = (x: number, y: number, w: number, h: number, rgb: string) =>
      `<path fill="rgb(${rgb})" d="M ${x} ${y} L ${x + w} ${y} L ${x + w} ${y + h} L ${x} ${y + h} Z"/>`;
    const word = (x0: number, y0: number, x1: number, y1: number, t: string) =>
      `<word xMin="${x0}" yMin="${y0}" xMax="${x1}" yMax="${y1}">${t}</word>`;
    const C = { sd: "88%,42%,33%", d: "94%,71%,27%", n: "100%,100%,20%", a: "70%,90%,30%", sa: "40%,80%,40%", dk: "87%,87%,87%" };
    // 38.5 / 46.2 / 15.4 (5, 6, 2 of 13), printed 38 46 15
    const svg = [
      rect(200, 100, 154, 12, C.a), rect(354, 100, 184.6, 12, C.sa), rect(538.6, 100, 61.6, 12, C.dk),
      rect(100, 300, 7.9, 7.9, C.sd), rect(200, 300, 7.9, 7.9, C.d), rect(300, 300, 7.9, 7.9, C.n),
      rect(400, 300, 7.9, 7.9, C.a), rect(500, 300, 7.9, 7.9, C.sa), rect(600, 300, 7.9, 7.9, C.dk),
    ].join("");
    const html = [
      word(20, 101, 190, 111, "…språkutveckling och kommunikation"),
      word(270, 101, 285, 111, "38%"), word(440, 101, 455, 111, "46%"), word(560, 101, 575, 111, "15%"),
      word(110, 299, 190, 309, "Instämmer inte alls"), word(210, 299, 290, 309, "Instämmer inte"),
      word(310, 299, 390, 309, "Varken eller"), word(410, 299, 490, 309, "Instämmer"),
      word(510, 299, 590, 309, "Instämmer helt"), word(610, 299, 690, 309, "Vet inte"),
    ].join("");
    const p = barsOnPage(svg, html)[0].pcts;
    equal(p.agree, 38.5);
    equal(p.stronglyAgree, 46.1);
    equal(p.dontKnow, 15.4);
  });

  it("reads a gender chart whose axis doesn't start at 0% (Helhetsomdöme, 82%–100%)", () => {
    // Layout from a 2021 report: ticks 82%…100% every 52 pt, bars start at the 82% tick
    const rect = (x: number, y: number, w: number, h: number, rgb: string) =>
      `<path fill="rgb(${rgb})" d="M ${x} ${y} L ${x + w} ${y} L ${x + w} ${y + h} L ${x} ${y + h} Z"/>`;
    const word = (x0: number, y0: number, x1: number, y1: number, t: string) =>
      `<word xMin="${x0}" yMin="${y0}" xMax="${x1}" yMax="${y1}">${t}</word>`;
    const C = { t: "0%,60%,56%", f: "92%,82%,54%", p: "96%,64%,52%" };
    const x82 = 398, step = 52.2 / 2; // pt per percentage point
    const end = (v: number) => x82 + (v - 82) * step;
    const svg = [
      rect(x82, 180, end(94) - x82, 16, C.t), rect(x82, 206, end(92) - x82, 16, C.f), rect(x82, 232, end(96) - x82, 16, C.p),
      rect(417, 482, 6.6, 6.6, C.t), rect(527, 482, 6.6, 6.6, C.f), rect(639, 482, 6.6, 6.6, C.p),
    ].join("");
    const ticks = [82, 84, 86, 88, 90, 92, 94, 96, 98, 100].map((v) => word(end(v) - 10, 142, end(v) + 10, 152, `${v}%`));
    const html = [
      ...ticks,
      word(60, 204, 380, 214, "Jag är nöjd med mitt barns förskola."),
      word(end(94) + 4, 183, end(94) + 24, 193, "94%"), word(end(92) + 4, 209, end(92) + 24, 219, "92%"), word(end(96) + 4, 235, end(96) + 24, 245, "96%"),
      word(427, 478, 450, 488, "Total"), word(536, 478, 560, 488, "Flicka"), word(648, 478, 670, 488, "Pojke"),
    ].join("");
    const rows = extractGenderBars([{ svg, html }]);
    equal(rows.length, 1);
    deepEqual({ ...rows[0] }, { questionText: "jag är nöjd med mitt barns förskola.", total: 94, flicka: 92, pojke: 96 });
  });

  it("reads a gender chart without legend markers by the chart palette (2020)", () => {
    const rect = (x: number, y: number, w: number, h: number, rgb: string) =>
      `<path fill="rgb(${rgb})" d="M ${x} ${y} L ${x + w} ${y} L ${x + w} ${y + h} L ${x} ${y + h} Z"/>`;
    const word = (x0: number, y0: number, x1: number, y1: number, t: string) =>
      `<word xMin="${x0}" yMin="${y0}" xMax="${x1}" yMax="${y1}">${t}</word>`;
    const x0 = 254.8, k = 4.466;
    const svg = [
      rect(x0, 146.6, 423.7, 10.3, "0%,60%,56%"), rect(x0, 157, 419.3, 10.3, "92%,82%,55%"), rect(x0, 167.3, 428.2, 10.3, "96%,64%,52%"),
    ].join("");
    const ticks = [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100].map((v) => word(x0 + v * k - 8, 127, x0 + v * k + 8, 137, `${v}%`));
    const html = [
      ...ticks,
      word(40, 152, 240, 162, "…mitt barns förskola har en innemiljö som är inspirerande"),
      word(684, 147, 700, 157, "95%"), word(680, 157, 696, 167, "94%"), word(688, 167, 704, 177, "96%"),
      word(325, 476, 345, 486, "Pojke"), word(418, 476, 440, 486, "Flicka"), word(513, 476, 533, 486, "Total"),
    ].join("");
    const rows = extractGenderBars([{ svg, html }]);
    equal(rows.length, 1);
    deepEqual([rows[0].total, rows[0].flicka, rows[0].pojke], [95, 94, 96]);
  });

  describe("mergeDistributions", () => {
    const pcts = (o: Partial<BarRow["pcts"]>): BarRow["pcts"] => ({ stronglyDisagree: 0, disagree: 0, neither: 0, agree: 0, stronglyAgree: 0, dontKnow: 0, ...o });
    const text = (q: string, sa: number | null, a: number | null) => ({ questionText: q, pctStronglyAgree: sa, pctAgree: a, pctNeither: null, pctDisagree: null, pctStronglyDisagree: null, pctDontKnow: null });
    const SHORT = "förståelse för teknik och naturvetenskapliga fenomen, exempelvis";
    const FULL = "förståelse för teknik och naturvetenskapliga fenomen, exempelvis genom samtal om kroppen, djur och natur eller genom olika experiment";
    const OTHER = "förståelse för hur egna handlingar kan påverka miljön och bidra till en hållbar utveckling";

    it("files each distribution under the report's own (truncated) question wording, once", () => {
      const { rows } = mergeDistributions(
        [text(FULL, 59, 29)],
        [{ questionText: FULL, pcts: pcts({ stronglyAgree: 58.8, agree: 29.4, dontKnow: 11.8 }), labelsChecked: 2 }],
        [SHORT],
      );
      equal(rows.length, 1);
      equal(rows[0].questionText, SHORT);
      equal(rows[0].pctStronglyAgree, 58.8);
    });

    it("prefers the chart geometry over a text row read from another chart", () => {
      // the summary chart's "100%" was read as the distribution
      const { rows } = mergeDistributions(
        [text(SHORT, 100, null)],
        [{ questionText: FULL, pcts: pcts({ stronglyAgree: 37.5, agree: 62.5 }), labelsChecked: 2 }],
        [SHORT],
      );
      equal(rows.length, 1);
      equal(rows[0].pctStronglyAgree, 37.5);
      equal(rows[0].pctAgree, 62.5);
    });

    it("keeps a question's bar for that question even when a text row of another question comes first", () => {
      const { rows } = mergeDistributions(
        [text(OTHER, 40, 40)],
        [
          { questionText: OTHER, pcts: pcts({ stronglyAgree: 46.2, agree: 7.7, neither: 30.8, stronglyDisagree: 7.7, dontKnow: 7.6 }), labelsChecked: 3 },
          { questionText: FULL, pcts: pcts({ stronglyAgree: 58.8, agree: 29.4, dontKnow: 11.8 }), labelsChecked: 2 },
        ],
        [SHORT, OTHER],
      );
      equal(rows.length, 2);
      equal(rows.find((r) => r.questionText === OTHER)!.pctStronglyAgree, 46.2);
      equal(rows.find((r) => r.questionText === SHORT)!.pctStronglyAgree, 58.8);
    });

    it("keeps a verified bar no question claimed under its own wording (garbled means-table text, remapped later)", () => {
      const DIG = "jag upplever att mitt barn får använda digitala verktyg på ett sätt som stimulerar utveckling och lärande.";
      const GARBLED = "jag upplever att mitt barn får använda digitala 15 verktyg på ett sätt som stimulerar utveckling och";
      const { rows } = mergeDistributions(
        [],
        [{ questionText: DIG, pcts: pcts({ stronglyAgree: 38.5, agree: 15.4, neither: 23.1, disagree: 15.4, dontKnow: 7.6 }), labelsChecked: 5 }],
        [GARBLED],
      );
      equal(rows.length, 1);
      equal(rows[0].questionText, DIG);
    });

    it("falls back to the text row, under the report's wording, when there is no geometry", () => {
      const { rows, fromGeometry } = mergeDistributions([text(FULL, 59, 29)], [], [SHORT]);
      equal(fromGeometry, 0);
      equal(rows.length, 1);
      equal(rows[0].questionText, SHORT);
      equal(rows[0].pctStronglyAgree, 59);
    });
  });

  describe("mergeGenderSplits", () => {
    const Q1 = "mitt barns förskola har en utemiljö som är inspirerande och inbjudande";
    const Q2 = "förskolan tar hänsyn till mitt barns behov och intressen";
    const SHORT = "förståelse för teknik och naturvetenskapliga fenomen, exempelvis";
    const FULL = "förståelse för teknik och naturvetenskapliga fenomen, exempelvis genom samtal om kroppen, djur och natur eller genom olika experiment";
    const txt = (q: string, t: number | null, f: number | null, p: number | null) => ({ questionText: q, pctTotal: t, pctFlicka: f, pctPojke: p });
    const dist = (q: string, sa: number | null, a: number | null) => ({ questionText: q, pctStronglyAgree: sa, pctAgree: a, pctNeither: null, pctDisagree: null, pctStronglyDisagree: null, pctDontKnow: null });

    it("uses only verified bars once the report has geometry (text rows merge questions and invent girls/boys)", () => {
      const NOJD = "jag är nöjd med mitt barns förskola.";
      const rows = mergeGenderSplits(
        [txt(Q2, 80, 75, 85), txt(NOJD, 94, 92, 96), txt(Q1, 71, 71, 71)],
        [{ questionText: Q2, total: 81, flicka: 76, pojke: 86 }],
        [Q1, Q2, NOJD],
        [dist(Q1, 14.3, 57.1), dist(Q2, 50, 31), dist(NOJD, 60, 34)],
      );
      deepEqual(rows, [txt(Q2, 81, 76, 86)]);
    });

    it("takes the total from the question's positive share when the chart has no total bar (2026)", () => {
      const rows = mergeGenderSplits([], [{ questionText: FULL, total: null, flicka: 88, pojke: 83 }], [SHORT], [dist(SHORT, 58.8, 26.5)]);
      deepEqual(rows, [txt(SHORT, 85, 88, 83)]);
    });

    it("uses text rows, under the report's wording, when there is no geometry and no distributions (before 2019)", () => {
      const rows = mergeGenderSplits([txt(FULL, 67, 76, 61)], [], [SHORT], []);
      deepEqual(rows, [txt(SHORT, 67, 76, 61)]);
    });

    it("keeps a total-only bar (small units) and ignores a bar for a question the report doesn't have", () => {
      const rows = mergeGenderSplits([], [{ questionText: Q1, total: 80, flicka: null, pojke: null }, { questionText: Q2, total: 70, flicka: 70, pojke: 70 }], [Q1], [dist(Q1, 50, 30)]);
      deepEqual(rows, [txt(Q1, 80, null, null)]);
    });

    it("keeps a bar for a question the means table garbled when its total matches that question's distribution", () => {
      const DIG = "mitt barn får använda digitala verktyg på ett sätt som stimulerar utveckling och lärande.";
      const GARBLED = "jag upplever att mitt barn får använda digitala 15 verktyg på ett sätt som stimulerar utveckling och";
      const DIST_Q = "jag upplever att mitt barn får använda digitala verktyg på ett sätt som stimulerar utveckling och lärande.";
      const rows = mergeGenderSplits(
        [],
        [{ questionText: DIG, total: 59, flicka: 63, pojke: 57 }, { questionText: DIG.replace("digitala", "analoga"), total: 11, flicka: null, pojke: null }],
        [GARBLED],
        [dist(DIST_Q, 14, 45)],
      );
      deepEqual(rows, [txt(DIST_Q, 59, 63, 57)]);
    });

    it("matches a chart that drops the leading \"Jag upplever att\" by the positive share", () => {
      const Q = "jag upplever att mitt barn får använda digitala verktyg på ett sätt som stimulerar utveckling och lärande.";
      const rows = mergeGenderSplits([], [{ questionText: Q.replace("jag upplever att ", ""), total: 33, flicka: 29, pojke: 38 }], [Q], [dist(Q, 10, 23.3)]);
      deepEqual(rows, [txt(Q, 33, 29, 38)]);
      // …also when the means table cut the question short (2023)
      const CUT = "jag upplever att mitt barn får använda digitala verktyg på ett sätt som stimulerar utveckling och";
      const cut = mergeGenderSplits([], [{ questionText: Q.replace("jag upplever att ", ""), total: 71, flicka: 78, pojke: 63 }], [CUT], [dist(CUT, 23.6, 47.1)]);
      deepEqual(cut, [txt(CUT, 71, 78, 63)]);
    });

    it("files one row per question", () => {
      const rows = mergeGenderSplits(
        [],
        [{ questionText: FULL, total: 85, flicka: 88, pojke: 83 }, { questionText: SHORT, total: 85, flicka: 88, pojke: 83 }],
        [SHORT],
        [],
      );
      equal(rows.length, 1);
    });
  });
});
