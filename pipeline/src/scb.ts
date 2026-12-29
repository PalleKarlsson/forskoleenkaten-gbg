/**
 * SCB's open register of preschools (Förskolor 2025), Gothenburg only.
 * Used to geocode schools and to show preschools that have no survey results.
 */
import { execSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = join(__dirname, "../../data");
const GPKG_PATH = join(DATA_DIR, "forskolor_2025.gpkg");
const ZIP_URL = "https://www.scb.se/contentassets/51c8cfbe88a94a36927ad34618e636b9/forskolor_2025_sweref2.zip";

export interface ScbEntry {
  firma: string;
  foretag: string;
  address: string;
  lat: number;
  lng: number;
  /** false for the municipality's own preschools (Göteborgs kommun) */
  fristaende: boolean;
}

/** Load the register, downloading the GeoPackage on first use. */
export async function loadScbData(): Promise<ScbEntry[]> {
  // Download if needed
  if (!existsSync(GPKG_PATH)) {
    console.log("Downloading SCB preschool geodata...");
    mkdirSync(DATA_DIR, { recursive: true });
    const zipPath = join(DATA_DIR, "forskolor_2025.zip");
    execSync(`curl -sL '${ZIP_URL}' -o '${zipPath}'`);
    execSync(`unzip -o '${zipPath}' -d '${DATA_DIR}'`);
    // The extracted file has a Swedish name
    const extracted = join(DATA_DIR, "Förskolor_2025_sweref.gpkg");
    if (existsSync(extracted) && extracted !== GPKG_PATH) {
      execSync(`mv '${extracted}' '${GPKG_PATH}'`);
    }
  }

  // Read via python (sqlite3 with binary geometry parsing + pyproj for coordinate conversion)
  const script = `
import sqlite3, struct, json, sys
from pyproj import Transformer
t = Transformer.from_crs('EPSG:3006', 'EPSG:4326', always_xy=True)
conn = sqlite3.connect(sys.argv[1])
cur = conn.cursor()
cur.execute("""
    SELECT Firmabenämning, Företagsnamn, Besöksadress, geom
    FROM "Förskolor_2025_sweref"
    WHERE Kommun = '1480'
""")
results = []
for r in cur.fetchall():
    geom = r[3]
    flags = geom[3]
    envelope_type = (flags >> 1) & 0x07
    header_size = 8
    if envelope_type == 1:
        wkb_offset = header_size + 32
    else:
        wkb_offset = header_size
    wkb = geom[wkb_offset:]
    byte_order = wkb[0]
    fmt = '<dd' if byte_order == 1 else '>dd'
    x, y = struct.unpack(fmt, wkb[5:21])
    lng, lat = t.transform(x, y)
    results.append({"firma": r[0] or "", "foretag": r[1] or "", "address": r[2] or "", "lat": round(lat, 7), "lng": round(lng, 7), "fristaende": "GÖTEBORGS KOMMUN" not in (r[1] or "").upper()})
print(json.dumps(results))
`;
  const output = execSync(`python3 -c '${script.replace(/'/g, "'\\''")}' '${GPKG_PATH}'`, {
    maxBuffer: 10 * 1024 * 1024,
  });

  return JSON.parse(output.toString()) as ScbEntry[];
}

const SMALL_WORDS = new Set(["i", "och", "på", "av", "för", "vid", "med"]);

/**
 * A register name in the survey's style: "FÖRSKOLA DANSKA VÄGEN 61" →
 * "Danska Vägen 61 förskola"; all-caps names title-cased; legal form
 * ("EK. FÖR.", "ekonomisk förening", "AB") dropped.
 */
export function registryDisplayName(raw: string): string {
  let s = raw
    .trim()
    .replace(/[,\s]+(ek\.?\s*f(ör|ö)r?(ening)?\.?|ekonomisk\s+förening|ab|hb)\s*$/iu, "")
    .trim();
  if (s === s.toUpperCase()) {
    s = s
      .toLowerCase()
      .split(/\s+/)
      .map((w, i) => (i > 0 && SMALL_WORDS.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
      .join(" ");
    const municipal = s.match(/^Förskola\s+(.+)$/u);
    if (municipal) s = `${municipal[1]} förskola`;
  }
  return s;
}
