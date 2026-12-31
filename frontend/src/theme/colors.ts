/**
 * NGUỒN DUY NHẤT khai báo màu cho toàn bộ Frontend.
 *
 * Quy tắc cho cả nhóm:
 * - Không hardcode mã màu (#xxxxxx, rgba(...)) trong component hay file CSS.
 * - Cần màu mới: thêm một khoá vào `colors` ở đây rồi dùng khoá đó.
 * - Trong file .tsx: `import { colors } from '../theme'` rồi dùng `colors.primary`.
 * - Trong file .css: dùng `var(--color-primary)` (biến được sinh tự động từ
 *   object này, xem `cssVariables.ts`).
 *
 * Giá trị hiện tại giữ đúng mặc định của Ant Design 5 để giao diện không đổi.
 */
export const colors = {
  // --- Màu thương hiệu ---
  primary: '#1677ff',
  primaryHover: '#4096ff',
  primaryActive: '#0958d9',

  // --- Màu trạng thái / phản hồi ---
  success: '#52c41a',
  warning: '#faad14',
  error: '#ff4d4f',
  info: '#1677ff',

  // --- Nền ---
  bgLayout: '#f5f5f5',
  bgContainer: '#ffffff',
  bgElevated: '#ffffff',

  // --- Chữ ---
  textPrimary: 'rgba(0, 0, 0, 0.88)',
  textSecondary: 'rgba(0, 0, 0, 0.65)',
  textTertiary: 'rgba(0, 0, 0, 0.45)',
  textDisabled: 'rgba(0, 0, 0, 0.25)',
  textBrand: '#6a6a6a',
  textOnAction: '#ffffff',

  // --- Viền, đường kẻ ---
  border: '#d9d9d9',
  borderSplit: '#f0f0f0',
  bgAction: '#000000',

  // --- Giao diện CaseManager (G13-071) ---
  navyPrimary: '#0d2b6b',
  navyPrimaryHover: '#163c8f',
  footerBg: '#1c639b',
  sectionHeaderBg: '#cfdcf6',
  sectionHeaderTitle: '#2b5fb8',
  tableHeaderBg: '#d9d9d9',
  resetButtonBg: '#e5e7eb',
  statIconDocBg: '#e8efff',
  statIconWaitBg: '#fff3e0',
  statIconDoneBg: '#e8f5e9',
  statusReceivedBg: '#f4efad',
  statusReceivedText: '#5e5200',
  statusProgressBg: '#dbeafe',
  statusProgressText: '#1e40af',
  statusDoneBg: '#dcfce7',
  statusDoneText: '#166534',
  brandDark: '#1f2937',
  sidebarActiveBg: '#608be6',
  sidebarHoverBg: '#f0f5ff',
  softBlueBtnBg: '#e8efff',
  dangerSoftBg: '#f5c2c2',
  dangerText: '#b91c1c',
  summaryBoxBg: '#f8fafc',
  activityIconBg: '#eff4ff',
  cardShadow: 'rgba(15, 23, 42, 0.06)',
  modalShadow: 'rgba(0, 0, 0, 0.18)',
} as const;

/** Tên các màu đang có, dùng để ràng buộc kiểu khi cần truyền màu động. */
export type ColorToken = keyof typeof colors;

/**
 * Màu preset của Ant Design dùng cho `<Tag>`, `<Badge>`, `<Progress>`...
 * Các component này nhận tên preset (không phải mã hex) để tự sinh cặp
 * nền/chữ hài hoà, nên khai báo riêng ở đây thay vì viết chuỗi rời rạc.
 */
export const tagColors = {
  info: 'blue',
  processing: 'gold',
  success: 'green',
  error: 'red',
  neutral: 'default',
} as const;

export type TagColor = keyof typeof tagColors;
