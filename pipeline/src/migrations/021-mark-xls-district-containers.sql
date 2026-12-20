-- Migration: the 2008–09 district Excel files for private preschools
-- ("Linnéstaden Förälder_Förskola_TABELL_pri_2008.xls", "Södra Skärgården …")
-- were stored as reports of pseudo-schools "Linnéstaden" / "Södraskärgården"
-- with no data of their own, and showed up as empty schools. Same treatment as
-- Centrum/Lundby in 010. Their preschools (parent_school_id) are exported as
-- schools of their own.
UPDATE pdf_reports SET report_type = 'total'
WHERE unit_name ~* '_(pri|priv|kom)_\d{4}$' AND report_type <> 'total'
  AND NOT EXISTS (SELECT 1 FROM question_means q WHERE q.pdf_report_id = pdf_reports.id);
