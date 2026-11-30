-- A suggestion is reusable only when its input hash, prompt version, and rules version
-- all match. The original dedupe index stopped at prompt_version, so a rules bump could
-- collide with an older row and leave the new request stuck at PENDING.

DROP INDEX IF EXISTS suggestions_dedupe_idx;

CREATE UNIQUE INDEX IF NOT EXISTS suggestions_dedupe_idx
  ON ai_suggestions (application_id, kind, input_hash, prompt_version, rules_version);
