/**
 * The little HTML reading the crawler needs: links, and year hints in the
 * site's year navigation.
 */
import { parseDocument } from "htmlparser2";
import { findAll, findOne, getAttributeValue, textContent } from "domutils";
import type { Element } from "domhandler";

const hasClass = (el: Element, ...names: string[]) =>
  (getAttributeValue(el, "class") ?? "").split(/\s+/).some((c) => names.includes(c));
const attr = (el: Element, name: string) => getAttributeValue(el, name) ?? "";
const elements = (html: string, test: (el: Element) => boolean) => findAll(test, parseDocument(html).children);

export interface Link {
  name: string;
  href: string;
}

/** Every <a> with both an href and a label. */
export function parseLinks(html: string): Link[] {
  const links: Link[] = [];
  for (const el of elements(html, (e) => e.name === "a")) {
    const href = attr(el, "href");
    // Since the 2026 redesign, links wrap the label in a span next to a
    // "N rapporter" count / "PDF" badge — prefer the label span when present.
    const labelEl = findOne((e) => hasClass(e, "survey-link__text", "file-link__name"), el.children);
    const name = textContent(labelEl ?? el).replace(/\s+/g, " ").trim();
    if (name && href) links.push({ name, href });
  }
  return links;
}

/**
 * Survey years a page points to: openPage(2024) / ?Kat=2024 click handlers,
 * plain-year .ImageYearText labels and, with fromLinks, kat=2024 hrefs.
 */
export function yearHints(html: string, { fromLinks = false } = {}): number[] {
  const years: number[] = [];
  for (const el of elements(html, () => true)) {
    if (fromLinks && el.name === "a") {
      const match = attr(el, "href").match(/kat=(\d{4})/);
      if (match) years.push(parseInt(match[1], 10));
    }
    const onclick = getAttributeValue(el, "onclick");
    if (onclick !== undefined) {
      const m1 = onclick.match(/openPage\((\d{4})\)/);
      if (m1) years.push(parseInt(m1[1], 10));
      const m2 = onclick.match(/Kat=(\d{4})/);
      if (m2) years.push(parseInt(m2[1], 10));
    }
    if (hasClass(el, "ImageYearText", "ImageYearTextArkiv")) {
      const m = textContent(el).trim().match(/^(\d{4})$/);
      if (m) years.push(parseInt(m[1], 10));
    }
  }
  return years;
}
