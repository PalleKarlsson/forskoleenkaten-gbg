-- Migration: Merge schools that reappeared under new names in the 2026 crawl
-- (site redesign renamed many fristående entries; geocoded schools are keyed
-- by address so exact-name matches were also missed). Uses merge_school() from 002.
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


SELECT merge_school(1041, 15725);  -- Barnlåten → Barnlåten föräldrakooperativ
SELECT merge_school(2885, 15727);  -- Creative Kids Preschool – Älvsborgsgatan → Creative Kids Preschool
SELECT merge_school(6408, 15733);  -- Föräldrakooperativet Backa Västergård Ek. för → Backa Västergård
SELECT merge_school(6396, 15734);  -- Föräldrakooperativet Djungeln → Djungeln
SELECT merge_school(6331, 15735);  -- Föräldrakooperativet Polarna → Polarna förskola
SELECT merge_school(257, 15732);   -- Förskolan Änglagård → Änglagårdens förskola
SELECT merge_school(6397, 15728);  -- Förskolan Helge → Helge
SELECT merge_school(5520, 15729);  -- Förskolan Nymånen → Nymånen Förskola
SELECT merge_school(6325, 15730);  -- Förskolan Okay → Okay förskola
SELECT merge_school(1094, 15731);  -- Förskolan Solöga (exact name)
SELECT merge_school(236, 15738);   -- Göteborgs Högre Samskola, Lilla skolan → Göteborgs Högre Samskola
SELECT merge_school(236, 4292);    -- Göteborgs Högre Samskola, Lilla Skolan (2021) → same location
SELECT merge_school(232, 15736);   -- Gothenburgs Preschool Krukmakaregatan (exact name)
SELECT merge_school(233, 15737);   -- Gothenburgs Preschool Söderlingsgatan (exact name)
SELECT merge_school(460, 15760);   -- Grållekroksvägen 4-8 förskola → Grållekroksvägen 4
SELECT merge_school(5500, 15739);  -- Holmen styr → Holmenstyr
SELECT merge_school(5539, 15740);  -- I Ur och Skur Utsikten → Utsikten
SELECT merge_school(238, 15741);   -- Kooperativa Förskolan Liljan ekonomisk förening → Liljan 1-5
SELECT merge_school(395, 15759);   -- Kosmosgatan 1 förskola → Kosmosgatan 1A
SELECT merge_school(245, 15742);   -- Kulladalen → Montessoriförskolan Kulladalen
SELECT merge_school(1144, 15756);  -- Långströmsgatan 34 D → Långströmsgatan 32-34
SELECT merge_school(241, 15743);   -- Lekstugan Hovås → Lekstugan
SELECT merge_school(1897, 15745);  -- Montessoriförskolan Barnens Hus → Barnens Hus
SELECT merge_school(7233, 15746);  -- Montessoriförskolan Makrillen → Makrillen
SELECT merge_school(2930, 15747);  -- Naturförskolan Solen → Föräldrakooperativet Naturförskolan Solen
SELECT merge_school(1956, 15748);  -- Prästkragens Montessoriförskola → Prästkragen Montessoriförskola
SELECT merge_school(4708, 15749);  -- Senapskornet (exact name)
SELECT merge_school(5524, 15750);  -- Sjöormens Framtid → Sjöormens Framtid förskola
SELECT merge_school(1031, 15751);  -- Småtrollens föräldrakooperativ → Småtrollen
SELECT merge_school(253, 15752);   -- Stiftelsen The English School Gothenburg → The English School Gothenburg
SELECT merge_school(1044, 15753);  -- Tindra lek & lärande → Förskolan Tindra
SELECT merge_school(6360, 15755);  -- Waldorfförskolan Västanvind → Västanvind

DROP FUNCTION merge_school(INT, INT);

COMMIT;
