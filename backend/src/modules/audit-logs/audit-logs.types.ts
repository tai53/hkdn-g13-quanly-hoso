export const AUDIT_ACTIONS = ['LOGIN', 'LOGOUT', 'CREATE', 'UPDATE', 'ASSIGN', 'DEACTIVATE', 'VIEW'] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export const AUDIT_RESULTS = ['SUCCESS', 'FAILED'] as const;
export type AuditResult = (typeof AUDIT_RESULTS)[number];

export interface AuditLogInput {
  user_id: string | null;
  username: string | null;
  case_id: string | null;
  action: AuditAction;
  result: AuditResult;
  ip_address: string | null;
}
