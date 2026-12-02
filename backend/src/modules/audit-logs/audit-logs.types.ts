export type AuditAction = 'LOGIN' | 'LOGOUT' | 'CREATE' | 'UPDATE' | 'DEACTIVATE' | 'VIEW';

export type AuditResult = 'SUCCESS' | 'FAILED';

export interface AuditLogInput {
  user_id: string | null;
  username: string | null;
  case_id: string | null;
  action: AuditAction;
  result: AuditResult;
  ip_address: string | null;
}
