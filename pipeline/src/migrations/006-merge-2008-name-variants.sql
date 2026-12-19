-- Migration: 2008 reports were stored under differently-named duplicates of schools
-- present in 2007 and 2009 (e.g. 'Förskola SMÖRSLOTTSGATAN 22' vs 'Smörslottsgatan 22
-- förskola'). Found by validate-export (year gaps). Merge into the canonical id.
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

SELECT merge_school(15595, 15632); -- Dagbarnvårdarna
SELECT merge_school(15616, 7112);  -- Dimvädersgatan 34
SELECT merge_school(2596, 15650);  -- Mumin
SELECT merge_school(227, 15648);   -- Föräldrakooperativet Sälen
SELECT merge_school(4942, 6926);   -- Smörslottsgatan 22
SELECT merge_school(5917, 15622);  -- Lövgärdets förskola, Lilla Räven Paprikag 35
SELECT merge_school(5916, 6850);   -- Lövgärdets förskola, Persiljeg 1
SELECT merge_school(5975, 15631);  -- Färgaregatan
SELECT merge_school(6036, 6996);   -- Lotsgatan 3c
SELECT merge_school(5974, 6956);   -- Folke Bernadottesg 4
SELECT merge_school(6048, 7027);   -- Enhet Hagen, Ö.Palmgrensg
SELECT merge_school(6047, 7026);   -- Enhet Hagen, Stengetsg
SELECT merge_school(6052, 7018);   -- Enh Långedrag, Tandkulleg. 7
SELECT merge_school(6043, 7023);   -- Enhet Grimmered, Ängåsg.
SELECT merge_school(6042, 7022);   -- Enhet Grimmered, Ringblommeg.
SELECT merge_school(6040, 7020);   -- Enh Fiskebäck, N. Flundreg. 23
SELECT merge_school(6648, 7110);   -- Långströmsgatan
SELECT merge_school(8333, 7058);   -- Klåveskärsgatan 3
SELECT merge_school(8413, 7147);   -- Västra Tuvevägen 171
SELECT merge_school(5907, 6854);   -- Angereds centr.förskola, Trädgårdsgärdet
SELECT merge_school(8410, 7144);   -- Grinnekullegatan
SELECT merge_school(5913, 6864);   -- Gårdsten förskola, Almgården
SELECT merge_school(5984, 15633);  -- Lilla Stampgatan
SELECT merge_school(6045, 7024);   -- Enhet Hagen, Långedragsv
SELECT merge_school(6046, 7025);   -- Enhet Hagen, Redeg
SELECT merge_school(4712, 15653);  -- Svenska Kyrkans förskola Tufvan ⇐ Sv Kyrkan Tuve försk (Tufvan)

DROP FUNCTION merge_school(INT, INT);
COMMIT;
