import { test } from "node:test";
import assert from "node:assert/strict";
import { parseLinks, yearHints } from "../src/html.js";

test("parseLinks reads plain links and decodes entities", () => {
  const html = `<a href="ListEnkater.aspx?kat=2024%5cBARN">  Centrum
      1 </a><a href='2026/X/Tindra lek &amp; lärande.pdf'>Tindra &amp; co</a><a href="#">  </a><a>no href</a>`;
  assert.deepEqual(parseLinks(html), [
    { name: "Centrum 1", href: "ListEnkater.aspx?kat=2024%5cBARN" },
    { name: "Tindra & co", href: "2026/X/Tindra lek & lärande.pdf" },
  ]);
});

test("parseLinks prefers the 2026 label span over the badge text", () => {
  const html = `<a href="a"><span class="survey-link__text">Centrum 1</span><span class="badge">12 rapporter</span></a>
    <a href="b.pdf" class="file-link"><span class="x file-link__name">Danska Vägen 61 förskola</span><span>PDF</span></a>`;
  assert.deepEqual(parseLinks(html).map((l) => l.name), ["Centrum 1", "Danska Vägen 61 förskola"]);
});

test("yearHints finds click handlers, year labels and, optionally, kat= links", () => {
  const html = `<div onclick="openPage(2024)"></div><img onclick="window.open('ListEnkater.aspx?Kat=2023')">
    <span class="ImageYearText">2022</span><span class="ImageYearTextArkiv"> 2009 </span><span class="ImageYearText">Arkiv</span>
    <a href="ListEnkater.aspx?kat=2026%5cX">2026</a>`;
  assert.deepEqual(yearHints(html).sort(), [2009, 2022, 2023, 2024]);
  assert.deepEqual(yearHints(html, { fromLinks: true }).sort(), [2009, 2022, 2023, 2024, 2026]);
});
