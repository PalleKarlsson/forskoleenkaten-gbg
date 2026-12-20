-- Migration: school/unit swapped in a few reports.
-- 2024: "Askims Domarringsväg 103 förskol.pdf" (name cut at ~32 chars) is the
-- school's own report and "Askims Domarringsväg 103 förskola Jollen.pdf" /
-- "…förskola, Silverpärlan.pdf" are units — they were stored the other way
-- round, so one school had several "school" reports.
-- 2021: Göteborgs Högre Samskola's report covering all four units (40 answers)
-- was stored as a unit, leaving the school without its own report.
BEGIN;

UPDATE pdf_reports SET report_type = 'school', unit_name = NULL
WHERE id IN (1559, 1578, 2625, 2752, 27995);

UPDATE pdf_reports AS pr SET report_type = 'unit', unit_name = v.name
FROM (VALUES
  (1560, 'Guldpärlan'),
  (1561, 'Silverpärlan'),
  (1579, 'Kotten 1-5 år'),
  (2626, 'Briggen'),
  (2627, 'Flotten'),
  (2628, 'Fregatten'),
  (2629, 'Jollen'),
  (2753, 'Färdigheten'),
  (2754, 'Möjligheten'),
  (2755, 'Nyfikenheten')
) AS v(id, name)
WHERE pr.id = v.id;

COMMIT;
