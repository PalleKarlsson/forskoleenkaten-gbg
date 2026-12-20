/**
 * Shared helpers for school dedup — used by crawler and parser.
 */
import { query } from "./db.js";
import { computeCleanName, extractAddress } from "./normalize.js";

/**
 * Find or create a school, maintaining dedup by COALESCE(address, clean_name).
 * Records the name variant in school_name_variants for crawler matching.
 * Returns the canonical school_id.
 */
export async function findOrCreateSchool(
  originalName: string,
  urlSlug: string,
  areaId: number,
): Promise<number> {
  const cleanName = computeCleanName(originalName);
  const address = extractAddress(cleanName);
  const dedupKey = address || cleanName;

  // 1. Check school_name_variants for existing mapping
  const variantResult = await query(
    `SELECT school_id FROM school_name_variants WHERE area_id = $1 AND url_slug = $2`,
    [areaId, urlSlug],
  );
  if (variantResult.rows.length > 0) {
    return variantResult.rows[0].school_id;
  }

  // 2. Look up schools by dedup key
  let schoolId: number;
  let schoolResult = await query(
    `SELECT id FROM schools WHERE LOWER(COALESCE(address, clean_name)) = LOWER($1)`,
    [dedupKey],
  );

  // 2b. Geocoded schools get an address that becomes their dedup key, so a
  // name-only key never matches them again. Fall back to an exact match on the
  // clean name or a previously seen name variant (most recently reported first).
  if (schoolResult.rows.length === 0 && !address) {
    schoolResult = await query(
      `SELECT s.id
         FROM schools s
        WHERE LOWER(s.clean_name) = LOWER($1)
           OR EXISTS (SELECT 1 FROM school_name_variants v
                       WHERE v.school_id = s.id AND LOWER(v.original_name) = LOWER($2))
        ORDER BY (SELECT MAX(year) FROM pdf_reports r WHERE r.school_id = s.id) DESC NULLS LAST
        LIMIT 1`,
      [cleanName, originalName],
    );
  }

  if (schoolResult.rows.length > 0) {
    schoolId = schoolResult.rows[0].id;
    // Update clean_name if current one is longer (more descriptive)
    await query(
      `UPDATE schools SET clean_name = $1 WHERE id = $2 AND LENGTH($1) > LENGTH(clean_name)`,
      [cleanName, schoolId],
    );
  } else {
    // 3. Insert new school
    const insertResult = await query(
      `INSERT INTO schools (clean_name, address) VALUES ($1, $2) RETURNING id`,
      [cleanName, address],
    );
    schoolId = insertResult.rows[0].id;
  }

  // 4. Record variant
  await query(
    `INSERT INTO school_name_variants (school_id, original_name, url_slug, area_id)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (area_id, url_slug) DO UPDATE SET school_id = $1, original_name = $2`,
    [schoolId, originalName, urlSlug, areaId],
  );

  return schoolId;
}

/**
 * Index of the "-" that separates school from unit in a 2020 file name, or -1.
 * Hyphens inside a house-number range ("Prästgårdsängen 2-6", "1- 5 år") or
 * inside parentheses ("Bergsgårdsgärdet 54 (1-2 år)") belong to the name.
 */
export function schoolUnitSeparator(s: string): number {
  let depth = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === "(") depth++;
    else if (c === ")") depth = Math.max(0, depth - 1);
    else if (c === "-" && depth === 0) {
      const inRange = /\d/.test(s[i - 1] ?? "") && /^\s?\d/.test(s.slice(i + 1));
      if (!inRange) return i;
    }
  }
  return -1;
}
