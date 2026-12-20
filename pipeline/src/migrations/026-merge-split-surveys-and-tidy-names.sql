-- Migration: (1) 2007–09 preschools whose children's survey and parents'
-- survey ended up on two different schools ("Hyltevägen 1 förskola" barn vs
-- "Förskolan HYLTEVÄGEN 1" förälder, 2008) — merged, allowing a shared year
-- only when the categories differ. (2) More old street-name merges.
-- (3) Tidy ALL CAPS / stray-quote names.
BEGIN;

CREATE OR REPLACE FUNCTION merge_school(keep_id INT, remove_id INT) RETURNS VOID AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM pdf_reports a JOIN pdf_reports b ON a.year = b.year
             AND a.report_category IS NOT DISTINCT FROM b.report_category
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

SELECT merge_school(428, 15636);  -- Förskolan HYLTEVÄGEN 1 (2008 förälder) → Hyltevägen 1 förskola
SELECT merge_school(171, 15598);  -- Kompassg. 11 (2009 förälder) → Kompassgatan 11 förskola
SELECT merge_school(429, 8326);   -- Hyltevägen 51a (2007–09) → Hyltevägen 51 förskola
SELECT merge_school(7162, 15701); -- Balladgatans förskola (2009) → Förskolan BALLADGATAN (2007–08)

DROP FUNCTION merge_school(INT, INT);

UPDATE schools SET clean_name = 'Balladgatans förskola' WHERE id = 7162;
UPDATE schools SET clean_name = 'Förskolan Oxerödsgatan 6', address = 'Oxerödsgatan 6' WHERE id = 8422;
UPDATE schools SET clean_name = 'Förskola Fräntorpsgatan' WHERE id = 6919;
UPDATE schools SET clean_name = 'Förskola Karneolgatan' WHERE id = 7057;
UPDATE schools SET clean_name = 'Förskolan Duvan (Kärra-Rödbo)' WHERE id = 15718;

COMMIT;
