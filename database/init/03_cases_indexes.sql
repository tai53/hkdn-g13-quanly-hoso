-- Idempotent indexes for case lookups and audit log queries.
-- Safe to apply to an existing database; this script does not change or remove data.
CREATE INDEX IF NOT EXISTS idx_cases_created_at ON cases (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_cases_assignee_id ON cases (assignee_id);
CREATE INDEX IF NOT EXISTS idx_case_activities_case_created_at ON case_activities (case_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_attachments_active_case_created_at
    ON attachments (case_id, created_at DESC) WHERE is_removed = FALSE;
CREATE INDEX IF NOT EXISTS idx_case_subjects_case_created_at ON case_subjects (case_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON audit_logs (created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_user_created_at ON audit_logs (user_id, created_at DESC, id DESC)
    WHERE user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_audit_logs_case_created_at ON audit_logs (case_id, created_at DESC, id DESC)
    WHERE case_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_audit_logs_action_created_at ON audit_logs (action, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_result_created_at ON audit_logs (result, created_at DESC, id DESC);
