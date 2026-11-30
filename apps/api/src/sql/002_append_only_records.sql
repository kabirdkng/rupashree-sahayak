-- Enquiry reports and decisions are part of the record. The app login may insert
-- them and nothing else. A trigger blocks UPDATE and DELETE for every role.
-- The table owner can still TRUNCATE, which is how the seed starts over.

REVOKE UPDATE, DELETE ON enquiry_reports FROM rupashree_app;
REVOKE UPDATE, DELETE ON decisions FROM rupashree_app;

CREATE OR REPLACE FUNCTION forbid_record_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'this record is append-only';
END $$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS enquiry_no_mutation ON enquiry_reports;
CREATE TRIGGER enquiry_no_mutation BEFORE UPDATE OR DELETE ON enquiry_reports
FOR EACH ROW EXECUTE FUNCTION forbid_record_mutation();

DROP TRIGGER IF EXISTS decisions_no_mutation ON decisions;
CREATE TRIGGER decisions_no_mutation BEFORE UPDATE OR DELETE ON decisions
FOR EACH ROW EXECUTE FUNCTION forbid_record_mutation();
