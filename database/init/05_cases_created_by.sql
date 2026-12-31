-- Bổ sung created_by cho database hiện có.
-- Cột nullable để không làm fail dữ liệu cũ; các bản ghi mới phải được service gán.
ALTER TABLE cases ADD COLUMN IF NOT EXISTS created_by UUID;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'cases_created_by_fkey'
          AND conrelid = 'cases'::regclass
    ) THEN
        ALTER TABLE cases
            ADD CONSTRAINT cases_created_by_fkey
            FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE RESTRICT;
    END IF;
END
$$;
