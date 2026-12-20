-- Migration: three preschools called "Trädet" had their years mixed up.
--  * Montessoriförskolan Trädet (1046) — parent co-op, Skäpplandsgatan 12,
--    Högsbo; units Nyckelpigan + Trollsländan. Its 2015 reports sat under
--    1035 and its 2025 reports under a separate "Trädet Montessori" (255).
--  * Kyrkans förskola Trädet (240) — Johannebergs församling, Walleriusgatan 1;
--    one unit "Trädet". Listed as "Förskolan Trädet" (1035) in 2020, 2022–24
--    and as "Trädets förskola" (under 1046) in 2021.
--  * 1035 keeps only the 2007–2009 "Trädet förskola" reports.
-- 240 was geocoded on Hisingen; Walleriusgatan 1 is in Johanneberg.
BEGIN;

UPDATE pdf_reports SET school_id = 1046 WHERE id IN (13497, 13498, 13499);           -- 2015
UPDATE pdf_reports SET school_id = 240  WHERE id IN (28033, 28034);                  -- 2021
UPDATE pdf_reports SET school_id = 240  WHERE school_id = 1035 AND year IN (2020, 2022, 2023, 2024);
UPDATE pdf_reports SET school_id = 1046 WHERE school_id = 255;                       -- 2025
UPDATE school_name_variants SET school_id = 1046 WHERE school_id = 255
  AND NOT EXISTS (SELECT 1 FROM school_name_variants v WHERE v.school_id = 1046
                  AND v.area_id = school_name_variants.area_id AND v.url_slug = school_name_variants.url_slug);
DELETE FROM school_name_variants WHERE school_id = 255;
DELETE FROM schools WHERE id = 255;

UPDATE schools SET address = 'Walleriusgatan 1', lat = 57.6915576, lng = 11.9799688 WHERE id = 240;
UPDATE schools SET address = 'Skäpplandsgatan 12' WHERE id = 1046 AND address IS NULL;

COMMIT;
