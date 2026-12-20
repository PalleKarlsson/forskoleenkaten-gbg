-- Migration: 2020 file names are "GR-Göteborg-<area>-<school>-<unit>_2020.pdf",
-- and the crawler split on the first "-" after the area. Schools whose name
-- itself has a hyphen ("Prästgårdsängen 2-6", "Kålhagen 3-7",
-- "Bergsgårdsgärdet 54 (1-2 år)") came out as units named "6", "7-Planeten",
-- "2 år)-Solrosen" — and the school report itself as a unit named "6", so the
-- index showed a unit's numbers for the school.
BEGIN;

-- The school's own report: unit name is only the tail of the house-number range
UPDATE pdf_reports pr SET report_type = 'school', unit_name = NULL
WHERE pr.year = 2020 AND pr.report_type = 'unit'
  AND pr.unit_name ~ '^(\d+|\d+ år\))$'
  AND NOT EXISTS (SELECT 1 FROM pdf_reports p2
                  WHERE p2.school_id = pr.school_id AND p2.year = 2020 AND p2.report_type = 'school');

-- Units: drop the "8-" / "2 år)-" prefix
UPDATE pdf_reports SET unit_name = regexp_replace(unit_name, '^(\d+|\d+ år\))-', '')
WHERE year = 2020 AND report_type = 'unit' AND unit_name ~ '^(\d+|\d+ år\))-';

COMMIT;
