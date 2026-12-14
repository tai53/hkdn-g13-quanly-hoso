import axios, { isAxiosError } from 'axios';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL,
  headers: { 'Content-Type': 'application/json' },
});

const ACCESS_TOKEN_KEY = 'access_token';
let unauthorizedHandler: (() => void) | null = null;

export function getAccessToken(): string | null {
  return localStorage.getItem(ACCESS_TOKEN_KEY);
}

export function setAccessToken(token: string): void {
  localStorage.setItem(ACCESS_TOKEN_KEY, token);
}

export function clearAccessToken(): void {
  localStorage.removeItem(ACCESS_TOKEN_KEY);
}

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

api.interceptors.request.use((config) => {
  const token = getAccessToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error: unknown) => {
    if (isAxiosError(error) && error.response?.status === 401) {
      const requestPath = error.config?.url?.split('?')[0] ?? '';
      if (!requestPath.endsWith('/auth/login')) {
        clearAccessToken();
        unauthorizedHandler?.();
      }
    }
    return Promise.reject(error);
  },
);

/** Lấy câu thông báo lỗi dễ đọc từ lỗi gọi API (backend luôn trả { message }). */
export function getErrorMessage(err: unknown): string {
  if (isAxiosError<{ message?: string }>(err)) {
    return err.response?.data?.message ?? err.message;
  }
  return err instanceof Error ? err.message : String(err);
}

export default api;
