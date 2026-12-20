-- Migration: preschools that appear in 2007–2009 under an older spelling
-- ("Förskolan Januarigatan 5", "Karlagatan 10", "Bergsgårdsgärd.93") and from
-- 2015 on under their street address ("Januarigatan 5 förskola") were two
-- separate schools, so neither page showed the full history. Matched on the
-- address stem plus geocodes ≤ 60 m apart; no pair shares a survey year.
BEGIN;

CREATE OR REPLACE FUNCTION merge_school(keep_id INT, remove_id INT) RETURNS VOID AS $$
BEGIN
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

SELECT merge_school(4752, 6035);   -- Amiralitetsgatan 19 → Amiralitetsgatan 19 B förskola
SELECT merge_school(708, 15660);   -- Förskolan Annandagsgatan 1
SELECT merge_school(354, 15662);   -- Förskolan Edwin Ahlqvists Väg 55
SELECT merge_school(391, 15666);   -- Förskolan Januarigatan 5
SELECT merge_school(4966, 15667);  -- Förskolan Julianska Gatan 8
SELECT merge_school(359, 15671);   -- Förskolan Kanngjutaregatan 1
SELECT merge_school(361, 15672);   -- Förskolan Knivsmedsgatan 2
SELECT merge_school(367, 15674);   -- Förskolan Måns Bryntessonsgatan 10-12
SELECT merge_school(366, 15673);   -- Förskolan Minutgatan 4
SELECT merge_school(376, 15676);   -- Förskolan Vallareleden 24
SELECT merge_school(4990, 15677);  -- Förskolan Varnhemsgatan 2
SELECT merge_school(4765, 15599);  -- Jungmansgatan 55 → Jungmansgatan 55 B förskola
SELECT merge_school(124, 8218);    -- Karlagatan 10 → Karlagatan 10 B förskola
SELECT merge_school(130, 6971);    -- Lasarettsgatan 7 → Lasarettsgatan 7 A förskola
SELECT merge_school(139, 8213);    -- Prästgårdsgatan 44 → Prästgårdsgatan 44 B förskola
SELECT merge_school(150, 5969);    -- Torpagatan 20 → Torpagatan 20 A förskola
SELECT merge_school(4960, 15663);  -- Förskolan Fjällbo Park 13-15 → Fjällbo Park 13 förskola
SELECT merge_school(192, 6024);    -- Styrmansgatan 13B → Styrmansgatan 13 förskola
SELECT merge_school(348, 5928);    -- Bergsgårdsgärd.93 → Bergsgårdsgärdet 93 förskola
SELECT merge_school(426, 6049);    -- Hagens Kapellväg → Hagens Kapellväg 4 förskola
SELECT merge_school(426, 8305);    -- Enhet Hagenskolan, Hagens Kapellväg (2007)
SELECT merge_school(417, 8327);    -- Askims Domaringsväg → Askims Domarringsväg 103 förskola
SELECT merge_school(15452, 6645);  -- Hakefjordsgatan → Hakefjordsgatan 119 förskola

DROP FUNCTION merge_school(INT, INT);
COMMIT;
