CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS blocks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name_bn text NOT NULL,
  name_en text NOT NULL,
  district_bn text NOT NULL,
  district_en text NOT NULL
);

CREATE TABLE IF NOT EXISTS gram_panchayats (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  block_id uuid NOT NULL REFERENCES blocks(id),
  name_bn text NOT NULL,
  name_en text NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  block_id uuid NOT NULL REFERENCES blocks(id),
  name_bn text NOT NULL,
  username text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  role text NOT NULL CHECK (role IN ('RECEIVER', 'ENQUIRY_OFFICER', 'SANCTIONING_OFFICER', 'ADMIN'))
);

CREATE TABLE IF NOT EXISTS applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  block_id uuid NOT NULL REFERENCES blocks(id),
  gp_id uuid NOT NULL REFERENCES gram_panchayats(id),
  application_no text NOT NULL,
  applicant_name text NOT NULL,
  applicant_dob date NOT NULL,
  groom_name text NOT NULL,
  groom_dob date NOT NULL,
  family_income integer NOT NULL,
  marriage_date date NOT NULL,
  received_on date NOT NULL,
  village_bn text NOT NULL,
  bank_last4 text,
  ifsc text,
  bank_in_own_name boolean NOT NULL DEFAULT true,
  born_in_wb boolean NOT NULL DEFAULT true,
  resident_years integer,
  parents_permanent_resident boolean NOT NULL DEFAULT false,
  unmarried_declared boolean NOT NULL DEFAULT true,
  first_marriage_declared boolean NOT NULL DEFAULT true,
  documents jsonb NOT NULL DEFAULT '{}'::jsonb,
  enquiry_draft jsonb,
  state text NOT NULL DEFAULT 'RECEIVED' CHECK (state IN (
    'RECEIVED', 'RETURNED_TO_APPLICANT', 'ACCEPTED', 'ENQUIRY',
    'AWAITING_SANCTION', 'SANCTIONED', 'REJECTED', 'SENT_FOR_PAYMENT', 'PAID'
  )),
  assigned_eo_id uuid REFERENCES users(id),
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (block_id, application_no)
);

CREATE TABLE IF NOT EXISTS enquiry_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  eo_id uuid NOT NULL REFERENCES users(id),
  gp_secretary_name text NOT NULL,
  answers jsonb NOT NULL,
  witnesses jsonb NOT NULL,
  notes_text text NOT NULL DEFAULT '',
  recommend boolean NOT NULL,
  client_idempotency_key text NOT NULL UNIQUE,
  submitted_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS decisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  step text NOT NULL,
  action text NOT NULL,
  reasons jsonb,
  letter_text_bn text,
  note text,
  decided_by uuid NOT NULL REFERENCES users(id),
  decided_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS application_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  actor_id uuid REFERENCES users(id),
  type text NOT NULL,
  from_state text,
  to_state text,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS ai_suggestions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  kind text NOT NULL,
  input_hash text NOT NULL,
  input_redacted jsonb NOT NULL,
  prompt_version text NOT NULL,
  rules_version text NOT NULL,
  output jsonb NOT NULL,
  guard_result text NOT NULL,
  outcome text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS applications_block_state_idx ON applications (block_id, state);
CREATE INDEX IF NOT EXISTS applications_assigned_idx ON applications (assigned_eo_id);
CREATE INDEX IF NOT EXISTS events_app_idx ON application_events (application_id, created_at);
CREATE INDEX IF NOT EXISTS suggestions_app_idx ON ai_suggestions (application_id, kind, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS suggestions_dedupe_idx
  ON ai_suggestions (application_id, kind, input_hash, prompt_version);

CREATE OR REPLACE FUNCTION touch_updated_at() RETURNS trigger AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END $$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS applications_touch ON applications;
CREATE TRIGGER applications_touch BEFORE UPDATE ON applications
FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

CREATE OR REPLACE FUNCTION applications_same_block() RETURNS trigger AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM gram_panchayats g WHERE g.id = NEW.gp_id AND g.block_id = NEW.block_id
  ) THEN
    RAISE EXCEPTION 'gram panchayat is not in this block';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS applications_gp_block ON applications;
CREATE TRIGGER applications_gp_block BEFORE INSERT OR UPDATE ON applications
FOR EACH ROW EXECUTE FUNCTION applications_same_block();

CREATE OR REPLACE FUNCTION forbid_event_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'application_events is append-only';
END $$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS events_no_mutation ON application_events;
CREATE TRIGGER events_no_mutation BEFORE UPDATE OR DELETE ON application_events
FOR EACH ROW EXECUTE FUNCTION forbid_event_mutation();

GRANT USAGE ON SCHEMA public TO rupashree_app;
GRANT SELECT ON blocks, gram_panchayats TO rupashree_app;
GRANT SELECT (id, block_id, name_bn, username, role) ON users TO rupashree_app;
GRANT SELECT, INSERT, UPDATE ON applications, enquiry_reports, decisions, ai_suggestions TO rupashree_app;
GRANT SELECT, INSERT ON application_events TO rupashree_app;

ALTER TABLE blocks ENABLE ROW LEVEL SECURITY;
ALTER TABLE gram_panchayats ENABLE ROW LEVEL SECURITY;
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE enquiry_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE decisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE application_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_suggestions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS blocks_isolation ON blocks;
CREATE POLICY blocks_isolation ON blocks
  FOR SELECT USING (id::text = current_setting('app.block_id', true));

DROP POLICY IF EXISTS gp_isolation ON gram_panchayats;
CREATE POLICY gp_isolation ON gram_panchayats
  FOR SELECT USING (block_id::text = current_setting('app.block_id', true));

DROP POLICY IF EXISTS users_isolation ON users;
CREATE POLICY users_isolation ON users
  FOR SELECT USING (block_id::text = current_setting('app.block_id', true));

DROP POLICY IF EXISTS applications_select ON applications;
CREATE POLICY applications_select ON applications
  FOR SELECT USING (
    block_id::text = current_setting('app.block_id', true)
    AND (
      current_setting('app.role', true) <> 'ENQUIRY_OFFICER'
      OR assigned_eo_id::text = current_setting('app.user_id', true)
    )
  );

DROP POLICY IF EXISTS applications_insert ON applications;
CREATE POLICY applications_insert ON applications
  FOR INSERT WITH CHECK (block_id::text = current_setting('app.block_id', true));

DROP POLICY IF EXISTS applications_update ON applications;
CREATE POLICY applications_update ON applications
  FOR UPDATE USING (
    block_id::text = current_setting('app.block_id', true)
    AND (
      current_setting('app.role', true) <> 'ENQUIRY_OFFICER'
      OR assigned_eo_id::text = current_setting('app.user_id', true)
    )
  ) WITH CHECK (block_id::text = current_setting('app.block_id', true));

DROP POLICY IF EXISTS enquiry_isolation ON enquiry_reports;
CREATE POLICY enquiry_isolation ON enquiry_reports
  FOR ALL USING (EXISTS (SELECT 1 FROM applications a WHERE a.id = application_id))
  WITH CHECK (EXISTS (SELECT 1 FROM applications a WHERE a.id = application_id));

DROP POLICY IF EXISTS decisions_isolation ON decisions;
CREATE POLICY decisions_isolation ON decisions
  FOR ALL USING (EXISTS (SELECT 1 FROM applications a WHERE a.id = application_id))
  WITH CHECK (EXISTS (SELECT 1 FROM applications a WHERE a.id = application_id));

DROP POLICY IF EXISTS events_isolation ON application_events;
CREATE POLICY events_isolation ON application_events
  FOR ALL USING (EXISTS (SELECT 1 FROM applications a WHERE a.id = application_id))
  WITH CHECK (EXISTS (SELECT 1 FROM applications a WHERE a.id = application_id));

DROP POLICY IF EXISTS suggestions_isolation ON ai_suggestions;
CREATE POLICY suggestions_isolation ON ai_suggestions
  FOR ALL USING (EXISTS (SELECT 1 FROM applications a WHERE a.id = application_id))
  WITH CHECK (EXISTS (SELECT 1 FROM applications a WHERE a.id = application_id));
