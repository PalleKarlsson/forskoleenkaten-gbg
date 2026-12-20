-- Migration: question texts where a page header or a stray number got glued
-- on ("dOLPHINS 2021 DOLPHINS 2020 fristående Lotsgatan …mitt barn trivs på
-- förskolan", "kyrkväg 3 Frölunda- Barnen har möjlighet att utveckla språket",
-- "personalen tar väl hand om mitt barn 5%"). Each occurs in 1–5 reports, so
-- those schools showed the question as a one-off with no comparison or trend.
-- Point the rows at the canonical question (dropping a row only if the report
-- already has the canonical one).
BEGIN;

CREATE OR REPLACE FUNCTION remap_question(src int, dst int) RETURNS void AS $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['question_means', 'question_responses', 'important_questions', 'gender_split'] LOOP
    EXECUTE format(
      'DELETE FROM %I a WHERE a.question_id = $1
         AND EXISTS (SELECT 1 FROM %I b WHERE b.pdf_report_id = a.pdf_report_id AND b.question_id = $2)', t, t)
      USING src, dst;
    EXECUTE format('UPDATE %I SET question_id = $2 WHERE question_id = $1', t) USING src, dst;
  END LOOP;
END $$ LANGUAGE plpgsql;

SELECT remap_question(src, dst) FROM (VALUES
  (1511595, 128),      -- …mitt barn trivs på förskolan
  (1511602, 365),      -- …förskolan ger det stöd som mitt barn behöver
  (1511621, 1363501),  -- Jag är nöjd med mitt barns förskola.
  (1440129, 1363493),  -- digitala verktyg … utveckling och lärande
  (1593950, 1593180),  -- på förskolan/ familjedaghemmet ska barnen lära sig hur man
  (1599541, 1574147), (1599863, 1574147),  -- förskolan är rolig, trygg och lärorik
  (1599546, 1574152), (1599868, 1574152),  -- ingå i mindre och större grupper
  (1599551, 1574157), (1599873, 1574157),  -- möjlighet att utveckla språket
  (1574454, 1574160),  -- flickor och pojkar har samma möjligheter
  (1574638, 1574148),  -- personalen tar väl hand om mitt barn
  (1578337, 1574151)   -- barnen möter personal som de känner
) AS m(src, dst);

DROP FUNCTION remap_question(int, int);
COMMIT;
