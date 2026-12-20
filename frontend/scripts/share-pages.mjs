// Post-build: one tiny static page per preschool at /f/<schoolId>/ so a shared
// link gets a preview (Open Graph) with the preschool's own name and score —
// the app itself uses hash routes, which link previews can't see. The page
// forwards to the app (/#/school/<reportId>, or ?r=<reportId> when the link
// was shared from a specific year).
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const SITE = "https://www.forskoleenkaten-gbg.se";
const dist = join(dirname(fileURLToPath(import.meta.url)), "..", "dist");
const index = JSON.parse(readFileSync(join(dist, "data", "index.json"), "utf8"));

const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const num = (v) => v.toFixed(2).replace(".", ",");

// Latest year with a report per school
const latest = new Map();
for (const s of index.schools) {
  if (!s.reportId) continue;
  const cur = latest.get(s.id);
  if (!cur || s.year > cur.year) latest.set(s.id, s);
}

let n = 0;
for (const s of latest.values()) {
  const max = (s.scale ?? "1-5").split("-")[1];
  const title = `${s.name} – Förskoleenkäten Göteborg`;
  const desc =
    s.avgMean != null
      ? `Vårdnadshavarenkäten ${s.year}: snitt ${num(s.avgMean)} av ${max}` +
        (s.respondents ? ` (${s.respondents} svar)` : "") +
        ". Se alla år, frågor och jämförelser."
      : `Resultat från vårdnadshavarenkäten för ${s.name}, ${s.areaName}.`;
  const appUrl = `/#/school/${s.reportId}`;
  const html = `<!doctype html>
<html lang="sv">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Förskoleenkäten Göteborg">
<meta property="og:locale" content="sv_SE">
<meta property="og:title" content="${esc(s.name)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${SITE}/f/${s.id}/">
<meta property="og:image" content="${SITE}/og-image.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<link rel="canonical" href="${SITE}/f/${s.id}/">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<meta http-equiv="refresh" content="0; url=${appUrl}">
<script>var r=/[?&]r=(\\d+)/.exec(location.search);location.replace(r?"/#/school/"+r[1]:${JSON.stringify(appUrl)});</script>
</head>
<body><p><a href="${appUrl}">${esc(s.name)}</a></p></body>
</html>
`;
  const dir = join(dist, "f", String(s.id));
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "index.html"), html);
  n++;
}
console.log(`share pages: ${n} written to dist/f/`);
