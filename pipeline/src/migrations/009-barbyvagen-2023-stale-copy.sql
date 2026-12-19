-- Migration: the 2023 folder for Bärbyvägen 24 still contained the 2022 report
-- ("…Bärbyvägen 24.pdf", year columns 2022/2021/2020); the real 2023 school
-- report is "…Bärbyvägen 24 förskola.pdf", which was misread as a unit named
-- "förskola". Found by validate-export (GR column inconsistent in 2023).
BEGIN;
DELETE FROM question_means      WHERE pdf_report_id = 3442;
DELETE FROM question_responses  WHERE pdf_report_id = 3442;
DELETE FROM gender_split        WHERE pdf_report_id = 3442;
DELETE FROM important_questions WHERE pdf_report_id = 3442;
DELETE FROM unit_means          WHERE pdf_report_id = 3442;
DELETE FROM report_metadata     WHERE pdf_report_id = 3442;
DELETE FROM pdf_reports         WHERE id = 3442;
UPDATE pdf_reports SET report_type = 'school', unit_name = NULL WHERE id = 3441;
COMMIT;
