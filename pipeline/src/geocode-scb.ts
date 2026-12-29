/**
 * Geocode missing schools using SCB's open geodata for preschools.
 * Downloads the SCB preschool GeoPackage and fuzzy-matches school names
 * against company/organization names in the Gothenburg area.
 *
 * Run: npm run geocode:scb
 * Refine existing coordinates: npm run geocode:scb -- --refine
 */
import "dotenv/config";
import { loadScbData, type ScbEntry } from "./scb.js";
import { query, ensureSchema } from "./db.js";
import pool from "./db.js";

/** Normalize a name for fuzzy matching */
function normalizeName(s: string): string {
  return s
    .toLowerCase()
    .replace(/[,.\-_]/g, " ")
    .replace(/\b(förskola|förskolan|föräldrakooperativ|föräldrakooperativet|ek\.?\s*för\.?|ekonomisk\s+förening|ab|hb)\b/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Normalize a street address for matching */
function normalizeAddress(s: string): string {
  return s
    .toLowerCase()
    .replace(/\b(förskola|förskolan?)\b/gi, "")
    .replace(/\.pdf$/i, "")
    .replace(/[,.\-_]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}


const refineMode = process.argv.includes("--refine");

function buildScbLookups(scbData: ScbEntry[]) {
  const scbByName = new Map<string, ScbEntry>();
  const scbByAddress = new Map<string, ScbEntry>();

  for (const entry of scbData) {
    for (const nameField of [entry.firma, entry.foretag]) {
      if (!nameField) continue;
      const key = normalizeName(nameField);
      if (key.length >= 4 && !scbByName.has(key)) {
        scbByName.set(key, entry);
      }
    }
    if (entry.address) {
      const addrKey = normalizeAddress(entry.address);
      if (!scbByAddress.has(addrKey)) {
        scbByAddress.set(addrKey, entry);
      }
    }
  }

  return { scbByName, scbByAddress };
}

function findScbMatch(
  name: string,
  scbByName: Map<string, ScbEntry>,
  scbByAddress: Map<string, ScbEntry>,
): { match: ScbEntry; matchType: string } | null {
  const schoolNorm = normalizeName(name);

  // Strategy 1: Exact normalized name match
  let scbMatch = scbByName.get(schoolNorm);
  if (scbMatch) return { match: scbMatch, matchType: "name" };

  // Strategy 2: Name with förskola/förskolan suffix variations
  for (const suffix of [" förskola", " förskolan"]) {
    scbMatch = scbByName.get(normalizeName(name + suffix));
    if (scbMatch) return { match: scbMatch, matchType: "name+suffix" };
  }

  // Strategy 3: Match our school name (which is often a street address) against SCB addresses
  const addrNorm = normalizeAddress(name);
  scbMatch = scbByAddress.get(addrNorm);
  if (scbMatch) return { match: scbMatch, matchType: "address" };

  // Strategy 4: Strip "förskola" from our name and match as address
  const stripped = name.replace(/\s*(förskolan?)\s*$/i, "").trim();
  if (stripped !== name) {
    scbMatch = scbByAddress.get(normalizeAddress(stripped));
    if (scbMatch) return { match: scbMatch, matchType: "stripped-address" };
  }

  return null;
}

async function main() {
  await ensureSchema();

  const scbData = await loadScbData();
  console.log(`Loaded ${scbData.length} Gothenburg preschools from SCB.\n`);

  const { scbByName, scbByAddress } = buildScbLookups(scbData);

  if (refineMode) {
    console.log("=== Refine mode: updating all matched schools with SCB coordinates ===\n");

    const all = await query<{ id: number; clean_name: string; lat: number | null; lng: number | null }>(
      `SELECT id, clean_name, lat, lng FROM schools ORDER BY clean_name`,
    );

    let refined = 0;
    let alreadyCorrect = 0;
    let noMatch = 0;

    for (const row of all.rows) {
      const result = findScbMatch(row.clean_name, scbByName, scbByAddress);
      if (!result) { noMatch++; continue; }

      const { match, matchType } = result;

      // Skip if coordinates already match SCB
      if (row.lat !== null && Math.abs(row.lat - match.lat) < 0.0001 && Math.abs(row.lng! - match.lng) < 0.0001) {
        alreadyCorrect++;
        continue;
      }

      await query(
        `UPDATE schools SET lat = $1, lng = $2 WHERE id = $3`,
        [match.lat, match.lng, row.id],
      );
      const oldCoords = row.lat !== null ? `(${row.lat}, ${row.lng})` : "(none)";
      console.log(`[${matchType}] ${row.clean_name}: ${oldCoords} -> (${match.lat}, ${match.lng}) via ${match.firma || match.foretag} (${match.address})`);
      refined++;
    }

    console.log(`\nDone. Refined: ${refined}, Already correct: ${alreadyCorrect}, No SCB match: ${noMatch}`);
  } else {
    // Original mode: only fill in missing coordinates
    const missing = await query(
      `SELECT s.id, s.clean_name
       FROM schools s
       WHERE s.lat IS NULL
       ORDER BY s.clean_name`,
    );

    console.log(`${missing.rows.length} unique school names without coordinates.\n`);

    let matched = 0;
    let unmatched = 0;

    for (const row of missing.rows) {
      const result = findScbMatch(row.clean_name, scbByName, scbByAddress);

      if (result) {
        const { match, matchType } = result;
        await query(
          `UPDATE schools SET lat = $1, lng = $2 WHERE id = $3`,
          [match.lat, match.lng, row.id],
        );
        console.log(`[${matchType}] ${row.clean_name} -> ${match.firma || match.foretag} (${match.address}) = ${match.lat}, ${match.lng}`);
        matched++;
      } else {
        unmatched++;
      }
    }

    console.log(`\nDone. Matched: ${matched}, Unmatched: ${unmatched}`);
  }

  await pool.end();
}

main().catch((err) => {
  console.error("Failed:", err);
  process.exit(1);
});
