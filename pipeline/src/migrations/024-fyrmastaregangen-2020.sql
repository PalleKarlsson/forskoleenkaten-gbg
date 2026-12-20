-- Migration (follow-up to 014): "GR-Göteborg-Centrum 2-Fyrmästaregången 6-8
-- (3-5 år)-Bergatrollet_2020.pdf" — the range plus an age range in
-- parentheses gave units "8 (3-5 år)-Bergatrollet" and filed the school report
-- as unit "8 (3-5 år)".
BEGIN;
UPDATE pdf_reports SET report_type = 'school', unit_name = NULL WHERE id = 8153;
UPDATE pdf_reports SET unit_name = 'Bergatrollet' WHERE id = 8151;
UPDATE pdf_reports SET unit_name = 'Sandvargen' WHERE id = 8152;
COMMIT;
