-- Migration: 2007–09 preschools filed under a street-only name
-- ("Lisa Sass Gata förskola", "Förskolan Förstamajgatan 28", "Nymislgatan")
-- that are the later "<street> <no> förskola" — the 2009 entry had no
-- coordinates and the later school had a gap in 2008/2009. Only unambiguous
-- streets (one later preschool); merge_school() refuses overlapping years.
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

SELECT merge_school(349, 15627);  -- Beväringsgatans förskola (2008) → Beväringsgatan 3 förskola
SELECT merge_school(350, 15655);  -- Bollplansgatan Knipared (2009) → Bollplansgatan 2 förskola
SELECT merge_school(380, 5941);   -- Bredfjällsg. 72 (2008–09) → Bredfjällsgatan 72 förskola
SELECT merge_school(6886, 15661); -- Förskolan Aprilgatan 2-4 (2009) → Aprilgatans förskola (2007–08)
SELECT merge_school(8175, 15664); -- Förskolan Förländegatan 3 (2009) → Förländegatans förskola (2007–08)
SELECT merge_school(384, 15665);  -- Förskolan Förstamajgatan 28 (2009) → Förstamajgatan 28 förskola
SELECT merge_school(384, 6896);   -- Förstamajgatans förskola (2007–08)
SELECT merge_school(411, 15675);  -- Förskolan Tideräkningsgatan 4 (2009) → Tideräkningsgatan 4 C förskola
SELECT merge_school(411, 6891);   -- Tideräkningsgatans förskola (2007–08)
SELECT merge_school(306, 15707);  -- Lisa Sass Gata förskola (2009) → Lisa Sass Gata 11 förskola
SELECT merge_school(176, 5997);   -- Molinsgatan (2009) → Molinsgatan 23 förskola
SELECT merge_school(176, 15630);  -- Förskola Molinsgatan (2008)
SELECT merge_school(6650, 15638); -- Förskola NORRVIKSGATAN 1 (2008) → Norrviksgatan 1 (2009)
SELECT merge_school(467, 15683);  -- Nymislgatan (2009, typo) → Nymilsgatan 6-8 förskola
SELECT merge_school(321, 15715);  -- Övralidsgatans förskola (2009) → Övralidsgatan 2 förskola
SELECT merge_school(309, 15708);  -- Oxerödsgatans förskola (2009) → Oxerödsgatan 1 förskola
SELECT merge_school(312, 15713);  -- Skogsängsvägens förskola (2009) → Skogsängsvägen 14 förskola
SELECT merge_school(5251, 15641); -- Bällskärs specialförskola RIMMAREGATAN 7 → Rimmaregatan 7 specialförskola

DROP FUNCTION merge_school(INT, INT);
COMMIT;
