export const CASE_STATUSES = ['RECEIVED', 'IN_PROGRESS', 'COMPLETED'] as const;
export type CaseStatus = (typeof CASE_STATUSES)[number];

export interface CaseRecord {
  id: string; // UUID
  code: string; // VD: HS-2026-0001
  title: string;
  occurred_at: Date | null;
  location: string | null;
  summary: string | null;
  status: CaseStatus;
  assignee_id: string | null;
  created_by: string | null;
  created_at: Date;
  updated_at: Date;
}

export type CaseSummary = Pick<
  CaseRecord,
  'id' | 'code' | 'title' | 'occurred_at' | 'location' | 'status' | 'assignee_id' | 'created_at'
> & {
  /** Họ tên cán bộ xử lý chính; null khi hồ sơ chưa phân công. */
  assignee_name: string | null;
};

export interface CaseActivity {
  id: string;
  case_id: string;
  actor_id: string;
  actor_name?: string;
  content: string | null;
  old_status: CaseStatus | null;
  new_status: CaseStatus | null;
  created_at: Date;
}

export interface Attachment {
  id: string;
  case_id: string;
  file_name: string;
  file_type: 'DOCUMENT' | 'IMAGE' | 'VIDEO';
  mime_type: string;
  size: number;
  storage_key: string;
  description: string | null;
  uploaded_by: string;
  uploaded_by_name?: string;
  created_at: Date;
  is_removed: boolean;
  removed_by: string | null;
  removed_at: Date | null;
}

export interface Subject {
  id: string;
  full_name: string;
  identification_info: string | null;
  extra_info: string | null;
  is_active: boolean;
  role_in_case?: string | null;
  note?: string | null;
  /** Thời điểm đối tượng được liên kết với hồ sơ đang xem. */
  linked_at?: Date;
  created_at: Date;
  updated_at: Date;
}

export interface Vehicle {
  id: string;
  plate_number: string | null;
  vehicle_type: string | null;
  identification_features: string | null;
  extra_info: string | null;
  is_active: boolean;
  note?: string | null;
  /** Thời điểm phương tiện được liên kết với hồ sơ đang xem. */
  linked_at?: Date;
  created_at: Date;
  updated_at: Date;
}

export interface CaseDetail extends CaseRecord {
  assignee_name?: string | null;
  /** Họ tên người tạo hồ sơ; null với dữ liệu cũ chưa có created_by. */
  created_by_name: string | null;
  activities: CaseActivity[];
  attachments: Attachment[];
  subjects: Subject[];
  vehicles: Vehicle[];
}

/** Kết quả POST /cases: hồ sơ vừa tạo kèm diễn biến RECEIVED đầu tiên. */
export interface CreatedCase extends CaseRecord {
  activities: CaseActivity[];
}
