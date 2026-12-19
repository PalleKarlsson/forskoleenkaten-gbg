-- Migration: The 2021 site listed nine PDFs in two area folders. Keep the copy
-- in the area named in the file name ("…, Hisingen 1, Göteborg, GR.pdf") and
-- drop the cross-listed duplicate.
BEGIN;
CREATE TEMP TABLE dup_ids(id int) ON COMMIT DROP;
INSERT INTO dup_ids VALUES (28778),(28698),(28696),(28697),(27741),(28464),(28777),(28470),(28465);
DELETE FROM question_means      WHERE pdf_report_id IN (SELECT id FROM dup_ids);
DELETE FROM question_responses  WHERE pdf_report_id IN (SELECT id FROM dup_ids);
DELETE FROM gender_split        WHERE pdf_report_id IN (SELECT id FROM dup_ids);
DELETE FROM important_questions WHERE pdf_report_id IN (SELECT id FROM dup_ids);
DELETE FROM unit_means          WHERE pdf_report_id IN (SELECT id FROM dup_ids);
DELETE FROM report_metadata     WHERE pdf_report_id IN (SELECT id FROM dup_ids);
DELETE FROM pdf_reports         WHERE id IN (SELECT id FROM dup_ids);
COMMIT;
