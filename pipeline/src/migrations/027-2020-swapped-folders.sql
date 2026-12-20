-- Migration: 2020 reports the city filed in the wrong district folder, which
-- made three avdelningar look like preschools of their own.
--
--  * "GR-Göteborg-Smörslottsgatan 69-Draken/Räven_2020.pdf" sat under Västra
--    Göteborg område 2, but the PDF header compares them with
--    "Smörslottsgatan 69" — Draken and Räven are that preschool's units
--    (Rapport_Draken / Rapport_Räven in 2017–18). Smörslottsgatan is in the east.
--  * "GR-Göteborg-Hellstedtsgatan 3-Vattendroppen_2020.pdf" sat under Östra
--    Göteborg område 1, but Hellstedtsgatan 3 is in Majorna. Vattendroppen is a
--    unit of Karl Johansgatan 50 förskola (~200 m away), which has every year
--    2017–2026 except 2020.
--  * Smörslottsgatan 24 (2020, units Tallbacken/Skutan 2/Solbacken) is
--    Smörslottsgatan 22 förskola (2017–18, units Tallbacken/Skutan/Solbacken).
BEGIN;

CREATE OR REPLACE FUNCTION merge_school(keep_id INT, remove_id INT) RETURNS VOID AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM pdf_reports a JOIN pdf_reports b ON a.year = b.year
             WHERE a.school_id = keep_id AND b.school_id = remove_id
               AND a.report_type <> 'total' AND b.report_type <> 'total') THEN
    RAISE EXCEPTION 'schools % and % share a survey year', keep_id, remove_id;
  END IF;
  UPDATE pdf_reports SET school_id = keep_id WHERE school_id = remove_id;
  UPDATE pdf_reports SET parent_school_id = keep_id WHERE parent_school_id = remove_id;
  UPDATE school_name_variants SET school_id = keep_id
  WHERE school_id = remove_id
    AND NOT EXISTS (
      SELECT 1 FROM school_name_variants snv2
      WHERE snv2.school_id = keep_id AND snv2.area_id = school_name_variants.area_id AND snv2.url_slug = school_name_variants.url_slug
    );
  DELETE FROM school_name_variants WHERE school_id = remove_id;
  DELETE FROM schools WHERE id = remove_id;
END;
$$ LANGUAGE plpgsql;

-- Draken, Räven → units of Smörslottsgatan 69 förskola, Östra Göteborg område 1
UPDATE pdf_reports SET school_id = 4943, report_type = 'unit', unit_name = 'Draken', area_id = 100 WHERE id = 8784;
UPDATE pdf_reports SET school_id = 4943, report_type = 'unit', unit_name = 'Räven',  area_id = 100 WHERE id = 8785;

-- Vattendroppen → unit of Karl Johansgatan 50 förskola, Västra Göteborg område 2
UPDATE pdf_reports SET school_id = 169, report_type = 'unit', unit_name = 'Vattendroppen', area_id = 99 WHERE id = 8962;

UPDATE school_name_variants SET school_id = 4943 WHERE school_id IN (1603, 1842)
  AND NOT EXISTS (SELECT 1 FROM school_name_variants v WHERE v.school_id = 4943
                  AND v.area_id = school_name_variants.area_id AND v.url_slug = school_name_variants.url_slug);
UPDATE school_name_variants SET school_id = 169 WHERE school_id = 4475
  AND NOT EXISTS (SELECT 1 FROM school_name_variants v WHERE v.school_id = 169
                  AND v.area_id = school_name_variants.area_id AND v.url_slug = school_name_variants.url_slug);
DELETE FROM school_name_variants WHERE school_id IN (1603, 1842, 4475);
DELETE FROM schools WHERE id IN (1603, 1842, 4475)
  AND NOT EXISTS (SELECT 1 FROM pdf_reports r WHERE r.school_id = schools.id);

-- Smörslottsgatan 24 (2020) ← Smörslottsgatan 22 förskola (2007–09, 2017–18)
SELECT merge_school(4511, 4942);

DROP FUNCTION merge_school(INT, INT);

COMMIT;
