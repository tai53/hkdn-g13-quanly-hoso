import api from './client';
import type { CreateVuViecInput, HealthResponse, VuViec, VuViecChiTiet, VuViecTomTat } from '../types/cases';

// 503 nghĩa là API vẫn chạy nhưng mất kết nối DB, nên vẫn đọc nội dung thay vì coi là lỗi.
export const getHealth = () =>
  api
    .get<HealthResponse>('/health', { validateStatus: (s) => s === 200 || s === 503 })
    .then((r) => r.data);
export const getVuViecList = () => api.get<VuViecTomTat[]>('/cases').then((r) => r.data);
export const getVuViec = (id: string) => api.get<VuViecChiTiet>(`/cases/${id}`).then((r) => r.data);
export const createVuViec = (data: CreateVuViecInput) => api.post<VuViec>('/cases', data).then((r) => r.data);
