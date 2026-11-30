-- Usage, model identity, span timings, and the requesting user for AI drafts.
-- All columns are nullable so the previous code path keeps writing, and existing
-- rows stay valid. `model` is null when the authored fallback was stored.

ALTER TABLE ai_suggestions ADD COLUMN IF NOT EXISTS requested_by uuid REFERENCES users(id);
ALTER TABLE ai_suggestions ADD COLUMN IF NOT EXISTS model text;
ALTER TABLE ai_suggestions ADD COLUMN IF NOT EXISTS usage jsonb;
ALTER TABLE ai_suggestions ADD COLUMN IF NOT EXISTS timings jsonb;

-- Per-user daily quota counts suggestions created since the start of the
-- Asia/Kolkata day.
CREATE INDEX IF NOT EXISTS suggestions_requested_by_created_idx
  ON ai_suggestions (requested_by, created_at);
