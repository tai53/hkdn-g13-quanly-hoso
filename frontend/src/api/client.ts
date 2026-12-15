import axios, { isAxiosError } from 'axios';

export const apiClient = axios.create({
  baseURL: import.meta.env.VITE_API_URL,
  headers: { 'Content-Type': 'application/json' },
});

const ACCESS_TOKEN_KEY = 'access_token';
let unauthorizedHandler: (() => void) | null = null;

export function getAccessToken(): string | null {
  const token = localStorage.getItem(ACCESS_TOKEN_KEY);
  const trimmedToken = token?.trim();
  if (!trimmedToken) {
    if (token !== null) {
      localStorage.removeItem(ACCESS_TOKEN_KEY);
    }
    return null;
  }
  return trimmedToken;
}

export function setAccessToken(token: string): void {
  const trimmedToken = token.trim();
  if (!trimmedToken) {
    clearAccessToken();
    return;
  }
  localStorage.setItem(ACCESS_TOKEN_KEY, trimmedToken);
}

export function clearAccessToken(): void {
  localStorage.removeItem(ACCESS_TOKEN_KEY);
}

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

apiClient.interceptors.request.use((config) => {
  const token = getAccessToken();
  if (token) {
    config.headers.set('Authorization', `Bearer ${token}`);
  } else {
    config.headers.delete('Authorization');
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  (error: unknown) => {
    if (isAxiosError(error) && error.response?.status === 401) {
      clearAccessToken();
      const requestPath = error.config?.url?.split('?')[0]?.replace(/\/+$/, '') ?? '';
      if (!requestPath.endsWith('/auth/login')) {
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

export default apiClient;
