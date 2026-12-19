-- Migration: manually researched addresses (Dec 2026) and two 2024 'schools' that are
-- really avdelningar of existing schools.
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

-- Adventurers = 3–5 group at Gothenburgs Preschool, Krukmakaregatan 1A
SELECT merge_school(232, 15762);
UPDATE pdf_reports SET report_type = 'unit', unit_name = 'Adventurers' WHERE id = 32865;

-- Grande Section = avdelning of Franska förskolan, Landalagången 3
SELECT merge_school(205, 15775);
UPDATE pdf_reports SET report_type = 'unit', unit_name = 'Grande Section' WHERE id = 32898;

-- Coordinates (Nominatim, structured search on the given address)
UPDATE schools SET address = 'Landalagången 3', lat = 57.6920206, lng = 11.9719736 WHERE id = 205;   -- Franska förskolan (old geocode was in Kortedala)
UPDATE schools SET lat = 57.6551378, lng = 11.8864381 WHERE id = 15744;  -- Lingonet, Lingonvägen 28 (Grevegårdens kyrka)
UPDATE schools SET lat = 57.7711924, lng = 12.0429523 WHERE id = 15754;  -- Upptäckarna, Eriksbo Östergärde 15
UPDATE schools SET lat = 57.6937793, lng = 11.9468067 WHERE id = 15578;  -- Små vänner, Jungmansgatan 13

DROP FUNCTION merge_school(INT, INT);
COMMIT;
