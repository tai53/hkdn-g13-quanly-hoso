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
  created_by: string | null;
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
  unassigned?: 'true' | 'false';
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

export interface CaseAttachmentItem {
  id: string;
  case_id: string;
  file_name: string;
  file_type: 'DOCUMENT' | 'IMAGE' | 'VIDEO';
  mime_type: string;
  size: number | string;
  storage_key: string;
  description: string | null;
  uploaded_by: string;
  uploaded_by_name?: string | null;
  created_at: string;
}

export interface CaseSubjectItem {
  id: string;
  full_name: string;
  identification_info: string | null;
  extra_info: string | null;
  is_active: boolean;
  role_in_case?: string | null;
  note?: string | null;
  linked_at?: string;
  created_at: string;
  updated_at: string;
}

export interface CaseVehicleItem {
  id: string;
  plate_number: string | null;
  vehicle_type: string | null;
  identification_features: string | null;
  extra_info: string | null;
  is_active: boolean;
  note?: string | null;
  linked_at?: string;
  created_at: string;
  updated_at: string;
}

export interface CaseDetail extends CaseRecord {
  assignee_name?: string | null;
  /** Họ tên người tạo hồ sơ; null với dữ liệu cũ chưa có created_by. */
  created_by_name: string | null;
  activities: CaseActivityItem[];
  attachments: CaseAttachmentItem[];
  subjects: CaseSubjectItem[];
  vehicles: CaseVehicleItem[];
}

export interface CreateCaseActivityInput {
  content?: string;
  new_status?: CaseStatus;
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
