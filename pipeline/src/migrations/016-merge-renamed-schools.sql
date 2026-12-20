-- Migration: the same preschool under two names in non-overlapping years —
-- usually a street-only or "Förskolan X" name in 2007–2009 versus the later
-- "<address> förskola" ("Valhallagatan" → "Valhallagatan 4 förskola",
-- "Torkelsgatan" → "Förskolan Torkelsgatan"). Found by name similarity
-- (pg_trgm ≥ 0.84 after dropping förskola/föräldrakooperativet), geocodes
-- ≤ 230 m apart, no shared survey year and a unique match; ambiguous streets
-- with two preschools (Galaxgatan 1 / 5) were left alone. The school seen most
-- recently keeps its id, name and address.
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

SELECT merge_school(157, 5998);  -- Albotorget → Albotorget 5 förskola
SELECT merge_school(7254, 15581);  -- Axlemossen → Förskolan Axlemossen
SELECT merge_school(219, 15646);  -- Biet → Föräldrakooperativet Biet
SELECT merge_school(244, 1591);  -- Blåsippan → Montessoriförskolan Blåsippan
SELECT merge_school(105, 6421);  -- Borgaregatan → Borgaregatan 5 förskola
SELECT merge_school(294, 15702);  -- Båtsman Grås Gata förskola → Båtsman Grås Gata 2 förskola
SELECT merge_school(354, 6893);  -- Edwin Ahlqvists Väg förskola → Edwin Ahlqvists Väg 55 förskola
SELECT merge_school(2261, 4759);  -- Fridhemsgatan 11 A förskola → Fridhemsgatan 11
SELECT merge_school(116, 5975);  -- Färgaregatan → Färgaregatan 7 förskola
SELECT merge_school(476, 7070);  -- Förskola STENSKÄRSGATAN → Stenskärsgatan 2 förskola
SELECT merge_school(199, 15634);  -- Förskola Södra Viktoriagatan → Södra Viktoriagatan 45 förskola
SELECT merge_school(392, 15669);  -- Förskolan Kalendervägen 103 → Kalendervägen 103 förskola
SELECT merge_school(357, 15670);  -- Förskolan Kalendervägen 15-17 → Kalendervägen 15-17 förskola
SELECT merge_school(15688, 7041);  -- Förskolan LÅNGLYCKEVÄGEN 2 → Långlyckevägen 2
SELECT merge_school(15685, 7010);  -- Förskolan SJUPUNDSGATAN 8 → Sjupundsgatan
SELECT merge_school(5299, 6227);  -- Förskolan Topasgatan 58 → Topasgatan 58-59 förskola
SELECT merge_school(15714, 7164);  -- Förskolan Wadköpingsgatan 151 → Wadköpingsgatan 151 förskola
SELECT merge_school(15719, 1102);  -- Föräldrakooperativet Draget → Draget
SELECT merge_school(5117, 15722);  -- Föräldrakooperativet Jätten → Föräldrakooperativet Jätten Ek.För
SELECT merge_school(4626, 6059);  -- Gitarrgatan → Gitarrgatan 5 förskola
SELECT merge_school(121, 4245);  -- Hackspettsgatan 1 → Hackspettsgatan 1-7 förskola
SELECT merge_school(222, 15576);  -- Hagabarn → Föräldrakooperativet Hagabarn
SELECT merge_school(5942, 8161);  -- Hammarkullen 3, Hammarkulletorget 38-39 → Hammarkulletorget 38-39
SELECT merge_school(7057, 8332);  -- Karneolgatan → Förskola 'KARNEOLGATAN
SELECT merge_school(170, 15679);  -- Kennedygatan → Kennedygatan 1 förskola
SELECT merge_school(393, 5949);  -- Kometgatan → Kometgatan 2 förskola
SELECT merge_school(396, 5956);  -- Kvadrantgatan → Kvadrantgatan 1 förskola
SELECT merge_school(4730, 7127);  -- Lantmätaregatan → Lantmätaregatan 21 förskola
SELECT merge_school(15428, 134);  -- Morängatan 9 och 18 förskola → Morängatan 9 och 18 förskola
SELECT merge_school(2903, 15572);  -- Musica förskola → Förskolan Musica
SELECT merge_school(135, 5988);  -- Mölndalsvägen 29-31 → Mölndalsvägen 29 förskola
SELECT merge_school(5501, 6314);  -- Natur och Lek i Ur & Skur → I Ur och Skur Natur och Lek
SELECT merge_school(467, 2475);  -- Nymilsgatan 6 → Nymilsgatan 6-8 förskola
SELECT merge_school(4778, 6015);  -- Plantagegatan → Plantagegatan 8 förskola
SELECT merge_school(336, 8408);  -- Prebendegatan → Prebendegatan 2 förskola
SELECT merge_school(337, 7128);  -- Prästkragsgatan → Prästkragsgatan 2 förskola
SELECT merge_school(180, 6003);  -- Risåsgatan → Risåsgatan 7 förskola
SELECT merge_school(277, 4907);  -- Runskriftsgatan 6-8 förskola → Runskriftsgatan 6 förskola
SELECT merge_school(186, 8250);  -- Seminariegatan → Seminariegatan 7 förskola
SELECT merge_school(407, 5948);  -- Siriusgatan 10 → Siriusgatan 4-10 förskola
SELECT merge_school(15686, 8287);  -- Skiljemyntsgatan 1 → Skiljemyntsgatan
SELECT merge_school(143, 6426);  -- Skogshyddegatan → Skogshyddegatan 23 förskola
SELECT merge_school(6252, 8401);  -- Slättadammsgatan → Slättadammsgatans förskola
SELECT merge_school(475, 8348);  -- Smithska Vägen 14 → Smithska Vägen 14 B förskola
SELECT merge_school(803, 15687);  -- Spannlandsgatan → Spannlandsgatan 1 förskola
SELECT merge_school(476, 8345);  -- Stenskärsgatan → Stenskärsgatan 2 förskola
SELECT merge_school(408, 5955);  -- Stora Björn → Stora Björn 2 förskola
SELECT merge_school(147, 5968);  -- Studiegången → Studiegången 1 förskola
SELECT merge_school(148, 6416);  -- Svensksundsgatan → Svensksundsgatan 2 förskola
SELECT merge_school(199, 15596);  -- Södra Viktoriagatan → Södra Viktoriagatan 45 förskola
SELECT merge_school(412, 4614);  -- Titteridammsstigen 2 förskola → Titteridammstigen 2 förskola
SELECT merge_school(217, 1109);  -- Torkelsgatan → Förskolan Torkelsgatan
SELECT merge_school(444, 8292);  -- Tunnlandsgatan → Tunnlandsgatan 3 förskola
SELECT merge_school(155, 5992);  -- Valhallagatan → Valhallagatan 4 förskola

DROP FUNCTION merge_school(INT, INT);
COMMIT;
