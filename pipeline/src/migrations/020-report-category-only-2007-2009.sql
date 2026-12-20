-- Migration: report_category ('barn' = children's survey, 'foralder' = parents')
-- only means something for 2007–2009. From 2015 the parents' survey sits in a
-- folder named "BARN__FÖRSKOLA", so re-crawled 2024 reports were labelled as the
-- children's survey (and 2026 as 'foralder'). Clear it for later years.
UPDATE pdf_reports SET report_category = NULL WHERE year > 2009 AND report_category IS NOT NULL;
