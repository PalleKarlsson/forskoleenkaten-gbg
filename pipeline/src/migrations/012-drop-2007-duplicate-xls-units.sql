-- Migration: in 2007 every private ("priv") unit is in two Excel files — the
-- city-wide "Förskola_tabell1_priv_2007.xls" and its district's
-- "<District> Förskola_tabell1_priv_2007.xls" — with the same unit tag (#T…).
-- Both were imported, so 219 schools listed the same unit twice with identical
-- numbers. Keep the lower id of each pair (values verified identical).
BEGIN;

CREATE TEMP TABLE dup ON COMMIT DROP AS
WITH t AS (
  SELECT id, year, school_id, report_category, substring(pdf_url FROM '#(T\d+)$') AS tag
  FROM pdf_reports
  WHERE pdf_url ~ '#T\d+$' AND report_type <> 'total'
)
SELECT b.id
FROM t a JOIN t b
  ON a.school_id = b.school_id AND a.year = b.year AND a.tag = b.tag
 AND a.report_category IS NOT DISTINCT FROM b.report_category AND a.id < b.id;

DELETE FROM question_means      WHERE pdf_report_id IN (SELECT id FROM dup);
DELETE FROM question_responses  WHERE pdf_report_id IN (SELECT id FROM dup);
DELETE FROM gender_split        WHERE pdf_report_id IN (SELECT id FROM dup);
DELETE FROM important_questions WHERE pdf_report_id IN (SELECT id FROM dup);
DELETE FROM unit_means          WHERE pdf_report_id IN (SELECT id FROM dup);
DELETE FROM report_metadata     WHERE pdf_report_id IN (SELECT id FROM dup);
DELETE FROM pdf_reports         WHERE id IN (SELECT id FROM dup);

COMMIT;
