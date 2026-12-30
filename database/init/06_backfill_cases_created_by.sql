-- Backfill only when the application-created initial RECEIVED activity proves the creator.
-- In CasesService.create(), this activity is inserted in the same transaction as the case,
-- with a fixed content marker and the authenticated actor_id. Both created_at values use NOW().
-- Rows without exactly one matching INTAKE_OFFICER actor remain NULL by design.
WITH creator_evidence AS (
    SELECT
        ca.case_id,
        MIN(ca.actor_id::text)::uuid AS actor_id
    FROM case_activities ca
    JOIN cases c ON c.id = ca.case_id
    JOIN users u ON u.id = ca.actor_id
    JOIN roles r ON r.id = u.role_id AND r.code = 'INTAKE_OFFICER'
    WHERE c.created_by IS NULL
      AND ca.content = 'Tiếp nhận hồ sơ vụ việc'
      AND ca.old_status IS NULL
      AND ca.new_status = 'RECEIVED'
      AND ca.created_at = c.created_at
    GROUP BY ca.case_id
    HAVING COUNT(*) = 1
       AND COUNT(DISTINCT ca.actor_id) = 1
)
UPDATE cases c
SET created_by = evidence.actor_id
FROM creator_evidence evidence
WHERE c.id = evidence.case_id
  AND c.created_by IS NULL;
