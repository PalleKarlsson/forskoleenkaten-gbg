-- Migration: Merge 2024 fristående schools (names truncated to ~32 chars on the
-- site, first crawled in Dec 2026) and a few older duplicates into canonical ids.
BEGIN;

CREATE OR REPLACE FUNCTION merge_school(keep_id INT, remove_id INT) RETURNS VOID AS $$
BEGIN
  -- Move reports
  UPDATE pdf_reports SET school_id = keep_id WHERE school_id = remove_id;
  UPDATE pdf_reports SET parent_school_id = keep_id WHERE parent_school_id = remove_id;
  -- Move name variants (skip if area_id+url_slug already exists for keep_id)
  UPDATE school_name_variants SET school_id = keep_id
  WHERE school_id = remove_id
    AND NOT EXISTS (
      SELECT 1 FROM school_name_variants snv2
      WHERE snv2.school_id = keep_id AND snv2.area_id = school_name_variants.area_id AND snv2.url_slug = school_name_variants.url_slug
    );
  DELETE FROM school_name_variants WHERE school_id = remove_id;
  -- Delete school
  DELETE FROM schools WHERE id = remove_id;
END;
$$ LANGUAGE plpgsql;

SELECT merge_school(204, 15763);   -- Backa Pastorat förskolor → Backa pastorat
SELECT merge_school(2885, 15764);  -- Creative Kids → Creative Kids Preschool
SELECT merge_school(1041, 15769);  -- Föräldrakooperativet Barnlåten
SELECT merge_school(218, 15770);   -- Föräldrakooperativet förskolan G[iraffen] (truncated)
SELECT merge_school(6397, 15771);  -- Föräldrakooperativet Helge i Hel[ge] → Helge
SELECT merge_school(4294, 15772);  -- Föräldrakooperativet Johannesgår[den]
SELECT merge_school(211, 15773);   -- Föräldrakooperativet Ladan → Förskolan Ladan
SELECT merge_school(7199, 15774);  -- Föräldrakooperativet Linbråkan → Linbråkan
SELECT merge_school(6341, 15766);  -- Föreningen Tuvegranen → Förskolan Tuvegranen
SELECT merge_school(6341, 15645);  -- Tuvegranen (2008)
SELECT merge_school(2692, 15767);  -- Förskolan Fisken → Fisken
SELECT merge_school(5510, 15768);  -- Förskolan I Ur och Skur Lilla Ho[lm] → Lilla Holm
SELECT merge_school(5510, 15654);  -- Lilla Holms förskola (2008)
SELECT merge_school(206, 15765);   -- Fristående förskolan Villa Ramne[backen]
SELECT merge_school(206, 5541);    -- Villa Ramnebacken (2007-2015)
SELECT merge_school(238, 15776);   -- Kooperativa Förskolan Liljan eko[nomisk förening]
SELECT merge_school(238, 1064);    -- Kooperativa förskolan Liljan (2022-2023)

DROP FUNCTION merge_school(INT, INT);

COMMIT;
