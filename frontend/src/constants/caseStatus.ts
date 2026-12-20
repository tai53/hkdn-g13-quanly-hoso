import type { CaseStatus } from '../types/cases';

/** Nhãn và class hiển thị cho từng trạng thái hồ sơ; dùng chung cho danh sách và chi tiết hồ sơ. */
export const STATUS_META: Record<CaseStatus, { label: string; badgeClass: string }> = {
  RECEIVED: { label: 'Chờ tiếp nhận xử lý', badgeClass: 'case-status-pill case-status-received' },
  IN_PROGRESS: { label: 'Đang xử lý', badgeClass: 'case-status-pill case-status-progress' },
  COMPLETED: { label: 'Đã hoàn tất', badgeClass: 'case-status-pill case-status-completed' },
};

export const STATUS_OPTIONS: Array<{ value: CaseStatus; label: string }> = (
  Object.keys(STATUS_META) as CaseStatus[]
).map((value) => ({ value, label: STATUS_META[value].label }));
