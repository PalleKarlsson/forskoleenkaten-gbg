-- Migration: in 2016–2018 every PDF in a school's folder is named
-- "Rapport_<name>.pdf" — the school's own report ("Rapport_Stjärnbåtsgatan 7
-- försko", name cut at ~32 chars) as well as one per unit. All were stored as
-- units, so the export picked the lowest-id report as "the school": e.g.
-- Stjärnbåtsgatan 7 (2018) showed unit "Hopp i land" (15 answers) instead of
-- the school report (44 answers).
--
-- Pick the school report per (school, year):
--   1. a report whose name (minus "Rapport_") equals the school's name or a
--      name variant, or is a ≥20-char prefix of one (truncated) — preferring
--      the current clean_name, then most respondents;
--   2. otherwise (abbreviated names like "St Fiskebäcksvägen 101") the report
--      with the most respondents, if it covers ≥80 % of the others combined.
-- "_empty" reports (no data) are ignored.
BEGIN;

CREATE TEMP TABLE cand ON COMMIT DROP AS
SELECT pr.id, pr.year, pr.school_id, rm.respondents AS r,
       lower(trim(regexp_replace(pr.unit_name, '^rapport_', '', 'i'))) AS n,
       lower(s.clean_name) AS clean
FROM pdf_reports pr
JOIN schools s ON s.id = pr.school_id
LEFT JOIN report_metadata rm ON rm.pdf_report_id = pr.id
WHERE pr.year BETWEEN 2016 AND 2018
  AND pr.report_type = 'unit'
  AND pr.unit_name ~* '^rapport_'
  AND pr.unit_name !~* '_empty$'
  AND NOT EXISTS (SELECT 1 FROM pdf_reports p2
                  WHERE p2.school_id = pr.school_id AND p2.year = pr.year AND p2.report_type = 'school');

ALTER TABLE cand ADD COLUMN name_match boolean, ADD COLUMN clean_match boolean;
UPDATE cand c SET
  clean_match = (c.clean = c.n OR (length(c.n) >= 20 AND c.clean LIKE c.n || '%')),
  name_match = EXISTS (
    SELECT 1 FROM school_name_variants v JOIN areas a ON a.id = v.area_id
    WHERE v.school_id = c.school_id AND a.year = c.year
      AND (lower(v.original_name) = c.n OR (length(c.n) >= 20 AND lower(v.original_name) LIKE c.n || '%')));
UPDATE cand SET name_match = true WHERE clean_match;

CREATE TEMP TABLE chosen ON COMMIT DROP AS
SELECT DISTINCT ON (school_id, year) id
FROM cand WHERE name_match
ORDER BY school_id, year, clean_match DESC, r DESC NULLS LAST, id;

INSERT INTO chosen
SELECT DISTINCT ON (c.school_id, c.year) c.id
FROM cand c
WHERE NOT EXISTS (SELECT 1 FROM cand m WHERE m.school_id = c.school_id AND m.year = c.year AND m.name_match)
  AND c.r IS NOT NULL
  AND c.r >= 0.8 * (SELECT COALESCE(sum(o.r), 0) FROM cand o
                    WHERE o.school_id = c.school_id AND o.year = c.year AND o.id <> c.id)
  AND (SELECT count(*) FROM cand o WHERE o.school_id = c.school_id AND o.year = c.year) > 1
ORDER BY c.school_id, c.year, c.r DESC;

UPDATE pdf_reports SET report_type = 'school', unit_name = NULL
WHERE id IN (SELECT id FROM chosen);

COMMIT;
