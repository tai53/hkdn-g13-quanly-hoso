import { apiClient } from './client';
import type {
  CaseActivityItem,
  CaseDetail,
  CaseRecord,
  CaseSearchParams,
  CaseSummary,
  CreateCaseActivityInput,
  CreateCaseInput,
  CreatedCase,
  HealthResponse,
  PageResponse,
} from '../types/cases';

// 503 nghĩa là API vẫn chạy nhưng mất kết nối DB, nên vẫn đọc nội dung thay vì coi là lỗi.
export const getHealth = () =>
  apiClient
    .get<HealthResponse>('/health', { validateStatus: (s) => s === 200 || s === 503 })
    .then((r) => r.data);
export const getCases = (params: CaseSearchParams = {}) =>
  apiClient.get<PageResponse<CaseSummary>>('/cases', { params }).then((r) => r.data);
export const getCaseById = (id: string) => apiClient.get<CaseDetail>(`/cases/${id}`).then((r) => r.data);
export const createCase = (data: CreateCaseInput) => apiClient.post<CreatedCase>('/cases', data).then((r) => r.data);
export const claimCase = (id: string) => apiClient.post<CaseRecord>(`/cases/${id}/claim`).then((r) => r.data);
export const createCaseActivity = (id: string, data: CreateCaseActivityInput) =>
  apiClient.post<CaseActivityItem>(`/cases/${id}/activities`, data).then((r) => r.data);
