-- Migration (follow-up to 019): in 2007–2009 "Trädet förskola" (private,
-- Centrum district, tag #T1007…) is Kyrkans förskola Trädet in Johanneberg;
-- the 2009 "Trädet" in Lundby (#T1018020303, municipal) is a different
-- preschool that stays as 1035. 1035's geocode (Frölunda) matched neither.
BEGIN;
UPDATE pdf_reports SET school_id = 240, parent_school_id = NULL
WHERE id IN (16881, 29545, 15312, 30636, 14434, 31281);
UPDATE schools SET lat = NULL, lng = NULL, address = NULL WHERE id = 1035;
COMMIT;
