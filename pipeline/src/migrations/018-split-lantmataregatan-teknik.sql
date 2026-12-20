-- Migration: "Lantmätaregatan 21 Teknik förskola" (units Innovatörerna,
-- Konstruktörerna, Problemlösarna; 2018 and 2020) is a separate preschool in
-- the same building as "Lantmätaregatan 21 förskola" (Fjärilen, Honungen,
-- Humlan). Both were keyed by the shared address, so 2020 had two school
-- reports for one school and 2018 showed the Teknik units as units of the other.
BEGIN;

INSERT INTO schools (clean_name, address, lat, lng)
SELECT 'Lantmätaregatan 21 Teknik förskola', NULL, lat, lng FROM schools WHERE id = 4730;

UPDATE pdf_reports SET school_id = (SELECT id FROM schools WHERE clean_name = 'Lantmätaregatan 21 Teknik förskola')
WHERE id IN (9896, 9897, 9898, 9899, 8203, 8204, 8205, 8206);

UPDATE pdf_reports SET report_type = 'school', unit_name = NULL WHERE id = 9898;

UPDATE school_name_variants SET school_id = (SELECT id FROM schools WHERE clean_name = 'Lantmätaregatan 21 Teknik förskola')
WHERE id IN (52, 3497);

COMMIT;
