// Frontend contract for backend/src/modules/cases/cases.types.ts.
export type CaseStatus = 'RECEIVED' | 'IN_PROGRESS' | 'COMPLETED';

export interface CaseRecord {
  id: string;
  code: string;
  title: string;
  occurred_at: string | null;
  location: string | null;
  summary: string | null;
  status: CaseStatus;
  assignee_id: string | null;
  created_at: string;
  updated_at: string;
}

export type CaseSummary = Pick<
  CaseRecord,
  'id' | 'code' | 'title' | 'occurred_at' | 'location' | 'status' | 'assignee_id' | 'created_at'
> & {
  assignee_name: string | null;
};

export interface PageResponse<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
}

/** Query của GET /cases; from/to so với thời điểm tiếp nhận (created_at). */
export interface CaseSearchParams {
  keyword?: string;
  status?: CaseStatus;
  assignee_id?: string;
  from?: string;
  to?: string;
  page?: number;
  limit?: number;
}

export interface CaseActivityItem {
  id: string;
  case_id: string;
  actor_id: string;
  actor_name?: string;
  content: string | null;
  old_status: CaseStatus | null;
  new_status: CaseStatus | null;
  created_at: string;
}

export interface CreateCaseActivityInput {
  content: string;
  new_status?: CaseStatus;
}

export interface CaseDetail extends CaseRecord {
  assignee_name?: string | null;
  activities: CaseActivityItem[];
  attachments: Array<Record<string, unknown>>;
  subjects: Array<Record<string, unknown>>;
  vehicles: Array<Record<string, unknown>>;
}

export interface CreatedCase extends CaseRecord {
  activities: CaseActivityItem[];
}

export interface CreateCaseInput {
  title: string;
  occurred_at?: string;
  location?: string;
  summary?: string;
  assignee_id?: string;
}

export interface HealthResponse {
  status: 'ok' | 'error';
  database: 'connected' | 'disconnected';
  dbTime?: string;
  message?: string;
}
