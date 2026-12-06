// Frontend contract for backend/src/modules/cases/cases.types.ts.
export type TrangThaiVuViec = 'RECEIVED' | 'IN_PROGRESS' | 'COMPLETED';

export interface VuViec {
  id: string;
  code: string;
  title: string;
  occurred_at: string | null;
  location: string | null;
  summary: string | null;
  status: TrangThaiVuViec;
  assignee_id: string | null;
  created_at: string;
  updated_at: string;
}

export type VuViecTomTat = Pick<
  VuViec,
  'id' | 'code' | 'title' | 'occurred_at' | 'location' | 'status' | 'assignee_id' | 'created_at'
>;

export interface VuViecChiTiet extends VuViec {
  assignee_name?: string | null;
  activities: Array<Record<string, unknown>>;
  attachments: Array<Record<string, unknown>>;
  subjects: Array<Record<string, unknown>>;
  vehicles: Array<Record<string, unknown>>;
}

export interface CreateVuViecInput {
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
