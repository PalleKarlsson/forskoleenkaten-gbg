-- Migration: 2020/2021 crawls shortened address ranges ('Standargatan 10' for
-- 'Standargatan 10-12', 2021 dropped the hyphen: 'Hackspettsgatan 17' for '1-7'),
-- creating one-year duplicates. Same street + consistent range + nearby coords.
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

SELECT merge_school(295, 15455);   -- Dimvädersgatan 15 (2021) → 1-5
SELECT merge_school(4761, 15429);  -- Fyrmästaregången 68 35 år (2021) → 6-8
SELECT merge_school(4761, 4241);   -- Fyrmästaregången 6 (2020) → 6-8
SELECT merge_school(460, 15459);   -- Grållekroksvägen 48 (2021) → 4(-8)
SELECT merge_school(778, 15457);   -- Annas Gård 68 (2021) → 6-8
SELECT merge_school(778, 4427);    -- Annas Gård 6 (2020) → 6-8
SELECT merge_school(121, 15430);   -- Hackspettsgatan 17 (2021) → 1-7
SELECT merge_school(629, 15456);   -- Kålhagen 37 (2021) → 3-7
SELECT merge_school(629, 302);     -- Kålhagen 3-5 (2025) → 3-7
SELECT merge_school(273, 15453);   -- Mildvädersgatan 37 (2021) → 3-7
SELECT merge_school(273, 4897);    -- Mildvädersgatan 3 (2017-2020) → 3-7
SELECT merge_school(4988, 15460);  -- Utbyvägen 111 (2021)
SELECT merge_school(670, 343);     -- Wieselgrensgatan 11 (2025) → 11 A
SELECT merge_school(789, 461);     -- Jydeklovan 2 Brännö (2025) → Jydeklovan 2
SELECT merge_school(1923, 2936);   -- Föräldrarkooperativet Sagolunden (2022)
SELECT merge_school(1923, 15571);  -- Sagolunden (2007/08, 2024)
SELECT merge_school(267, 4314);    -- Höstvädersgatan 51 (2020) → 51-57
SELECT merge_school(357, 4489);    -- Kalendervägen 15 (2020) → 15-17
SELECT merge_school(690, 4494);    -- Kummingatan 128 (2020) → 128-130
SELECT merge_school(190, 4460);    -- Standargatan 10 (2020) → 10-12
SELECT merge_school(2538, 4476);   -- Bergsgårdsgärdet 39 (3 (2020) → 39 (3-5 år)
SELECT merge_school(4570, 4477);   -- Bergsgårdsgärdet 54 (1 (2020) → 54 (1-2 år)
SELECT merge_school(1144, 4319);   -- Långströmsgatan 32 (2020) → 32-34
SELECT merge_school(367, 4500);    -- Måns Bryntessonsgatan 10 (2020) → 10-12
SELECT merge_school(4935, 4266);   -- Prästgårdsängen 2 (2020) → 2-6
SELECT merge_school(235, 1060);    -- Grodden vid Slottsskogen föräldrakooperativ (2023)

DROP FUNCTION merge_school(INT, INT);
COMMIT;
