-- Idempotent indexes for case lookups and joins used by the Cases API.
-- Safe to apply to an existing database; this script does not change or remove data.
CREATE INDEX IF NOT EXISTS idx_cases_created_at ON cases (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_cases_assignee_id ON cases (assignee_id);
CREATE INDEX IF NOT EXISTS idx_case_activities_case_created_at ON case_activities (case_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_attachments_active_case_created_at
    ON attachments (case_id, created_at DESC) WHERE is_removed = FALSE;
CREATE INDEX IF NOT EXISTS idx_case_subjects_case_created_at ON case_subjects (case_id, created_at DESC);
