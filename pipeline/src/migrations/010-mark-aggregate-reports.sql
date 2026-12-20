-- Migration: city/district summary reports were stored as if they were
-- preschools (or units of one), so they showed up in the list and on school
-- pages — e.g. "Hela Göteborg" (2007–09), "Enskilda förskolor Askim" (2007),
-- the 2015 district totals, and the 2015–18 city-wide summary PDFs that the
-- crawler filed as a "unit" of whichever school folder held them (giving
-- Bergsgårdsgärdet 39 12 923 respondents in 2017). Mark them report_type =
-- 'total'; export skips totals.
BEGIN;

-- 2015–2018 city-wide summaries under …/2__RAPPORTER/
UPDATE pdf_reports SET report_type = 'total'
WHERE year BETWEEN 2015 AND 2018
  AND pdf_url ~* '/2__RAPPORTER/(Rapport%20F%c3%b6rskola%20\d{4}|Sammanfattande%20rapport[^/]*)\.pdf$';

-- 2007–2009 aggregates (Excel era) and 2015 district totals
UPDATE pdf_reports pr SET report_type = 'total'
FROM schools s, areas a
WHERE s.id = pr.school_id AND a.id = pr.area_id
  AND (
        s.clean_name ~* '^(hela göteborg$|enskilda förskolor |för.ld\w*_förskola_rapport)'
     OR (pr.year < 2010 AND s.clean_name IN ('Centrum', 'Lundby'))
     OR a.name = 'Kommunala verksamheter'
  );

COMMIT;
