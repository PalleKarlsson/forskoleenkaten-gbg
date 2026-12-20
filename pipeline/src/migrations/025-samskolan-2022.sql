-- Migration: Göteborgs Högre Samskola 2022 — "…Samskola, Lilla skolan.pdf"
-- (51 answers) is the school report; units drop the "Lilla skolan, " prefix.
BEGIN;
UPDATE pdf_reports SET report_type = 'school', unit_name = NULL WHERE id = 5868;
UPDATE pdf_reports SET unit_name = regexp_replace(unit_name, '^Lilla skolan, ', '')
WHERE id IN (5864, 5865, 5866, 5867);
COMMIT;
