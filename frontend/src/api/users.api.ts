import { apiClient } from './client';
import type { PageResponse } from '../types/cases';

export interface UserOptionRecord {
  id: string;
  username: string;
  full_name: string;
  role_code: string;
  is_active: boolean;
}

export const getUsersList = (limit = 100) =>
  apiClient
    .get<PageResponse<UserOptionRecord>>('/users', { params: { page: 1, limit } })
    .then((r) => r.data);
